// Checks the content in /data. Run: node tools/validate.mjs
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runTests, LANGS } from '../js/core/code-runner.js';
import { evaluate, starter, reference, suspectRanges, traceableStarter, compareTraces, changedLines, diffLines } from '../js/stages/stage3/engine.js';
import { judge, checkCase } from '../js/stages/stage4/judge.js';
import { gradePrompt, gradeFollowup } from '../js/stages/stage4/prompt-grader.js';
import { parseLevel, solve } from '../js/stages/stage5/motion-engine.js';
import { couples, scoreProfile } from '../js/stages/stage5/profile-engine.js';
import { gradeEmail } from '../js/stages/stage1/email-grader.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => JSON.parse(readFileSync(`${root}data/${path}`, 'utf8'));
const errors = [];
const expect = (ok, message) => { if (!ok) errors.push(message); };

const ids = new Set();
const unique = (id) => { expect(id && !ids.has(id), `Missing or duplicate id: ${id}`); ids.add(id); };
function checkMcq(q) {
  unique(q.id);
  expect(q.options.length === 4 && new Set(q.options).size === 4, `${q.id}: needs 4 different options`);
  expect(Number.isInteger(q.answer) && q.options[q.answer] !== undefined, `${q.id}: answer is out of range`);
  expect(q.explanation || q.why?.length === 4, `${q.id}: needs an explanation or 4 rationales`);
}

const manifest = read('manifest.json');
for (const stage of manifest.stages) if (stage.status === 'ready') expect(existsSync(`${root}js/stages/${stage.id}/index.js`), `${stage.id}: module is missing`);

const grammar = read('stage1/grammar.json').questions;
grammar.forEach((q) => { checkMcq(q); expect(/\[\[.+\]\]/.test(q.sentence) && q.rule && q.ruleText, `${q.id}: needs an underlined segment and a rule`); });
const { passages } = read('stage1/reading.json');
passages.forEach((p) => p.questions.forEach((q) => { checkMcq(q); expect(p.paragraphs.some((t) => t.includes(q.evidence)), `${q.id}: evidence is not in the passage`); }));
const { dialogues } = read('stage1/listening.json');
dialogues.forEach((d) => {
  d.lines.forEach(([name]) => expect(d.speakers[name], `${d.id}: unknown speaker ${name}`));
  d.questions.forEach((q) => { checkMcq(q); expect(d.lines[q.evidenceLine], `${q.id}: evidenceLine is out of range`); });
});
const situational = read('stage1/situational.json').questions;
situational.forEach(checkMcq);
const speaking = read('stage1/speaking.json').prompts;
speaking.forEach((p) => { unique(p.id); expect(p.outline.length === 4, `${p.id}: outline needs 4 parts`); p.images?.forEach((i) => expect(existsSync(root + i.src), `${p.id}: missing ${i.src}`)); });
const email = read('stage1/email.json').prompts;
email.forEach((p) => {
  unique(p.id);
  gradeEmail(p.model, p).checks.filter((c) => !c.pass).forEach((c) => errors.push(`${p.id}: model email fails "${c.label}". ${c.tip}`));
});
const { topics } = read('stage1/notes.json');

const counts = { grammar: grammar.length, reading: passages.flatMap((p) => p.questions).length, listening: dialogues.flatMap((d) => d.questions).length, speaking: speaking.length, email: email.length, situational: situational.length };
for (const section of manifest.stages[0].sections) {
  expect(section.items === counts[section.id], `manifest: ${section.id} says ${section.items}, found ${counts[section.id]}`);
  expect(topics.some((t) => t.practice === section.id), `notes: no topic for ${section.id}`);
}

// Stage 2
const stage2 = manifest.stages.find((s) => s.id === 'stage2');
const technical = read('stage2_questions.json').questions;
technical.forEach((q) => {
  checkMcq(q);
  expect(stage2.sections.some((s) => s.id === q.topic) && q.skill && q.steps?.length >= 2, `${q.id}: needs a known topic, a skill and at least 2 steps`);
  if (q.topic === 'pseudocode') expect(q.code && q.trace?.rows.length && q.trace.rows.every((r) => r.length === q.trace.columns.length), `${q.id}: needs code and a complete trace table`);
});
for (const section of stage2.sections) {
  counts[section.id] = technical.filter((q) => q.topic === section.id).length;
  expect(section.items === counts[section.id], `manifest: ${section.id} says ${section.items}, found ${counts[section.id]}`);
  expect(stage2.exam.draw[section.id] <= counts[section.id], `manifest: the exam draws too many from ${section.id}`);
}
const flash = read('stage2/flashcards.json');
flash.cards.forEach((c) => { unique(c.id); expect(flash.decks.some((d) => d.id === c.deck) && c.front && c.back, `${c.id}: incomplete card`); });
counts.flashcards = flash.cards.length;
read('stage2/notes.json').tabs.flatMap((t) => t.groups).forEach((g) => expect(stage2.sections.some((s) => s.id === g.drill), `notes: ${g.id} has no drill`));

// Stage 3: every broken program must fail its marked test, and every reference fix must pass all tests.
const { challenges } = read('stage3_debugging.json');
const guide = read('stage3/guide.json');
for (const c of challenges) {
  unique(c.id);
  expect(c.bugs.length >= 1 && c.bugs.length <= 3 && c.bugs.every((b) => guide.patterns[b.pattern] && b.cause && b.fix), `${c.id}: needs 1 to 3 complete bugs`);
  expect(c.tests.some((t) => t.hidden) && c.tests[c.failing] && !c.tests[c.failing].hidden, `${c.id}: needs hidden tests and a visible failing test`);
  for (const [lang] of LANGS) {
    const at = `${c.id} ${lang}`;
    expect(!runTests(c, lang, starter(c, lang))[c.failing].pass, `${at}: the broken code passes the failing test`);
    expect(evaluate(c, lang, reference(c, lang)).points === 100, `${at}: the reference fix does not score 100`);
    expect(evaluate(c, lang, starter(c, lang)).points === 0, `${at}: the unchanged code scores points`);
    expect(suspectRanges(c, lang).length > 0, `${at}: no suspect lines`);
    const code = traceableStarter(c, lang);
    expect(code && compareTraces(c, lang, code, c.tests[c.failing]).first >= 0, `${at}: the trace shows no difference`);
    const n = changedLines(diffLines(starter(c, lang), reference(c, lang), lang));
    expect(n <= 4, `${at}: the reference fix changes ${n} lines`);
  }
}
counts.debugging = challenges.length;
expect(manifest.stages.find((s) => s.id === 'stage3').sections[0].items === counts.debugging, 'manifest: wrong number of debugging challenges');

// Stage 4: model prompts score well, audits really break and really heal, reference solutions pass.
const four = read('stage4_coding.json');
read('stage4/guide.json');
for (const p of four.prompts) { unique(p.id); expect(gradePrompt(p.strong, p).score === 100 && gradePrompt(p.weak, p).score <= 30, `${p.id}: the weak or strong prompt has an unexpected score`); }
for (const a of four.audits) {
  unique(a.id);
  const outcomes = (code) => a.cases.map((c) => checkCase(a, code, c).ok);
  expect(a.cases.length === 5 && outcomes(a.patched).every(Boolean), `${a.id}: the corrected code must pass 5 cases`);
  expect(new Set(outcomes(a.flawed)).size === 2, `${a.id}: the first version should pass some cases and fail others`);
  expect(a.flaws.length >= 1 && a.flaws.length <= 2 && a.flaws.every((f) => f.lines.length && f.lines.every((n) => a.flawed[n - 1])), `${a.id}: needs 1 or 2 flaws with valid lines`);
  const best = a.followups.filter((f) => f.best);
  expect(best.length === 1 && gradeFollowup(best[0].text, a.flaws).score === 30, `${a.id}: the best follow-up should score 30`);
}
for (const p of four.problems) {
  unique(p.id);
  expect(p.hints.length === 3 && p.tests.some((t) => t.hidden) && p.tests.some((t) => !t.hidden), `${p.id}: needs 3 hints, and visible and hidden tests`);
  for (const [lang] of LANGS) {
    expect(judge(p, lang, p.solution[lang].join('\n')).solved, `${p.id} ${lang}: the reference solution fails`);
    const empty = judge(p, lang, p.starter[lang].join('\n'));
    expect(empty.share === 0 && empty.results.every((r) => r.result.ok), `${p.id} ${lang}: the starter must run and score 0`);
  }
}
expect(four.sets.length === 4 && four.sets.flatMap((s) => s.problems).every((id) => four.problems.some((p) => p.id === id)), 'stage 4: a set names an unknown problem');
for (const [id, list] of [['prompts', four.prompts], ['audits', four.audits], ['coding', four.problems]]) { counts[id] = list.length; expect(manifest.stages.find((s) => s.id === 'stage4').sections.find((s) => s.id === id).items === list.length, `manifest: wrong count for ${id}`); }

// Stage 5: every level is solvable and its par is the true minimum. The profile has mirrored items, well apart.
const { levels } = read('stage5/motion.json');
levels.forEach(({ rows, par }, i) => {
  const text = rows.join('');
  expect(rows.every((r) => r.length === rows.length) && text.split('H').length === 2 && text.split('o').length === 2, `level ${i + 1}: needs a square board with one ball and one hole`);
  expect(solve(parseLevel(rows))?.length === par, `level ${i + 1}: par should be ${solve(parseLevel(rows))?.length}`);
  expect(i === 0 || par >= levels[i - 1].par, `level ${i + 1}: levels must get harder`);
});
const survey = read('stage5/profile.json');
survey.items.forEach((x) => unique(x.id));
expect(survey.items.length === 36 && survey.values.length === 6, 'profile: needs 36 items and 6 values');
expect(couples(survey.items).length === 12, 'profile: needs 12 mirrored couples');
couples(survey.items).forEach(([a, b]) => { expect(b.mirror === a.id, `${a.id}: the mirror is not mutual`); expect(survey.items.indexOf(b) - survey.items.indexOf(a) >= 10, `${a.id}: the mirrored item comes too soon`); });
expect(scoreProfile(survey.items, Object.fromEntries(survey.items.map((x) => [x.id, x.kind === 'pair' ? 'a' : 5])), survey.values).consistency.percent < 50, 'profile: agreeing with everything must be flagged');
expect(manifest.stages.every((s) => s.status === 'ready' && s.exam.minutes) && manifest.stages.reduce((n, s) => n + s.exam.minutes, 0) * 60 + 4 * manifest.fullExam.breakSeconds === 175 * 60, 'manifest: the full simulation should take 2 h 55 min');
counts.levels = levels.length;
counts.profile = survey.items.length;

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('Content is valid:', counts);

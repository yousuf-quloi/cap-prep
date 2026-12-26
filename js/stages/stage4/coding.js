import { icon } from '../../components/icon.js';
import { h, append, mount } from '../../core/dom.js';
import { getState, update, recordDebug } from '../../core/store.js';
import { loadJSON } from '../../core/data.js';
import { describeArgs, describeResult, literal } from '../../core/code-runner.js';
import { createCodingPane, problemView, solutionView } from './coding-pane.js';

const LANG_KEY = 'stage4.lang';
const HINTS = ['Restate the problem', 'Find the pattern', 'Work out the steps'];

export function recordCoding(problem, verdict, meta) {
  if (verdict.unsupported) return; // code that the runner cannot judge is not held against the user
  const bad = verdict.results.find((r) => !r.pass);
  recordDebug({ id: problem.id, meta, title: problem.title, score: verdict.share, solved: verdict.solved, labels: [], failure: bad && { got: `${describeResult(bad.result)} for ${describeArgs(problem, bad.test.args)}`, expected: literal(bad.test.expected), why: `${problem.topic}. ${bad.test.note}` } });
}

export async function renderCoding(root, ctx) {
  const { sets, problems } = await loadJSON('stage4_coding.json');
  const problem = problems.find((p) => p.id === ctx.params.get('id'));
  return problem ? renderProblem(root, ctx, problem, sets) : renderSets(root, ctx, sets, problems);
}

function renderSets(root, { stage, meta }, sets, problems) {
  const { items } = getState();
  append(root, [h('h2', {}, 'Coding sets'), h('p', { class: 'lead' }, 'Each set has two problems. Practise a problem with hints and a reference solution, or take the whole set against the clock.'),
    h('div', { class: 'set-grid' }, sets.map((set) => h('section', { class: 'card stack' }, h('h3', {}, set.title),
      h('ul', { class: 'set-list' }, set.problems.map((id) => { const p = problems.find((x) => x.id === id); return h('li', {}, h('a', { href: `${meta.route}?id=${id}` }, p.title), h('span', { class: 'muted small' }, `${p.level} · ${items[id] ? `best ${Math.round(items[id].best * 100)}%` : 'not tried'}`)); })),
      h('div', {}, h('a', { class: 'btn', href: `#/${stage.id}/exam?set=${set.id}` }, `Take this set in ${stage.exam.minutes} minutes`)))))]);
}

function renderProblem(root, { meta }, problem, sets) {
  const key = `stage4.code.${problem.id}`;
  const { sessions } = getState();
  const work = { lang: sessions[LANG_KEY] ?? 'cpp', code: {}, hints: 0, solution: false, ...sessions[key] };
  const save = () => update((s) => { s.sessions[key] = work; s.sessions[LANG_KEY] = work.lang; });
  const hintSlot = h('div', { class: 'stack' });
  const solutionSlot = h('div', { class: 'lab-wide' });
  function drawHints() {
    mount(hintSlot, h('h3', {}, 'Approach'), problem.hints.slice(0, work.hints).map((text, i) => h('section', { class: 'hint' }, h('h4', {}, `${i + 1}. ${HINTS[i]}`), h('p', {}, text))),
      h('div', { class: 'row' }, work.hints < problem.hints.length && h('button', { type: 'button', class: 'btn', onclick: () => { work.hints += 1; save(); drawHints(); } }, icon('bulb'), `Show hint ${work.hints + 1}: ${HINTS[work.hints].toLowerCase()}`),
        !work.solution && h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => { work.solution = true; save(); drawHints(); drawSolution(); solutionSlot.scrollIntoView({ block: 'nearest' }); } }, 'Show the reference solution')));
  }
  const drawSolution = () => mount(solutionSlot, work.solution && h('div', { class: 'card' }, solutionView(problem, work.lang)));
  const pane = createCodingPane({ problem, work, onSave: save, onJudge: (verdict) => { recordCoding(problem, verdict, meta); if (verdict.solved && !work.solution) { work.solution = true; save(); drawHints(); drawSolution(); } } });
  drawHints();
  drawSolution();
  const other = sets.find((s) => s.problems.includes(problem.id)).problems.find((id) => id !== problem.id);
  append(root, [h('div', { class: 'lab' }, h('div', { class: 'card stack' }, problemView(problem), hintSlot), pane.el, solutionSlot),
    h('div', { class: 'row' }, h('a', { class: 'btn', href: meta.route }, 'All sets'), h('a', { class: 'btn', href: `${meta.route}?id=${other}` }, 'Other problem in this set'))]);
  return () => pane.stop();
}

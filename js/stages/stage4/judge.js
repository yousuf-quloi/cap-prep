import { call, runTests, expand, describeResult } from '../../core/code-runner.js';

/** Pure scoring for coding problems and audits. No DOM, so tools/validate.mjs can use it. */
export const LINE_POINTS = 40;
export const starterOf = (problem, lang) => problem.starter[lang].join('\n');
export const codeOf = (problem, work) => work.code[work.lang] ?? starterOf(problem, work.lang);

/** Share of tests gained since the starter code. unsupported means that the runner cannot judge this code. */
export function judge(problem, lang, code) {
  const results = runTests(problem, lang, code);
  const passed = results.filter((r) => r.pass).length;
  const base = runTests(problem, lang, starterOf(problem, lang)).filter((r) => r.pass).length;
  const unsupported = results.find((r) => r.result.error?.kind === 'unsupported')?.result.error ?? null;
  return { results, passed, total: results.length, solved: passed === results.length, share: Math.max(0, (passed - base) / (results.length - base)), unsupported };
}

/** Right answer, and the caller's data untouched where the task demands it. */
export function checkCase(audit, code, item) {
  const result = call(audit, audit.lang, code.join('\n'), item.args);
  const kept = !audit.checksInput || (result.ok && JSON.stringify(result.inputs) === JSON.stringify(expand(item.args)));
  const right = result.ok && JSON.stringify(result.value) === JSON.stringify(item.expected);
  return { ok: right && kept, text: `${describeResult(result)}${result.ok && right && !kept ? ', but the caller\'s list was changed' : ''}` };
}

/** Each flaw counts once. A clicked line that belongs to no flaw costs 10 points. */
export function scoreLines(audit, picked) {
  const found = audit.flaws.map((f) => f.lines.some((n) => picked.includes(n)));
  const wrong = picked.filter((n) => !audit.flaws.some((f) => f.lines.includes(n)));
  return { found, wrong, score: Math.max(0, Math.round((LINE_POINTS * found.filter(Boolean).length) / found.length) - wrong.length * 10) };
}

import { h, append, formatDate, formatClock } from '../../core/dom.js';
import { describeArgs, describeResult, literal, LANGS } from '../../core/code-runner.js';
import { resultsTable } from '../../components/test-results.js';
import { evaluate, reference, starter } from './engine.js';
import { diffView, editVerdict, whyFailed, traceView } from './panels.js';

/** One line for the mistake log: the first test that failed. */
export function failureOf(challenge, verdict) {
  const bad = verdict.results.find((r) => !r.pass);
  return bad && { got: `${describeResult(bad.result)} for ${describeArgs(challenge, bad.test.args)}`, expected: literal(bad.test.expected) };
}

export function renderReport(root, stage, report, challenge, patterns) {
  const { lang, code } = report;
  const verdict = evaluate(challenge, lang, code);
  append(root, [
    h('div', { class: 'report-head' }, h('h2', {}, `Exam report, ${formatDate(report.startedAt)}`),
      h('p', { class: 'summary-score' }, h('strong', {}, `${report.score} / ${report.total}`), h('span', {}, verdict.solved ? 'Solved' : `${verdict.passed} of ${verdict.total} tests passed`)),
      h('p', { class: 'muted' }, `${challenge.title}, in ${LANGS.find(([id]) => id === lang)[1]}. ${report.reason === 'time' ? 'Submitted when time ran out' : 'Submitted'} after ${formatClock((report.finishedAt - report.startedAt) / 1000)}.`)),
    verdict.unsupported && h('p', { class: 'notice' }, `The runner inside this page could not run your code: ${verdict.unsupported.message} The score may be too low. Check your fix with a real compiler.`),
    h('section', { class: 'card stack' }, h('h2', {}, 'Your fix'), editVerdict(verdict), h('h3', {}, 'Your edits'), diffView(starter(challenge, lang), code, lang, ['Broken code', 'Your code']),
      h('h3', {}, 'Against the minimal fix'), diffView(code, reference(challenge, lang), lang, ['Your code', 'Minimal fix'])),
    h('section', { class: 'card stack' }, whyFailed(challenge, patterns), h('h3', {}, 'Tests'), resultsTable(challenge, verdict.results)),
    h('section', { class: 'card stack' }, h('h2', {}, 'Trace walkthrough'), traceView(challenge, () => lang, () => code, challenge.tests)),
    h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: `#/${stage.id}/practice?id=${challenge.id}` }, 'Practise this challenge'), h('a', { class: 'btn', href: `#/${stage.id}/exam` }, 'Back to exams')),
  ]);
}

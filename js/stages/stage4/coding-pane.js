import { icon } from '../../components/icon.js';
import { h, mount, segmented } from '../../core/dom.js';
import { createEditor } from '../../components/code-editor.js';
import { confirmModal } from '../../components/modal.js';
import { resultsTable } from '../../components/test-results.js';
import { LANGS, runTests, describeArgs, literal } from '../../core/code-runner.js';
import { codeOf, judge } from './judge.js';

export const unsupportedNote = (error) => h('p', { class: 'notice' }, `${error.message}${error.line ? ` (line ${error.line})` : ''} This is a limit of the runner inside this page, not necessarily a mistake in your code. Write that part more simply, or check it with a real compiler.`);

const TYPE_NOTES = { tree: 'TreeNode has the fields val, left and right, and is already defined.' };

export const problemView = (problem) => h('div', { class: 'stack spec' },
  h('div', {}, h('p', { class: 'muted small' }, `${problem.topic} · ${problem.level}`), h('h2', {}, problem.title)), h('p', {}, problem.statement),
  h('dl', { class: 'spec-list' }, h('dt', {}, 'Input'), h('dd', {}, problem.input), h('dt', {}, 'Output'), h('dd', {}, problem.output), h('dt', {}, 'Constraints'), h('dd', {}, h('ul', {}, problem.constraints.map((c) => h('li', {}, c))))),
  h('div', {}, h('h3', {}, 'Sample tests'), h('ul', { class: 'samples' }, problem.tests.filter((t) => !t.hidden).map((t) => h('li', {}, h('code', {}, describeArgs(problem, t.args)), h('code', {}, `Expected: ${literal(t.expected)}`), h('p', { class: 'muted small' }, t.note)))),
    h('p', { class: 'muted small' }, `${problem.tests.filter((t) => t.hidden).length} hidden tests check the edge cases.`)));

export function solutionView(problem, first) {
  const slot = h('div', {});
  const show = (lang) => mount(slot, h('pre', { class: 'code', tabindex: '0', 'aria-label': 'Reference solution' }, problem.solution[lang].join('\n')));
  show(first);
  const { brute, time, space } = problem.complexity;
  return h('section', { class: 'stack' }, h('h3', {}, 'Reference solution'), h('div', {}, segmented('Solution language', LANGS, first, show)), slot,
    h('div', { class: 'table-scroll' }, h('table', { class: 'topic-table' }, h('thead', {}, h('tr', {}, ['', 'Complexity', 'Why'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, [['Time', ...time], ['Space', ...space], ['Brute force', brute[1], `${brute[0]}.`]].map(([a, b, c]) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', {}, b), h('td', { class: 'wrap' }, c)))))));
}

/** Editor, language switch and test buttons. work = { lang, code: {} } belongs to the caller. onJudge adds a submit button. */
export function createCodingPane({ problem, work, onSave, onJudge }) {
  const output = h('div', { class: 'stack', 'aria-live': 'polite' });
  const editor = createEditor({ value: codeOf(problem, work), lang: work.lang, onInput: (text) => { work.code[work.lang] = text; onSave(); editor.mark({ error: null }); } });
  const load = () => { editor.set(codeOf(problem, work), work.lang); editor.mark({ error: null }); mount(output); };
  function show(results, title, reveal) {
    const unsupported = results.find((r) => r.result.error?.kind === 'unsupported')?.result.error;
    editor.mark({ error: results.find((r) => !r.pass && r.result.error?.line)?.result.error.line ?? null });
    mount(output, h('h3', {}, title), unsupported && unsupportedNote(unsupported), resultsTable(problem, results, { reveal }));
  }
  const el = h('div', { class: 'card stack ide' },
    h('div', { class: 'ide-bar' }, segmented('Language', LANGS, work.lang, (lang) => { work.lang = lang; onSave(); load(); }), h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'btn', onclick: () => confirmModal({ title: 'Reset the code?', message: 'Your code in this language will be replaced by the empty starter.', confirm: 'Reset code', danger: true, onConfirm: () => { delete work.code[work.lang]; onSave(); load(); } }) }, icon('reset'), 'Reset code')),
    editor.el,
    h('p', { class: 'muted small' }, 'Standard headers and imports are already included. ', problem.params.map((p) => TYPE_NOTES[p.type]).filter(Boolean).join(' '), ' Tab indents; press Escape, then Tab, to leave the editor.'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => { const r = runTests(problem, work.lang, codeOf(problem, work), problem.tests.filter((t) => !t.hidden)); show(r, `Samples: ${r.filter((x) => x.pass).length} of ${r.length} passed`, false); } }, icon('play'), 'Run samples'),
      onJudge && h('button', { type: 'button', class: 'btn btn-primary', onclick: () => { const v = judge(problem, work.lang, codeOf(problem, work)); onJudge(v); show(v.results, `${v.solved ? 'Solved: ' : ''}${v.passed} of ${v.total} tests passed`, true); } }, icon('right'), 'Submit solution')),
    output);
  return { el, stop: () => editor.stop() };
}

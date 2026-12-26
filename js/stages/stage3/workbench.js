import { icon } from '../../components/icon.js';
import { h, append, mount, segmented } from '../../core/dom.js';
import { confirmModal } from '../../components/modal.js';
import { createEditor } from '../../components/code-editor.js';
import { resultsTable } from '../../components/test-results.js';
import { LANGS, runTests, describeArgs, literal } from '../../core/code-runner.js';
import { HINT_COST, starter, reference, diffLines, changedLines, evaluate, suspectRanges, traceableStarter } from './engine.js';
import { diffView, editVerdict, whyFailed, traceView, miniTrace, patchView } from './panels.js';

/**
 * The split-screen lab. work = { lang, code: {}, hints } belongs to the caller; onSave persists it.
 * mode 'practice' gives hints, a trace and full results. mode 'exam' gives only the samples.
 */
export function createWorkbench({ challenge, work, mode, patterns, timer, onSave, onEdit = () => {}, onSubmit }) {
  const practice = mode === 'practice';
  const samples = challenge.tests.filter((t) => !t.hidden);
  const codeOf = () => work.code[work.lang] ?? starter(challenge, work.lang);
  const output = h('div', { class: 'stack', 'aria-live': 'polite' });
  const editCount = h('span', { class: 'muted', role: 'status' });
  // Diffs, explanations and the trace need the full width, so they sit below the split.
  const detail = h('div', { class: 'stack lab-wide' });
  const walkSlot = h('div', { class: 'lab-wide' });
  const hintSlot = h('div', { class: 'stack' });

  const editor = createEditor({
    value: codeOf(), lang: work.lang,
    onInput(text) { work.code[work.lang] = text; onSave(); onEdit(); markChanges(null); },
  });
  function markChanges(error) {
    const rows = diffLines(starter(challenge, work.lang), codeOf(), work.lang);
    const n = changedLines(rows);
    editCount.textContent = n ? `${n} ${n === 1 ? 'line' : 'lines'} changed` : 'No changes yet';
    editor.mark({ changed: new Set(rows.filter((r) => r.kind !== 'same' && r.r).map((r) => r.r)), error });
  }
  function load() {
    editor.set(codeOf(), work.lang);
    markChanges(null);
    mount(output);
    mount(detail);
    mount(walkSlot);
    drawHints();
  }

  const errorLine = (results) => results.find((r) => !r.pass && r.result.error?.line)?.result.error.line ?? null;
  const unsupportedNote = (error) => h('p', { class: 'notice' }, `${error.message}${error.line ? ` (line ${error.line})` : ''} This is a limit of the runner inside this page, not necessarily a mistake in your code. Write that part more simply, or check it with a real compiler.`);
  function runSamples() {
    const results = runTests(challenge, work.lang, codeOf(), samples);
    const unsupported = results.find((r) => r.result.error?.kind === 'unsupported');
    markChanges(errorLine(results));
    mount(detail);
    mount(output, h('h3', {}, `Samples: ${results.filter((r) => r.pass).length} of ${results.length} passed`), unsupported && unsupportedNote(unsupported.result.error), resultsTable(challenge, results, { reveal: false }));
  }
  function submit() {
    if (!practice) { onSubmit(); return; }
    const verdict = evaluate(challenge, work.lang, codeOf());
    markChanges(errorLine(verdict.results));
    mount(detail);
    if (verdict.unsupported) { mount(output, h('h3', {}, 'Not scored'), unsupportedNote(verdict.unsupported)); return; }
    const points = Math.max(0, verdict.points - work.hints * HINT_COST);
    onSubmit(verdict, points);
    showVerdict(verdict, points);
    output.scrollIntoView({ block: 'nearest' });
  }
  function showVerdict(verdict, points) {
    const show = verdict.solved || work.hints >= 3;
    mount(output,
      h('div', {}, h('h3', {}, verdict.solved ? `Solved: ${points} points` : `${verdict.passed} of ${verdict.total} tests passed: ${points} points`),
        work.hints > 0 && h('p', { class: 'muted small' }, `Includes ${work.hints * HINT_COST} points off for hints.`), editVerdict(verdict)),
      resultsTable(challenge, verdict.results));
    mount(detail,
      h('section', { class: 'card stack' }, h('h3', {}, 'Your edits'), diffView(starter(challenge, work.lang), codeOf(), work.lang, ['Broken code', 'Your code'])),
      show ? h('section', { class: 'card stack' }, h('h3', {}, 'Against the minimal fix'), diffView(codeOf(), reference(challenge, work.lang), work.lang, ['Your code', 'Minimal fix']))
        : h('p', { class: 'muted small' }, 'The comparison with the minimal fix appears when you solve this or open hint 3.'),
      show && h('div', { class: 'card' }, whyFailed(challenge, patterns)));
  }

  const hints = [
    () => h('p', {}, challenge.bugs.map((b) => b.title.toLowerCase()).join(' + ').replace(/^./, (c) => c.toUpperCase()), '.'),
    () => { const text = suspectRanges(challenge, work.lang).map(([a, b]) => `${a}–${b}`).join(' and '); return h('p', {}, `Check lines ${text} of the original code.`); },
    () => {
      const code = traceableStarter(challenge, work.lang);
      return h('div', { class: 'stack' }, h('ol', { class: 'why' }, challenge.bugs.map((b) => h('li', {}, h('strong', {}, `${b.title}. `), b.cause))),
        code && h('div', {}, h('h4', {}, 'Dry run of the failing test'), code !== starter(challenge, work.lang) && h('p', { class: 'muted small' }, 'Traced with only the syntax error repaired.'), miniTrace(challenge, work.lang, code)),
        h('div', {}, h('h4', {}, 'Minimal patch'), patchView(challenge, work.lang)));
    },
  ];
  const HINT_TITLES = ['Bug category', 'Where to look', 'Root cause, dry run and patch'];
  function drawHints() {
    if (!practice) return;
    mount(hintSlot, h('h3', {}, 'Hints'), hints.slice(0, work.hints).map((make, i) => h('section', { class: 'hint' }, h('h4', {}, `Hint ${i + 1}: ${HINT_TITLES[i]}`), make())),
      work.hints < 3 && h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => { work.hints += 1; onSave(); drawHints(); } }, icon('bulb'), `Show hint ${work.hints + 1}: ${HINT_TITLES[work.hints].toLowerCase()}`), h('span', { class: 'muted small' }, `Costs ${HINT_COST} points`)));
  }

  const spec = h('div', { class: 'card stack spec' },
    h('div', { class: 'spec-head' }, h('div', {}, h('p', { class: 'muted small' }, challenge.topic), h('h2', {}, challenge.title)), timer),
    h('p', {}, challenge.scenario),
    h('dl', { class: 'spec-list' }, h('dt', {}, 'Input'), h('dd', {}, challenge.input), h('dt', {}, 'Output'), h('dd', {}, challenge.output), h('dt', {}, 'Constraints'), h('dd', {}, h('ul', {}, challenge.constraints.map((c) => h('li', {}, c))))),
    h('div', {}, h('h3', {}, 'Sample tests'), h('ul', { class: 'samples' }, samples.map((t, i) => h('li', { class: i === challenge.failing ? 'is-failing' : '' },
      h('p', {}, h('strong', {}, `Test ${i + 1}`), i === challenge.failing && h('span', { class: 'tag tag-bad' }, 'Reported as failing')), h('code', {}, describeArgs(challenge, t.args)), h('code', {}, `Expected: ${literal(t.expected)}`)))),
    h('p', { class: 'muted small' }, `${challenge.tests.length - samples.length} hidden tests check the edge cases when you submit.`)),
    hintSlot);

  const pane = h('div', { class: 'card stack ide' },
    h('div', { class: 'ide-bar' }, segmented('Language', LANGS, work.lang, (lang) => { work.lang = lang; onSave(); load(); }), h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'btn', onclick: () => confirmModal({ title: 'Reset the code?', message: 'Your edits in this language will be replaced by the original broken code.', confirm: 'Reset broken code', danger: true, onConfirm: () => { delete work.code[work.lang]; onSave(); load(); } }) }, icon('reset'), 'Reset broken code')),
    editor.el,
    h('p', { class: 'muted small' }, 'A bar beside a line number marks a changed line. Standard headers and imports are already included. Tab indents; press Escape, then Tab, to leave the editor.'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: runSamples }, icon('play'), 'Run samples'), h('button', { type: 'button', class: 'btn btn-primary', onclick: submit }, icon('right'), practice ? 'Submit fix' : 'Submit and finish'),
      practice && h('button', { type: 'button', class: 'btn', onclick: () => { mount(walkSlot, h('section', { class: 'card stack' }, h('h3', {}, 'Trace walkthrough'), traceView(challenge, () => work.lang, codeOf, samples))); walkSlot.scrollIntoView({ block: 'nearest' }); } }, icon('steps'), 'Step through a test'), editCount),
    output);

  const el = append(h('div', { class: 'lab' }), [spec, pane, detail, walkSlot]);
  drawHints();
  markChanges(null);
  return { el, code: codeOf, stop: () => editor.stop() };
}

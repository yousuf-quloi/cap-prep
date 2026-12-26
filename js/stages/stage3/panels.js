import { h, mount } from '../../core/dom.js';
import { loadJSON } from '../../core/data.js';
import { describeArgs, describeResult, literal } from '../../core/code-runner.js';
import { diffLines, changedLines, compareTraces, reference, starter } from './engine.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Side-by-side diff of two versions. */
export function diffView(before, after, lang, [leftTitle, rightTitle]) {
  const rows = diffLines(before, after, lang);
  const n = changedLines(rows);
  const cell = (row, side) => {
    const text = side === 'l' ? row.left : row.right;
    const mark = row.kind === 'same' || text === undefined ? '' : side === 'l' ? 'is-del' : 'is-add';
    return [h('td', { class: 'diff-n' }, row[side] ? String(row[side]) : ''), h('td', { class: `diff-code ${mark} ${text === undefined ? 'is-gap' : ''}` }, h('span', { class: 'diff-sign', 'aria-hidden': 'true' }, mark === 'is-del' ? '−' : mark ? '+' : ' '), mark && h('span', { class: 'sr-only' }, mark === 'is-del' ? 'removed ' : 'added '), text ?? '')];
  };
  return h('div', {}, n === 0 && h('p', { class: 'muted small' }, 'These two versions are the same.'),
    h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': `${leftTitle} compared with ${rightTitle}` }, h('table', { class: 'diff' },
      h('colgroup', {}, ['n', 'code', 'n', 'code'].map((c) => h('col', { class: `diff-col-${c}` }))),
      h('thead', {}, h('tr', {}, h('th', { colSpan: 2, scope: 'colgroup' }, leftTitle), h('th', { colSpan: 2, scope: 'colgroup' }, rightTitle))),
      h('tbody', {}, rows.map((row) => h('tr', {}, cell(row, 'l'), cell(row, 'r')))))));
}

export function editVerdict({ lines, minimum }) {
  const extra = lines - minimum;
  const text = lines === 0 ? 'You have not changed any line yet.'
    : extra <= 0 ? `You changed ${plural(lines, 'line')}. The reference fix changes ${minimum}. That is a minimal fix.`
      : `You changed ${plural(lines, 'line')}. The reference fix changes ${minimum}, so ${plural(extra, 'line')} may be unnecessary.`;
  return h('p', { class: extra > 0 ? 'bad' : lines ? 'good' : 'muted' }, text);
}

export const whyFailed = (challenge, patterns) => h('section', {}, h('h3', {}, 'Why this failed'),
  h('ol', { class: 'why' }, challenge.bugs.map((bug) => h('li', {}, h('strong', {}, bug.title), h('span', { class: 'muted' }, ` (${patterns[bug.pattern]})`), h('p', {}, bug.cause), h('p', {}, h('strong', {}, 'Fix: '), bug.fix)))));

/** Step through a test. getCode returns the version to run. */
export function traceView(challenge, getLang, getCode, tests) {
  const el = h('section', { class: 'walk' });
  const body = h('div', { class: 'stack' });
  let at = 0;
  let trace = null;
  const select = h('select', { id: 'walk-test', onchange: load }, tests.map((t) => h('option', { value: String(challenge.tests.indexOf(t)), selected: challenge.tests.indexOf(t) === challenge.failing }, `Test ${challenge.tests.indexOf(t) + 1}: ${describeArgs(challenge, t.args)}`)));

  function load() {
    trace = compareTraces(challenge, getLang(), getCode(), challenge.tests[Number(select.value)]);
    trace.code = getCode().split('\n');
    at = 0;
    draw();
  }
  function go(to, focus) { at = Math.min(Math.max(to, 0), trace.steps.length - 1); draw(); body.querySelector(`[data-go="${focus}"]:not(:disabled)`)?.focus(); }

  function draw() {
    const { steps, first, mine, pass, test, comparable, code } = trace;
    if (!steps.length) { mount(body, h('p', { class: 'notice' }, `There is nothing to step through yet. ${describeResult(mine)}`)); return; }
    const step = steps[at];
    const names = [...new Set([...Object.keys(step.actual), ...Object.keys(step.expected ?? {})])];
    const button = (id, label, to, disabled) => h('button', { type: 'button', class: 'btn', 'data-go': id, disabled, onclick: () => go(to, id) }, label);
    const last = at === steps.length - 1;
    let message;
    if (!comparable) message = 'Your code differs too much from the reference to compare step by step, so only your own values are shown.';
    else if (first < 0) message = 'Your code follows the expected path on this test.';
    else if (at < first) message = `Same as expected so far. The first difference is at step ${first + 1}.`;
    else if (at === first) message = step.stops ? `The values are right up to here, but this line ${mine.ok ? 'returns the wrong result' : 'fails'}. ${mine.ok ? '' : mine.error.message}` : step.ended ? 'First difference: the correct program has already finished, but yours is still running.' : step.off.length ? `First difference: ${step.off.join(', ')} ${step.off.length === 1 ? 'has' : 'have'} the wrong value. Look at the line that ran just before this.` : 'First difference: the values match, but the correct program goes to a different line here. Look at the condition that ran just before.';
    else message = `Past the first difference, which was at step ${first + 1}.`;
    mount(body,
      h('div', { class: 'row' }, button('first', 'Start', 0, at === 0), button('back', 'Back', at - 1, at === 0), button('next', 'Next step', at + 1, last), first >= 0 && button('jump', 'Go to first difference', first, at === first),
        h('span', { class: 'muted' }, `Step ${at + 1} of ${steps.length}${steps.length >= 400 ? ' or more' : ''}`)),
      h('p', { class: `walk-note ${first >= 0 && at >= first ? 'is-off' : ''}`, role: 'status' }, message),
      h('div', { class: 'walk-grid' },
        h('ol', { class: 'walk-code', tabindex: '0', 'aria-label': 'Code' }, code.map((text, i) => h('li', { class: step.line === i + 1 ? 'is-now' : '', 'aria-current': step.line === i + 1 ? 'step' : null }, h('code', {}, text || ' ')))),
        h('div', {}, h('p', { class: 'muted small' }, `In ${step.fn}(), just before line ${step.line} runs`),
          h('div', { class: 'table-scroll' }, h('table', { class: 'trace' }, h('thead', {}, h('tr', {}, ['Variable', 'Your code', 'Expected'].map((t) => h('th', { scope: 'col' }, t)))),
            h('tbody', {}, names.map((name) => { const off = step.off.includes(name); return h('tr', { class: off ? 'is-off' : '' }, h('th', { scope: 'row' }, name), h('td', {}, step.actual[name] ?? '–', off && h('span', { class: 'sr-only' }, ' (wrong)')), h('td', {}, step.expected?.[name] ?? '–')); })))),
          last && h('p', { class: pass ? 'good' : 'bad' }, `Expected: ${literal(test.expected)}. Result: ${describeResult(mine)}`))));
    // Keep the current line visible inside the code pane without moving the page.
    const pane = body.querySelector('.walk-code');
    const now = pane.querySelector('.is-now');
    if (now) pane.scrollTop = now.offsetTop - pane.clientHeight / 2;
  }

  mount(el, h('div', { class: 'row' }, h('label', { for: 'walk-test', class: 'field-label' }, 'Test case'), select, h('button', { type: 'button', class: 'btn', onclick: load }, 'Trace my current code')), body);
  load();
  return el;
}

/** The compact dry run for hint 3: the steps around the first difference. */
export function miniTrace(challenge, lang, code) {
  const { steps, first, mine, test } = compareTraces(challenge, lang, code, challenge.tests[challenge.failing]);
  const from = Math.max(0, (first < 0 ? steps.length : first) - 4);
  const shown = steps.slice(from, from + 7);
  const names = [...new Set(shown.flatMap((s) => Object.keys(s.actual)))].filter((n) => shown.some((s) => !challenge.params.some((p) => p.name === n) || s.off.includes(n)));
  return h('div', {}, h('p', {}, `Input: ${describeArgs(challenge, test.args)}. Expected ${literal(test.expected)}. `, h('span', { class: 'bad' }, `Got ${describeResult(mine)}`)),
    h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Dry run' }, h('table', { class: 'trace' },
      h('thead', {}, h('tr', {}, ['Step', 'Before line', ...names].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, shown.map((s, i) => h('tr', { class: from + i === first ? 'is-off' : '' }, h('td', {}, String(from + i + 1)), h('td', {}, String(s.line)), names.map((n) => h('td', {}, s.actual[n] ?? '–', s.off.includes(n) && s.expected && h('span', { class: 'want' }, ` should be ${s.expected[n] ?? 'unset'}`)))))))),
    first >= 0 && h('p', { class: 'muted small' }, `The marked row, step ${first + 1}, is the first point where the program leaves the correct path.`));
}

/** Only the lines that change, for the narrow hint column. */
export const patchView = (challenge, lang) => h('ul', { class: 'patch' }, diffLines(starter(challenge, lang), reference(challenge, lang), lang).filter((r) => r.kind !== 'same').map((r) => h('li', {},
  h('p', { class: 'muted small' }, r.l ? `Line ${r.l}` : `New line ${r.r}`),
  r.left !== undefined && h('code', { class: 'is-del' }, h('span', { class: 'sr-only' }, 'remove '), `− ${r.left.trim()}`),
  r.right !== undefined && h('code', { class: 'is-add' }, h('span', { class: 'sr-only' }, 'add '), `+ ${r.right.trim()}`))));

export async function guidePanel({ open = false } = {}) {
  const { steps, traps } = await loadJSON('stage3/guide.json');
  return h('details', { class: 'card guide', open }, h('summary', {}, h('strong', {}, 'Debugging strategy and bug patterns')),
    h('div', { class: 'stack' }, h('ol', { class: 'method' }, steps.map((s) => h('li', {}, h('h3', {}, s.title), h('p', { class: 'muted small' }, s.time), h('ul', {}, s.points.map((p) => h('li', {}, p)))))),
      traps.map((t) => h('details', { class: 'trap' }, h('summary', {}, t.title), h('div', { class: 'trap-grid' }, t.items.map((item) => h('section', {}, h('h4', {}, item.name),
        h('pre', { class: 'code snippet-bad' }, h('span', { class: 'sr-only' }, 'Wrong: '), item.bad), h('pre', { class: 'code snippet-good' }, h('span', { class: 'sr-only' }, 'Right: '), item.good), h('p', { class: 'small' }, item.note))))))));
}

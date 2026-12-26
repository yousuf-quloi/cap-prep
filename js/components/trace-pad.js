import { h, mount } from '../core/dom.js';

/** Read-only dry-run table: { columns: [], rows: [[]] }. */
export const traceTable = ({ columns, rows }) => h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Dry-run trace' },
  h('table', { class: 'trace' }, h('caption', {}, 'Dry-run trace'),
    h('thead', {}, h('tr', {}, columns.map((c) => h('th', { scope: 'col' }, c)))),
    h('tbody', {}, rows.map((row) => h('tr', {}, row.map((cell) => h('td', {}, cell)))))));

export const newPad = () => ({ cols: ['', ''], rows: [['', ''], ['', ''], ['', '']] });
export const padIsEmpty = (pad) => !pad || ![...pad.cols, ...pad.rows.flat()].some(Boolean);

/** Editable dry-run table. Changes pad in place and calls onChange. Enter moves down, adding a row at the end. */
export function tracePad(pad, { onChange = () => {}, readOnly = false } = {}) {
  const el = h('section', { class: 'pad', 'aria-label': 'Trace scratchpad' });

  const cell = (r, c) => el.querySelector(`[data-cell="${r},${c}"]`);
  function change(mutate, focus) {
    mutate();
    onChange();
    draw();
    if (focus) cell(...focus)?.focus();
  }
  const addRow = (focus) => change(() => pad.rows.push(pad.cols.map(() => '')), focus);
  const addColumn = () => change(() => { pad.cols.push(''); pad.rows.forEach((row) => row.push('')); }, [-1, pad.cols.length]);
  const removeColumn = (c) => change(() => { pad.cols.splice(c, 1); pad.rows.forEach((row) => row.splice(c, 1)); }, [-1, Math.max(0, c - 1)]);

  function input(r, c) {
    const header = r < 0;
    const name = pad.cols[c] || `column ${c + 1}`;
    return h('input', {
      type: 'text', 'data-cell': `${r},${c}`, value: header ? pad.cols[c] : pad.rows[r][c], disabled: readOnly, autocomplete: 'off', spellcheck: 'false',
      placeholder: header && !readOnly ? 'variable' : null, 'aria-label': header ? `Name of column ${c + 1}` : `${name}, step ${r + 1}`,
      oninput: (e) => { if (header) pad.cols[c] = e.target.value; else pad.rows[r][c] = e.target.value; onChange(); },
      onkeydown: (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (r + 1 < pad.rows.length) cell(r + 1, c).focus(); else addRow([r + 1, c]);
      },
    });
  }

  function draw() {
    const button = (label, onclick, disabled) => h('button', { type: 'button', class: 'btn', disabled, onclick }, label);
    mount(el, h('p', { class: 'pad-title' }, readOnly ? 'Your scratchpad' : 'Trace scratchpad'),
      h('div', { class: 'table-scroll' }, h('table', { class: 'trace' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Step'), pad.cols.map((_, c) => h('th', { scope: 'col' }, h('span', { class: 'pad-head' }, input(-1, c),
          !readOnly && pad.cols.length > 1 && h('button', { type: 'button', class: 'pad-remove', 'aria-label': `Remove ${pad.cols[c] || `column ${c + 1}`}`, onclick: () => removeColumn(c) }, '×')))))),
        h('tbody', {}, pad.rows.map((row, r) => h('tr', {}, h('th', { scope: 'row' }, String(r + 1)), row.map((_, c) => h('td', {}, input(r, c)))))))),
      !readOnly && h('div', { class: 'row' }, button('Add variable', addColumn, pad.cols.length >= 8), button('Add step', () => addRow([pad.rows.length, 0])),
        button('Clear', () => change(() => Object.assign(pad, newPad()), [-1, 0]))));
  }
  draw();
  return el;
}

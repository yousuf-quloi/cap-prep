import { icon } from './icon.js';
import { h } from '../core/dom.js';
import { getState } from '../core/store.js';

/** Which kinds of bug still cause failed submissions. Fed by recordDebug(). */
export function patternPanel() {
  const rows = new Map();
  for (const { labels, solved, fails } of Object.values(getState().patterns)) {
    for (const label of new Set(labels)) {
      const row = rows.get(label) ?? { label, solved: 0, tried: 0, fails: 0 };
      row.tried += 1;
      row.solved += solved ? 1 : 0;
      row.fails += fails;
      rows.set(label, row);
    }
  }
  const list = [...rows.values()].sort((a, b) => (b.tried - b.solved) - (a.tried - a.solved) || b.fails - a.fails);
  return [h('h2', { id: 'patterns-h' }, icon('chart'), 'Error patterns'), list.length
    ? [h('div', { class: 'table-scroll' }, h('table', { class: 'topic-table' },
      h('thead', {}, h('tr', {}, ['Bug pattern', 'Tasks solved', 'Failed submissions'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, list.map((r) => h('tr', {}, h('th', { scope: 'row' }, r.label),
        h('td', { class: r.solved === r.tried ? 'good' : 'bad' }, `${r.solved === r.tried ? '✓' : '✗'} ${r.solved} of ${r.tried} tried`), h('td', {}, String(r.fails))))))),
    h('p', { class: 'muted small' }, 'Fed by the Debugging Lab and the AI audits. Most tasks hold two bugs, so a failed submission counts towards each of their patterns.')]
    : h('p', { class: 'empty' }, 'Submit a challenge in the Debugging Lab, or audit AI code, to see which kinds of bug catch you out.')];
}

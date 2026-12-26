import { icon } from '../../components/icon.js';
import { h, append } from '../../core/dom.js';
import { getState } from '../../core/store.js';
import { loadJSON } from '../../core/data.js';
import { patternPanel } from '../../components/pattern-panel.js';
import { guidePanel } from './panels.js';

export async function renderList(root, { stage }) {
  const { challenges } = await loadJSON('stage3_debugging.json');
  const { items, patterns } = getState();
  append(root, [
    h('p', { class: 'lead' }, 'Each program is nearly right. Find the bugs and fix them with as few edits as you can, in C++, Java or Python. Your code runs inside this page.'),
    h('ul', { class: 'section-list card' }, challenges.map((c, i) => {
      const item = items[c.id];
      const solved = patterns[c.id]?.solved;
      return h('li', {}, h('a', { href: `#/${stage.id}/practice?id=${c.id}` }, h('span', { class: `icon-tile ${solved ? 'is-done' : ''}` }, icon(solved ? 'right' : 'bug')), h('span', { class: 'section-name' }, h('strong', {}, `${i + 1}. ${c.title}`), h('span', { class: 'muted small' }, `${c.topic} · ${c.bugs.length} bugs`)),
        h('span', { class: solved ? 'good' : 'muted' }, item ? `${solved ? 'Solved' : 'Not solved yet'}, best ${Math.round(item.best * 100)}` : 'Not tried')));
    })),
    h('section', { class: 'card', 'aria-labelledby': 'patterns-h' }, patternPanel()),
  ]);
}

export async function renderGuide(root) { root.append(await guidePanel({ open: true })); }

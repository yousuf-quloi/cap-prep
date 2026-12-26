import { h, append } from '../../core/dom.js';
import { loadJSON } from '../../core/data.js';

export async function renderNotes(root, { stage, section, params }) {
  const { tabs } = await loadJSON('stage2/notes.json');
  const tab = tabs.find((t) => t.id === section);
  const current = tab.groups.find((g) => g.id === params.get('group')) ?? tab.groups[0];
  append(root, [h('p', { class: 'lead' }, tab.lead), h('div', { class: 'notes' },
    h('nav', { class: 'notes-nav', 'aria-label': `${tab.title} topics` }, tab.groups.map((g) =>
      h('a', { href: `#/${stage.id}/${tab.id}?group=${g.id}`, 'aria-current': g === current ? 'true' : null }, g.title))),
    h('article', {}, h('h2', {}, current.title),
      h('div', { class: 'note-grid' }, current.cards.map((card) => h('section', { class: 'note' }, h('h3', {}, card.title),
        h('ul', {}, card.points.map((p) => h('li', {}, p))), card.code && h('pre', { class: 'code' }, card.code)))),
      h('a', { class: 'btn btn-primary', href: `#/${stage.id}/drill?topic=${current.drill}` }, `Drill ${stage.sections.find((s) => s.id === current.drill).title}`)))]);
}

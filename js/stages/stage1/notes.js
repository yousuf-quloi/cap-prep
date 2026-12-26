import { h, append } from '../../core/dom.js';
import { loadJSON } from '../../core/data.js';

export async function renderNotes(root, { stage, params }) {
  const { topics } = await loadJSON('stage1/notes.json');
  const current = topics.find((t) => t.id === params.get('topic')) ?? topics[0];
  append(root, h('div', { class: 'notes' },
    h('nav', { class: 'notes-nav', 'aria-label': 'Note topics' }, topics.map((t) =>
      h('a', { href: `#/${stage.id}/notes?topic=${t.id}`, 'aria-current': t === current ? 'true' : null }, t.title))),
    h('article', {}, h('h2', {}, current.title), h('p', { class: 'lead' }, current.lead),
      h('div', { class: 'note-grid' }, current.cards.map((card) => h('section', { class: 'note' }, h('h3', {}, card.title),
        h('ul', {}, card.points.map((p) => h('li', {}, p))),
        card.wrong && h('div', { class: 'pair' },
          h('p', { class: 'pair-wrong' }, h('span', { class: 'sr-only' }, 'Wrong: '), h('s', {}, card.wrong)),
          h('p', { class: 'pair-right' }, h('span', { class: 'sr-only' }, 'Right: '), card.right))))),
      h('a', { class: 'btn btn-primary', href: `#/${stage.id}/${current.practice}` }, `Practise ${stage.sections.find((s) => s.id === current.practice).title.toLowerCase()}`))));
}

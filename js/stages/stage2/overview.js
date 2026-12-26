import { icon, iconTile } from '../../components/icon.js';
import { h, append, meter } from '../../core/dom.js';
import { getState } from '../../core/store.js';
import { sectionProgress } from '../../core/progress.js';

export function renderOverview(root, { stage }) {
  const last = getState().examHistory.find((e) => e.stage === stage.id);
  append(root, [
    h('p', { class: 'lead' }, 'Half of this module is AI literacy and half is core computer science. Revise with the two study tabs and the flashcards, drill by topic, then take the 40-question exam.'),
    h('ul', { class: 'section-list card' }, stage.sections.map((section) => {
      const p = sectionProgress(stage, section);
      return h('li', {}, h('a', { href: `#/${stage.id}/drill?topic=${section.id}` },
        iconTile(section.id), h('span', { class: 'section-name' }, h('strong', {}, section.title), h('span', { class: 'muted small' }, section.blurb)),
        h('span', { class: 'section-progress' }, meter(Math.round(p.done * 100), `${section.title} attempted`), h('small', {}, `${p.attempted} of ${p.total} ${section.unit}`))));
    })),
    h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: `#/${stage.id}/ai-notes` }, icon('book'), 'Start with AI Literacy'),
      h('a', { class: 'btn', href: `#/${stage.id}/exam` }, icon('timer'), 'Go to the exam'),
      last && h('a', { class: 'btn btn-quiet', href: `#/${stage.id}/exam?report=${last.id}` }, `Last exam: ${last.score} / ${last.total}`)),
  ]);
}

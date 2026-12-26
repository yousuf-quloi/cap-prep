import { icon, iconTile } from '../../components/icon.js';
import { h, append, meter } from '../../core/dom.js';
import { getState } from '../../core/store.js';
import { sectionProgress } from '../../core/progress.js';

export function renderOverview(root, { stage }) {
  const { examHistory } = getState();
  const last = examHistory.find((e) => e.stage === stage.id);
  append(root, [
    h('p', { class: 'lead' }, 'Read the notes for a section, then practise it with instant explanations. When most sections feel steady, take the 30-minute exam.'),
    h('ul', { class: 'section-list card' }, stage.sections.map((section) => {
      const p = sectionProgress(stage, section);
      return h('li', {}, h('a', { href: `#/${stage.id}/${section.id}` },
        iconTile(section.id), h('span', { class: 'section-name' }, h('strong', {}, section.title), h('span', { class: 'muted small' }, section.blurb)),
        h('span', { class: 'section-progress' }, meter(Math.round(p.done * 100), `${section.title} attempted`),
          h('small', {}, `${p.attempted} of ${p.total} ${section.unit}`))));
    })),
    h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: `#/${stage.id}/notes` }, icon('book'), 'Open study notes'),
      h('a', { class: 'btn', href: `#/${stage.id}/exam` }, icon('timer'), 'Go to the exam'),
      last && h('a', { class: 'btn btn-quiet', href: `#/${stage.id}/exam?report=${last.id}` }, `Last exam: ${last.score} / ${last.total}`)),
  ]);
}

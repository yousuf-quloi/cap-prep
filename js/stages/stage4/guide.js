import { icon, iconTile } from '../../components/icon.js';
import { h, append, meter } from '../../core/dom.js';
import { getState } from '../../core/store.js';
import { sectionProgress } from '../../core/progress.js';
import { loadJSON } from '../../core/data.js';

export function renderOverview(root, { stage }) {
  const last = getState().examHistory.find((e) => e.stage === stage.id);
  append(root, [
    h('p', { class: 'lead' }, 'In this round you solve a problem with an AI assistant, and the way you work with it counts as well as the result. Read the guide, then practise the two halves: asking well and checking well. The coding sets cover drives that still ask for code written by hand.'),
    h('ul', { class: 'section-list card' }, stage.sections.map((section) => {
      const p = sectionProgress(stage, section);
      return h('li', {}, h('a', { href: `#/${stage.id}/${section.id}` }, iconTile(section.id), h('span', { class: 'section-name' }, h('strong', {}, section.title), h('span', { class: 'muted small' }, section.blurb)),
        h('span', { class: 'section-progress' }, meter(Math.round(p.done * 100), `${section.title} attempted`), h('small', {}, `${p.attempted} of ${p.total} ${section.unit}`))));
    })),
    h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: `#/${stage.id}/guide` }, icon('bulb'), 'Read the workflow guide'), h('a', { class: 'btn', href: `#/${stage.id}/exam` }, icon('timer'), 'Take a timed set'),
      last && h('a', { class: 'btn btn-quiet', href: `#/${stage.id}/exam?report=${last.id}` }, `Last timed set: ${last.score} / ${last.total}`)),
  ]);
}

export async function renderGuide(root, { stage }) {
  const { steps, dimensions, formula } = await loadJSON('stage4/guide.json');
  append(root, [
    h('section', { class: 'stack' }, h('h2', {}, 'Five steps in 45 minutes'),
      h('ol', { class: 'flow' }, steps.map((s, i) => h('li', {}, h('div', { class: 'flow-head' }, h('span', { class: 'flow-n', 'aria-hidden': 'true' }, String(i + 1)), h('h3', {}, s.title), h('span', { class: 'muted small' }, s.minutes)),
        h('p', {}, s.does), h('p', { class: 'flow-say' }, s.say), h('p', { class: 'muted small' }, `Shows: ${s.dimension}`))))),
    h('section', { class: 'card stack' }, h('h2', {}, 'What is being judged'),
      h('div', { class: 'table-scroll' }, h('table', { class: 'rubric-table' }, h('thead', {}, h('tr', {}, ['Dimension', 'The question behind it', 'Weak', 'Strong'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, dimensions.map((d) => h('tr', {}, h('th', { scope: 'row' }, d.title), h('td', {}, d.asks), h('td', {}, h('span', { class: 'bad' }, '✗ '), d.weak), h('td', {}, h('span', { class: 'good' }, '✓ '), d.strong)))))),
      h('p', { class: 'muted small' }, 'Capgemini has not published an official rubric or its weights. These four dimensions follow candidate-preparation guides, and the scores in this app are estimates.')),
    h('section', { class: 'card stack' }, h('h2', {}, 'A prompt that leaves nothing to guess'),
      h('dl', { class: 'formula' }, formula.flatMap(([part, example]) => [h('dt', {}, part), h('dd', {}, example)])),
      h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: `#/${stage.id}/prompts` }, icon('pen'), 'Write a prompt'), h('a', { class: 'btn', href: `#/${stage.id}/audits` }, icon('search'), 'Audit AI code'))),
  ]);
}

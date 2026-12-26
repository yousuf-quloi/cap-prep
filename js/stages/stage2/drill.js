import { h, append } from '../../core/dom.js';
import { getState, update } from '../../core/store.js';
import { loadJSON } from '../../core/data.js';
import { practiceSet } from '../../components/practice-set.js';
import { metaFor, scratchpad } from './shared.js';

export async function renderDrill(root, { stage, params }) {
  const { questions } = await loadJSON('stage2_questions.json');
  const linked = questions.find((q) => q.id === params.get('q'));
  const topic = stage.sections.find((s) => s.id === (linked?.topic ?? params.get('topic'))) ?? stage.sections[0];
  const key = `stage2.drill.${topic.id}`;
  const session = getState().sessions[key] ?? { index: 0 };
  const set = practiceSet({
    key, session, title: `${topic.title} score`, questions: questions.filter((q) => q.topic === topic.id), meta: metaFor(stage, topic.id), params,
    aside: scratchpad(session, () => update((s) => { s.sessions[key] = session; })),
  });
  append(root, [h('h2', {}, 'Topic drill'),
    h('nav', { class: 'picker', 'aria-label': 'Topics' }, stage.sections.map((s) =>
      h('a', { href: `#/${stage.id}/drill?topic=${s.id}`, 'aria-current': s === topic ? 'true' : null }, `${s.title} (${s.items})`))),
    h('div', { class: `card ${topic.id === 'pseudocode' ? '' : 'narrow'}` }, set.el)]);
}

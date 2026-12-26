import { icon, pageIcon } from '../../components/icon.js';
import { h, append, segmented } from '../../core/dom.js';
import { getState } from '../../core/store.js';
import { renderList, renderGuide } from './list.js';
import { renderPractice } from './practice.js';
import { renderExam } from './exam.js';

export { startExam, finishExam } from './exam.js';

const TABS = [['', 'Challenges'], ['guide', 'Strategy and bug patterns']];
const views = { '': renderList, guide: renderGuide, practice: renderPractice, exam: renderExam };

export async function render(root, { stage, section, params }) {
  // While the round runs, hints, the guide and reference fixes stay out of reach.
  const active = getState().exam?.stage === stage.id;
  const current = active ? 'exam' : views[section] ? section : '';
  const exam = current === 'exam';
  append(root, [
    h('header', { class: 'stage-head' }, h('h1', {}, stage.title),
      !active && segmented('Mode', [['practice', 'Practice'], ['exam', `Exam, ${stage.exam.minutes} min`]], exam ? 'exam' : 'practice', (mode) => { location.hash = mode === 'exam' ? `#/${stage.id}/exam` : `#/${stage.id}`; })),
    !exam && h('nav', { class: 'tabs', 'aria-label': 'Stage 3 sections' }, TABS.map(([id, label]) => h('a', { href: `#/${stage.id}${id && `/${id}`}`, 'aria-current': current === id || (current === 'practice' && !id) ? 'page' : null }, id ? pageIcon(id) : icon('bug'), label))),
  ]);
  const body = h('div', { class: 'stage-body' });
  root.append(body);
  return views[current](body, { stage, params, meta: metaFor(stage) });
}
export const metaFor = (stage) => ({ stage: stage.id, section: 'debugging', sectionTitle: 'Debugging', route: `#/${stage.id}/practice` });

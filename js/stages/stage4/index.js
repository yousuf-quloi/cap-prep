import { pageIcon } from '../../components/icon.js';
import { h, append, segmented } from '../../core/dom.js';
import { getState } from '../../core/store.js';
import { renderOverview, renderGuide } from './guide.js';
import { renderPrompts } from './prompts.js';
import { renderAudits } from './audits.js';
import { renderCoding } from './coding.js';
import { renderExam } from './exam.js';

export { startExam, finishExam } from './exam.js';

const TABS = [['', 'Overview'], ['guide', 'Workflow guide'], ['prompts', 'Prompt builder'], ['audits', 'Audit the AI'], ['coding', 'Coding sets']];
const views = { '': renderOverview, guide: renderGuide, prompts: renderPrompts, audits: renderAudits, coding: renderCoding, exam: renderExam };

export async function render(root, { stage, section, params }) {
  // While a timed set runs, hints and reference solutions stay out of reach.
  const active = getState().exam?.stage === stage.id;
  const current = active ? 'exam' : views[section] ? section : '';
  const exam = current === 'exam';
  append(root, [
    h('header', { class: 'stage-head' }, h('h1', {}, stage.title),
      !active && segmented('Mode', [['practice', 'Practice, no clock'], ['exam', `Timed set, ${stage.exam.minutes} min`]], exam ? 'exam' : 'practice', (mode) => { location.hash = mode === 'exam' ? `#/${stage.id}/exam` : `#/${stage.id}`; })),
    !exam && h('nav', { class: 'tabs', 'aria-label': 'Stage 4 sections' }, TABS.map(([id, label]) => h('a', { href: `#/${stage.id}${id && `/${id}`}`, 'aria-current': current === id ? 'page' : null }, pageIcon(id), label))),
  ]);
  const body = h('div', { class: 'stage-body' });
  root.append(body);
  return views[current](body, { stage, params, meta: metaFor(stage, current) });
}

export const metaFor = (stage, section) => ({ stage: stage.id, section, sectionTitle: stage.sections.find((s) => s.id === section)?.title, route: `#/${stage.id}/${section}` });

import { pageIcon } from '../../components/icon.js';
import { h, append, segmented } from '../../core/dom.js';
import { getState } from '../../core/store.js';
import { renderOverview } from './overview.js';
import { renderNotes } from './notes.js';
import { renderGrammar, renderSituational } from './question-sets.js';
import { renderReading } from './reading.js';
import { renderListening } from './listening.js';
import { renderSpeaking } from './speaking.js';
import { renderEmail } from './email.js';
import { renderExam } from './exam.js';

export { startExam, finishExam } from './exam.js';

const views = {
  '': renderOverview, notes: renderNotes, grammar: renderGrammar, reading: renderReading, listening: renderListening,
  speaking: renderSpeaking, email: renderEmail, situational: renderSituational, exam: renderExam,
};

export async function render(root, { stage, section, params }) {
  // While an exam runs, notes and practice answers stay out of reach.
  const active = getState().exam?.stage === stage.id;
  const current = active ? 'exam' : views[section] ? section : '';
  const exam = current === 'exam';

  const tab = (id, label) => h('a', { href: `#/${stage.id}${id && `/${id}`}`, 'aria-current': current === id ? 'page' : null }, pageIcon(id), label);
  append(root, [
    h('header', { class: 'stage-head' }, h('h1', {}, stage.title),
      !active && segmented('Mode', [['practice', 'Practice, no clock'], ['exam', `Exam, ${stage.exam.minutes} min`]], exam ? 'exam' : 'practice',
        (mode) => { location.hash = mode === 'exam' ? `#/${stage.id}/exam` : `#/${stage.id}`; })),
    !exam && h('nav', { class: 'tabs', 'aria-label': 'Stage 1 sections' }, tab('', 'Overview'), tab('notes', 'Study notes'),
      stage.sections.map((s) => tab(s.id, s.title))),
  ]);
  const body = h('div', { class: 'stage-body' });
  root.append(body);
  const details = stage.sections.find((s) => s.id === current);
  const meta = details && { stage: stage.id, section: details.id, sectionTitle: details.title, route: `#/${stage.id}/${details.id}` };
  return views[current](body, { stage, params, meta });
}

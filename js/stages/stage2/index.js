import { pageIcon } from '../../components/icon.js';
import { h, append, segmented } from '../../core/dom.js';
import { getState } from '../../core/store.js';
import { renderOverview } from './overview.js';
import { renderNotes } from './notes.js';
import { renderFlashcards } from './flashcards.js';
import { renderDrill } from './drill.js';
import { renderExam } from './exam.js';

export { startExam, finishExam } from './exam.js';

const TABS = [['', 'Overview'], ['ai-notes', 'AI Literacy'], ['cs-notes', 'Core CS & Pseudocode'], ['flashcards', 'Flashcards'], ['drill', 'Topic drill']];
const views = { '': renderOverview, 'ai-notes': renderNotes, 'cs-notes': renderNotes, flashcards: renderFlashcards, drill: renderDrill, exam: renderExam };

export async function render(root, { stage, section, params }) {
  // While this stage's exam runs, notes and drill answers stay out of reach.
  const active = getState().exam?.stage === stage.id;
  const current = active ? 'exam' : views[section] ? section : '';
  const exam = current === 'exam';
  append(root, [
    h('header', { class: 'stage-head' }, h('h1', {}, stage.title),
      !active && segmented('Mode', [['practice', 'Practice, no clock'], ['exam', `Exam, ${stage.exam.minutes} min`]], exam ? 'exam' : 'practice',
        (mode) => { location.hash = mode === 'exam' ? `#/${stage.id}/exam` : `#/${stage.id}/drill`; })),
    !exam && h('nav', { class: 'tabs', 'aria-label': 'Stage 2 sections' }, TABS.map(([id, label]) =>
      h('a', { href: `#/${stage.id}${id && `/${id}`}`, 'aria-current': current === id ? 'page' : null }, pageIcon(id), label))),
  ]);
  const body = h('div', { class: 'stage-body' });
  root.append(body);
  return views[current](body, { stage, section: current, params });
}

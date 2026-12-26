import { icon, iconTile, pageIcon } from '../../components/icon.js';
import { h, append, segmented, meter, formatDate } from '../../core/dom.js';
import { getState } from '../../core/store.js';
import { renderGame } from './games.js';
import { renderExam } from './exam.js';

export { startExam, finishExam } from './exam.js';

export async function render(root, { stage, section, params }) {
  const active = getState().exam?.stage === stage.id;
  const known = stage.sections.some((s) => s.id === section);
  const current = active || section === 'exam' ? 'exam' : known ? section : '';
  const exam = current === 'exam';
  const tab = (id, label) => h('a', { href: `#/${stage.id}${id && `/${id}`}`, 'aria-current': current === id ? 'page' : null }, id ? pageIcon(id) : icon('dashboard'), label);
  append(root, [
    h('header', { class: 'stage-head' }, h('h1', {}, stage.title),
      !active && segmented('Mode', [['practice', 'Practice'], ['exam', `Full session, ${stage.exam.minutes} min`]], exam ? 'exam' : 'practice', (mode) => { location.hash = mode === 'exam' ? `#/${stage.id}/exam` : `#/${stage.id}`; })),
    !exam && h('nav', { class: 'tabs', 'aria-label': 'Stage 5 sections' }, tab('', 'Overview'), stage.sections.map((s) => tab(s.id, s.title))),
  ]);
  const body = h('div', { class: 'stage-body' });
  root.append(body);
  if (exam) return renderExam(body, { stage, params });
  if (current) return renderGame(body, { stage, section: current });
  return renderOverview(body, stage);
}

function renderOverview(root, stage) {
  const { items, examHistory } = getState();
  const last = examHistory.find((e) => e.stage === stage.id);
  append(root, [
    h('p', { class: 'lead' }, 'Learn the rules of each game before you race the clock. Speed counts only when the answer is right, so practise without a clock first.'),
    h('ul', { class: 'section-list card' }, stage.sections.map((s) => { const item = items[`game-${s.id}`]; return h('li', {}, h('a', { href: `#/${stage.id}/${s.id}` }, iconTile(s.id), h('span', { class: 'section-name' }, h('strong', {}, s.title), h('span', { class: 'muted small' }, s.blurb)),
      h('span', { class: 'section-progress' }, meter(item ? Math.round(item.best * 100) : 0, `${s.title} best score`), h('small', {}, item ? `Best ${Math.round(item.best * 100)}, ${formatDate(item.at)}` : `${s.minutes} minutes, not tried`)))); })),
    h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: `#/${stage.id}/motion` }, icon('play'), 'Start with the Motion Challenge'), h('a', { class: 'btn', href: `#/${stage.id}/exam` }, icon('timer'), 'Take the full session'),
      last && h('a', { class: 'btn btn-quiet', href: `#/${stage.id}/exam?report=${last.id}` }, `Last session: ${last.score} / ${last.total}`)),
  ]);
}

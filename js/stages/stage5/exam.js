import { icon } from '../../components/icon.js';
import { h, append, mount, formatDate, percent } from '../../core/dom.js';
import { getState, update, archiveExam } from '../../core/store.js';
import { refresh, showReport, openPendingSummary } from '../../core/exam-flow.js';
import { Timer, timerView } from '../../components/timer.js';
import { confirmModal, scoreSummary } from '../../components/modal.js';
import { GAMES, loadGameData, rulesView, runTimed, recordGame, resultView } from './games.js';

const POINTS = 25; // each of the four parts
const loadAll = async (stage) => Object.fromEntries(await Promise.all(stage.sections.map(async (s) => [s.id, await loadGameData(s.id)])));

/** runs[id] = { deadline, state, done }. A game that was never opened has no entry. */
export async function startExam(stage) {
  if (getState().exam) return;
  const now = Date.now();
  update((s) => { s.exam = { id: String(now), stage: stage.id, startedAt: now, deadline: now + stage.exam.minutes * 60000, runs: {} }; });
  refresh();
}

export async function finishExam(stage, reason = 'submitted') {
  const data = await loadAll(stage);
  const { exam } = getState();
  if (!exam || exam.stage !== stage.id) return;
  const breakdown = stage.sections.map((s) => {
    const run = exam.runs[s.id];
    if (run) recordGame(stage, s.id, run.state, data[s.id]);
    const score = run ? GAMES[s.id].module.describe(run.state, data[s.id]).score : 0;
    return { id: s.id, label: s.title, score: Math.round((score / 100) * POINTS), total: POINTS, note: run ? undefined : 'Not played' };
  });
  const sum = (key) => breakdown.reduce((n, b) => n + b[key], 0);
  const report = { id: exam.id, stage: stage.id, startedAt: exam.startedAt, finishedAt: Math.min(Date.now(), exam.deadline), reason, runs: Object.fromEntries(Object.entries(exam.runs).map(([id, r]) => [id, r.state])), breakdown, score: sum('score'), total: sum('total') };
  const inFull = Boolean(getState().full);
  archiveExam(report);
  const summary = () => scoreSummary({ title: reason === 'time' ? 'Time is up: session ended' : 'Session finished', score: report.score, total: report.total, note: 'Each part is worth 25 points.', breakdown, actions: [{ label: 'See the report', primary: true }] });
  showReport({ stage, report, summary, inFull });
}

export async function renderExam(root, { stage, params }) {
  const data = await loadAll(stage);
  const { exam, examHistory } = getState();
  if (exam?.stage === stage.id) return renderSession(root, stage, exam, data);
  const history = examHistory.filter((r) => r.stage === stage.id);
  const report = history.find((r) => r.id === params.get('report'));
  if (report) return renderReport(root, stage, report, data);
  const busy = Boolean(exam); // one exam at a time, across all stages
  append(root, h('div', { class: 'exam-start' },
    h('section', { class: 'card stack' }, h('h2', {}, `Four parts in ${stage.exam.minutes} minutes`), h('p', {}, 'The parts run one after another, each with its own clock. The rules appear before each part, and reading them uses only the session clock.'),
      h('table', { class: 'summary-table' }, h('tbody', {}, stage.sections.map((s) => h('tr', {}, h('th', { scope: 'row' }, s.title), h('td', {}, `${s.minutes} min`))))),
      h('div', {}, h('button', { type: 'button', class: 'btn btn-primary', disabled: busy, onclick: (e) => { e.currentTarget.disabled = true; startExam(stage); } }, icon('play'), 'Start session'), busy && h('p', { class: 'muted small' }, 'Another exam is running. Finish or quit it first.')),
      h('p', { class: 'muted small' }, 'The games follow the style that candidates describe. The real ones, and how they are scored, may differ.')),
    h('section', { class: 'card' }, h('h2', {}, 'Past sessions'), history.length ? h('ul', { class: 'history' }, history.map((r) => h('li', {}, h('a', { href: `#/${stage.id}/exam?report=${r.id}` }, h('span', {}, formatDate(r.startedAt)), h('strong', {}, `${r.score} / ${r.total}`))))) : h('p', { class: 'empty' }, 'Your session reports will be listed here.'))));
  return undefined;
}

function renderSession(root, stage, exam, data) {
  const save = () => update((s) => { if (s.exam?.id === exam.id) s.exam = exam; });
  const timer = new Timer({ seconds: stage.exam.minutes * 60, deadline: exam.deadline }).start(); // display only: the app shell ends the session
  const body = h('div', { class: 'stage-body' });
  const steps = h('ol', { class: 'session-steps' });
  let live = null;
  function show() {
    live?.stop();
    live = null;
    const current = stage.sections.find((s) => !exam.runs[s.id]?.done);
    mount(steps, stage.sections.map((s) => h('li', { class: exam.runs[s.id]?.done ? 'is-done' : '', 'aria-current': s === current ? 'step' : null }, `${exam.runs[s.id]?.done ? '✓ ' : ''}${s.title}`)));
    if (!current) { finishExam(stage); return; }
    const { id } = current;
    const end = () => { exam.runs[id].done = true; save(); show(); };
    if (exam.runs[id]) {
      if (exam.runs[id].deadline <= Date.now()) { end(); return; }
      live = runTimed({ id, data: data[id], minutes: current.minutes, run: exam.runs[id], onSave: save, onFinish: end });
      mount(body, h('div', { class: 'card stack' }, h('h2', {}, current.title), live.el));
      return;
    }
    mount(body, h('div', { class: 'card stack narrow' }, h('h2', {}, current.title), h('p', {}, current.blurb), rulesView(id), h('div', {}, h('button', { type: 'button', class: 'btn btn-primary', onclick: () => {
      exam.runs[id] = { deadline: Math.min(Date.now() + current.minutes * 60000, exam.deadline), state: GAMES[id].module.newState(), done: false }; save(); show(); } }, `Start, ${current.minutes} min`))));
  }
  append(root, [h('div', { class: 'exam-bar' }, timerView(timer, { label: 'Session time left', warnAt: [300, 60] }),
    h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => confirmModal({ title: 'Leave this session?', message: 'Your results will be deleted and nothing will be scored.', confirm: 'Delete this session', danger: true, onConfirm: () => { update((s) => { s.exam = null; }); refresh(); } }) }, 'Quit without a score')), steps, body]);
  show();
  return () => { live?.stop(); timer.stop(); };
}

function renderReport(root, stage, report, data) {
  append(root, [h('div', { class: 'report-head' }, h('h2', {}, `Session report, ${formatDate(report.startedAt)}`), h('p', { class: 'summary-score' }, h('strong', {}, `${report.score} / ${report.total}`), h('span', {}, `${percent(report.score, report.total)}%`))),
    report.breakdown.map((b, i) => h('details', { class: 'card panel', open: b.id === 'profile' || i === 0 }, h('summary', {}, h('strong', {}, b.label), h('span', {}, b.note ?? `${b.score} / ${b.total}`)), h('div', { class: 'panel-body' }, report.runs[b.id] ? resultView(b.id, report.runs[b.id], data[b.id]) : h('p', { class: 'empty' }, 'You did not reach this part.')))),
    h('div', { class: 'row' }, h('a', { class: 'btn', href: `#/${stage.id}/exam` }, 'Back to sessions'))]);
  openPendingSummary();
}

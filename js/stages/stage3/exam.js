import { icon } from '../../components/icon.js';
import { h, append, formatDate } from '../../core/dom.js';
import { getState, update, archiveExam, recordDebug } from '../../core/store.js';
import { loadJSON, shuffle } from '../../core/data.js';
import { refresh, showReport, openPendingSummary } from '../../core/exam-flow.js';
import { Timer, timerView } from '../../components/timer.js';
import { confirmModal, scoreSummary } from '../../components/modal.js';
import { createWorkbench } from './workbench.js';
import { evaluate, starter } from './engine.js';
import { failureOf, renderReport } from './report.js';
import { metaFor } from './index.js';

const loadBank = async () => { const [{ challenges }, { patterns }] = await Promise.all([loadJSON('stage3_debugging.json'), loadJSON('stage3/guide.json')]); return { challenges, patterns }; };

/** One random challenge. The last one drawn is avoided. */
export async function startExam(stage) {
  const { challenges } = await loadBank();
  if (getState().exam) return;
  const last = getState().examHistory.find((r) => r.stage === stage.id)?.challenge;
  const [challenge] = shuffle(challenges.filter((c) => c.id !== last));
  const now = Date.now();
  update((s) => { s.exam = { id: String(now), stage: stage.id, startedAt: now, deadline: now + stage.exam.minutes * 60000, challenge: challenge.id, work: { lang: s.sessions['stage3.lang'] ?? 'cpp', code: {}, hints: 0 } }; });
  refresh();
}

/** Scores the running round. Called by the submit button, and by the app shell when time runs out. */
export async function finishExam(stage, reason = 'submitted') {
  const { challenges, patterns } = await loadBank();
  const { exam } = getState();
  if (!exam || exam.stage !== stage.id) return;
  const challenge = challenges.find((c) => c.id === exam.challenge);
  const { lang } = exam.work;
  const code = exam.work.code[lang] ?? starter(challenge, lang);
  const verdict = evaluate(challenge, lang, code);
  const report = { id: exam.id, stage: stage.id, startedAt: exam.startedAt, finishedAt: Math.min(Date.now(), exam.deadline), reason, challenge: challenge.id, lang, code, score: verdict.points, total: 100 };
  const inFull = Boolean(getState().full);
  archiveExam(report);
  // Code that the runner cannot judge is not held against the user.
  if (!verdict.unsupported) recordDebug({ id: challenge.id, meta: metaFor(stage), title: challenge.title, score: verdict.points / 100, solved: verdict.solved, labels: challenge.bugs.map((b) => patterns[b.pattern]), failure: failureOf(challenge, verdict) });
  const summary = () => scoreSummary({
    title: reason === 'time' ? 'Time is up: fix submitted' : 'Fix submitted', score: verdict.points, total: 100,
    breakdown: [{ label: 'Tests passed', score: verdict.passed, total: verdict.total }, { label: 'Lines you changed', note: String(verdict.lines) }, { label: 'Lines in the minimal fix', note: String(verdict.minimum) }],
    actions: [{ label: 'See the report', primary: true }],
  });
  showReport({ stage, report, summary, inFull });
}

export async function renderExam(root, { stage, params }) {
  const { challenges, patterns } = await loadBank();
  const { exam, examHistory } = getState();
  if (exam?.stage === stage.id) return renderRound(root, stage, exam, challenges.find((c) => c.id === exam.challenge), patterns);
  const history = examHistory.filter((r) => r.stage === stage.id);
  const report = history.find((r) => r.id === params.get('report'));
  if (report) {
    renderReport(root, stage, report, challenges.find((c) => c.id === report.challenge), patterns);
  openPendingSummary();
    return undefined;
  }
  const busy = Boolean(exam); // one exam at a time, across all stages
  append(root, h('div', { class: 'exam-start' },
    h('section', { class: 'card stack' }, h('h2', {}, `One program, ${stage.exam.minutes} minutes`),
      h('p', {}, 'You get one random challenge. You can run the samples as often as you like. Hints, the trace and the strategy guide are off, and hidden tests run when you submit.'),
      h('table', { class: 'summary-table' }, h('tbody', {}, [['All tests pass', '80 points'], ['Small fix', 'up to 20 points'], ['Each line beyond the minimal fix', '5 points off'], ['Some tests still fail', 'up to 40 points']].map(([a, b]) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', {}, b))))),
      h('p', { class: 'muted small' }, 'This scoring is our own estimate. Capgemini has not published how it weighs a small fix. The code in the language selected at the end is the one that is scored.'),
      h('div', {}, h('button', { type: 'button', class: 'btn btn-primary', disabled: busy, onclick: (e) => { e.currentTarget.disabled = true; startExam(stage); } }, icon('play'), 'Start exam'), busy && h('p', { class: 'muted small' }, 'Another exam is running. Finish or quit it first.'))),
    h('section', { class: 'card' }, h('h2', {}, 'Past exams'), history.length
      ? h('ul', { class: 'history' }, history.map((r) => h('li', {}, h('a', { href: `#/${stage.id}/exam?report=${r.id}` }, h('span', {}, `${formatDate(r.startedAt)}, ${challenges.find((c) => c.id === r.challenge)?.title}`), h('strong', {}, `${r.score} / ${r.total}`)))))
      : h('p', { class: 'empty' }, 'Your exam reports will be listed here.'))));
  return undefined;
}

function renderRound(root, stage, exam, challenge, patterns) {
  const save = () => update((s) => { if (s.exam?.id === exam.id) s.exam = exam; });
  // Display only: the app shell closes the round at the deadline, whichever page is open.
  const timer = new Timer({ seconds: stage.exam.minutes * 60, deadline: exam.deadline }).start();
  const bench = createWorkbench({
    challenge, work: exam.work, mode: 'exam', patterns, timer: timerView(timer, { label: 'Time left', warnAt: [600, 300, 60] }), onSave: save,
    onSubmit: () => confirmModal({ title: 'Submit your fix?', message: 'The hidden tests will run, and you cannot change the code after this.', confirm: 'Submit fix', onConfirm: () => finishExam(stage) }),
  });
  append(root, [bench.el, h('div', {}, h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => confirmModal({ title: 'Leave this exam?', message: 'Your code will be deleted and nothing will be scored.', confirm: 'Delete this exam', danger: true, onConfirm: () => { update((s) => { s.exam = null; }); refresh(); } }) }, 'Quit without a score'))]);
  return () => { bench.stop(); timer.stop(); };
}

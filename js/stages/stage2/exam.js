import { icon } from '../../components/icon.js';
import { h, append, mount, segmented, percent, formatDate, formatClock } from '../../core/dom.js';
import { getState, update, recordAnswer, archiveExam } from '../../core/store.js';
import { loadJSON, shuffle } from '../../core/data.js';
import { refresh, showReport, openPendingSummary } from '../../core/exam-flow.js';
import { Timer, timerView } from '../../components/timer.js';
import { confirmModal, scoreSummary } from '../../components/modal.js';
import { createMcqSet } from '../../components/mcq.js';
import { metaFor, scratchpad, savedScratchpad } from './shared.js';
import { analyse, renderAnalytics } from './analytics.js';

const loadQuestions = async () => (await loadJSON('stage2_questions.json')).questions;
const pickById = (questions, ids) => ids.map((id) => questions.find((q) => q.id === id)).filter(Boolean);

/** 20 AI Literacy questions first, then 20 technical ones. The topic mix comes from the manifest. */
export async function startExam(stage) {
  const questions = await loadQuestions();
  if (getState().exam) return;
  const draw = (topic, n) => shuffle(questions.filter((q) => q.topic === topic)).slice(0, n);
  const { ai, ...technical } = stage.exam.draw;
  const paper = [...draw('ai', ai), ...shuffle(Object.entries(technical).flatMap(([topic, n]) => draw(topic, n)))];
  const now = Date.now();
  update((s) => {
    s.exam = { id: String(now), stage: stage.id, startedAt: now, deadline: now + stage.exam.minutes * 60000, paper: paper.map((q) => q.id),
      session: { index: 0, answers: {}, marked: {}, scratch: {} }, times: {} };
  });
  refresh();
}

/** Scores the running exam. Called by the submit button, and by the app shell when time runs out. */
export async function finishExam(stage, reason = 'submitted') {
  const questions = await loadQuestions();
  const { exam } = getState();
  if (!exam || exam.stage !== stage.id) return;
  const paper = pickById(questions, exam.paper);
  const { answers, marked, scratch } = exam.session;
  paper.forEach((q) => recordAnswer(q, answers[q.id], metaFor(stage, q.topic)));
  const report = {
    id: exam.id, stage: stage.id, startedAt: exam.startedAt, finishedAt: Math.min(Date.now(), exam.deadline), reason,
    paper: exam.paper, answers, marked, scratch, times: exam.times,
    score: paper.filter((q) => answers[q.id] === q.answer).length, total: paper.length,
  };
  const inFull = Boolean(getState().full);
  archiveExam(report);
  const { sections } = analyse(report, paper, stage);
  const summary = () => scoreSummary({
    title: reason === 'time' ? 'Time is up: exam submitted' : 'Exam submitted', score: report.score, total: report.total,
    note: `The benchmark is ${stage.exam.benchmark}%. Unanswered questions score zero, and there is no negative marking.`,
    breakdown: sections.map(({ label, score, total }) => ({ label, score, total })),
    actions: [{ label: 'See the analysis', primary: true }],
  });
  showReport({ stage, report, summary, inFull });
}

export async function renderExam(root, { stage, params }) {
  const questions = await loadQuestions();
  const { exam, examHistory } = getState();
  if (exam?.stage === stage.id) return renderRunner(root, stage, exam, pickById(questions, exam.paper));
  const history = examHistory.filter((r) => r.stage === stage.id);
  const report = history.find((r) => r.id === params.get('report'));
  if (report) return renderReport(root, stage, report, pickById(questions, report.paper));
  renderStart(root, stage, history);
}

function renderStart(root, stage, history) {
  const { minutes, targetSeconds, benchmark, draw } = stage.exam;
  const busy = Boolean(getState().exam); // one exam at a time, across all stages
  const total = Object.values(draw).reduce((a, b) => a + b, 0);
  append(root, h('div', { class: 'exam-start' },
    h('section', { class: 'card stack' }, h('h2', {}, `${total} questions in ${minutes} minutes`),
      h('p', {}, `${draw.ai} AI Literacy and ${total - draw.ai} technical questions, drawn at random. There is no negative marking, so answer everything.`),
      h('table', { class: 'summary-table' }, h('tbody', {}, Object.entries(draw).map(([topic, n]) =>
        h('tr', {}, h('th', { scope: 'row' }, stage.sections.find((s) => s.id === topic).title), h('td', {}, String(n)))))),
      h('p', { class: 'muted small' }, `Aim for about ${targetSeconds} seconds a question and ${benchmark}% overall. The clock keeps running if you reload or leave the page.`),
      h('div', {}, h('button', { type: 'button', class: 'btn btn-primary', disabled: busy, onclick: (e) => { e.currentTarget.disabled = true; startExam(stage); } }, icon('play'), 'Start exam'),
        busy && h('p', { class: 'muted small' }, 'Another exam is running. Finish or quit it first.'))),
    h('section', { class: 'card' }, h('h2', {}, 'Past exams'), history.length
      ? h('ul', { class: 'history' }, history.map((r) => h('li', {}, h('a', { href: `#/${stage.id}/exam?report=${r.id}` },
        h('span', {}, formatDate(r.startedAt)), h('strong', {}, `${r.score} / ${r.total}`), h('span', { class: 'muted' }, `${percent(r.score, r.total)}%`)))))
      : h('p', { class: 'empty' }, 'Your exam reports will be listed here.'))));
}

function renderRunner(root, stage, exam, paper) {
  const { session, times } = exam;
  const { minutes, targetSeconds } = stage.exam;
  const save = () => update((s) => { if (s.exam?.id === exam.id) s.exam = exam; });

  // Time per question: whichever question is on screen collects the seconds.
  let currentId = null;
  let last = Date.now();
  let unsaved = 0;
  const spent = h('p', { class: 'question-time' });
  function drawSpent() {
    const seconds = Math.floor(times[currentId] ?? 0);
    const over = seconds > targetSeconds;
    mount(spent, 'This question: ', h('strong', {}, formatClock(seconds)), h('span', { class: 'muted' }, over ? ` ${formatClock(seconds - targetSeconds)} over target` : ` of ${formatClock(targetSeconds)} target`));
    spent.classList.toggle('is-over', over);
  }
  function collect() {
    const now = Math.min(Date.now(), exam.deadline);
    const delta = Math.max(0, (now - last) / 1000);
    last = now;
    if (currentId) times[currentId] = (times[currentId] ?? 0) + delta;
    unsaved += delta;
  }
  const ticker = setInterval(() => {
    collect();
    drawSpent();
    if (unsaved >= 5) { unsaved = 0; save(); }
  }, 1000);

  const set = createMcqSet({
    questions: paper, meta: metaFor(stage, 'ai'), session, mode: 'exam', marking: true, aside: scratchpad(session, save), onSave: save,
    onShow(question) { collect(); currentId = question.id; drawSpent(); },
  });

  function submit() {
    const open = paper.filter((q) => session.answers[q.id] === undefined).length;
    const marked = Object.keys(session.marked).length;
    confirmModal({
      title: 'Submit the exam?', confirm: 'Submit exam',
      message: `${open ? `${open} unanswered.` : 'Every question has an answer.'} ${marked ? `${marked} marked for review.` : ''} You cannot change answers after this.`,
      onConfirm: () => { collect(); finishExam(stage); },
    });
  }

  // Display only: the app shell closes the exam at the deadline, whichever page is open.
  const timer = new Timer({ seconds: minutes * 60, deadline: exam.deadline }).start();
  append(root, [
    h('div', { class: 'exam-bar' }, timerView(timer, { label: 'Exam time left', warnAt: [600, 300, 60] }), spent,
      h('button', { type: 'button', class: 'btn btn-primary', onclick: submit }, 'Submit exam'),
      h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => confirmModal({
        title: 'Leave this exam?', message: 'Your answers will be deleted and nothing will be scored.', confirm: 'Delete this exam', danger: true,
        onConfirm: () => { update((s) => { s.exam = null; }); refresh(); } }) }, 'Quit without a score')),
    h('div', { class: 'card sim' }, set.el),
  ]);
  return () => { collect(); save(); clearInterval(ticker); timer.stop(); };
}

function renderReport(root, stage, report, paper) {
  const { targetSeconds } = stage.exam;
  const wrong = (q) => report.answers[q.id] !== q.answer;
  const filters = {
    all: ['All', () => true], missed: ['Missed', wrong], marked: ['Marked', (q) => report.marked[q.id]], slow: ['Over target time', (q) => (report.times[q.id] ?? 0) > targetSeconds],
  };
  const slot = h('div', { class: 'stack' });
  function show(name, startId) {
    const list = paper.filter(filters[name][1]);
    if (!list.length) { mount(slot, h('p', { class: 'empty' }, 'No questions in this group.')); return; }
    const time = h('p', { class: 'muted small' });
    // Bookmarks need each question's own topic, and onShow runs before any click.
    const meta = { ...metaFor(stage, list[0].topic) };
    const set = createMcqSet({
      questions: list, meta, session: { index: 0, answers: report.answers }, mode: 'review', startId, aside: savedScratchpad(report.scratch),
      onShow(q) { Object.assign(meta, metaFor(stage, q.topic)); time.textContent = `${meta.sectionTitle}. You spent ${formatClock(report.times[q.id] ?? 0)} on this question.`; },
    });
    mount(slot, set.el, time);
  }
  const choices = () => segmented('Questions to review', Object.entries(filters).map(([id, [label, test]]) => [id, `${label} (${paper.filter(test).length})`]), 'all', (v) => show(v));
  const filterSlot = h('div', {}, choices());
  const review = h('section', { class: 'card stack' }, h('h2', {}, 'Review the questions'), filterSlot, slot);

  append(root, [
    h('div', { class: 'report-head' }, h('h2', {}, `Exam report, ${formatDate(report.startedAt)}`),
      h('p', { class: 'summary-score' }, h('strong', {}, `${report.score} / ${report.total}`), h('span', {}, `${percent(report.score, report.total)}%`)),
      h('p', { class: 'muted' }, `${report.reason === 'time' ? 'Submitted when time ran out' : 'Submitted'} after ${formatClock((report.finishedAt - report.startedAt) / 1000)}.`)),
    renderAnalytics(report, paper, stage, (id) => { mount(filterSlot, choices()); show('all', id); review.scrollIntoView({ block: 'start' }); }),
    review,
    h('div', {}, h('a', { class: 'btn', href: `#/${stage.id}/exam` }, 'Back to exams')),
  ]);
  show('all');
  openPendingSummary();
}

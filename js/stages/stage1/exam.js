import { icon } from '../../components/icon.js';
import { h, append, mount, segmented, percent, formatDate, formatClock, revealCurrent } from '../../core/dom.js';
import { getState, update, recordAnswer, recordItem, archiveExam } from '../../core/store.js';
import { loadJSON, shuffle } from '../../core/data.js';
import { refresh, showReport, openPendingSummary } from '../../core/exam-flow.js';
import { Timer, timerView } from '../../components/timer.js';
import { confirmModal, scoreSummary } from '../../components/modal.js';
import { createMcqSet } from '../../components/mcq.js';
import { passageView, splitView } from './reading.js';
import { createPlayer, transcriptView } from './listening.js';
import { createStudio, promptView, rubricView, outlineView, saveRating, SPEAK_SECONDS } from './speaking.js';
import { briefView, createEditor, gradeView, compareView } from './email.js';
import { gradeEmail } from './email-grader.js';

async function loadBank() {
  const names = ['grammar', 'reading', 'listening', 'situational', 'speaking', 'email'];
  const files = await Promise.all(names.map((n) => loadJSON(`stage1/${n}.json`)));
  return Object.fromEntries(names.map((n, i) => [n, files[i]]));
}

const byId = (list, ids) => ids.map((id) => list.find((x) => x.id === id));
const metaFor = (stage, id) => ({ stage: stage.id, section: id, sectionTitle: stage.sections.find((s) => s.id === id).title, route: `#/${stage.id}/${id}` });

/** Turns stored ids into content. An exam and its report both read the paper through this. */
function openPaper(paper, bank) {
  const passage = byId(bank.reading.passages, paper.reading)[0];
  const dialogues = byId(bank.listening.dialogues, paper.listening);
  return {
    passage, dialogues,
    speaking: byId(bank.speaking.prompts, [paper.speaking])[0],
    email: byId(bank.email.prompts, [paper.email])[0],
    mcq: [
      { section: 'grammar', questions: byId(bank.grammar.questions, paper.grammar) },
      { section: 'reading', questions: passage.questions },
      { section: 'listening', questions: dialogues.flatMap((d) => d.questions) },
      { section: 'situational', questions: byId(bank.situational.questions, paper.situational) },
    ],
  };
}

export async function startExam(stage, playCap = 1) {
  const bank = await loadBank();
  if (getState().exam) return;
  const { draw, minutes } = stage.exam;
  const pick = (list, n) => shuffle(list).slice(0, n).map((x) => x.id);
  const now = Date.now();
  update((s) => {
    s.exam = {
      id: String(now), stage: stage.id, startedAt: now, deadline: now + minutes * 60000, playCap, step: 0,
      paper: {
        grammar: pick(bank.grammar.questions, draw.grammar), reading: pick(bank.reading.passages, draw.passages),
        listening: pick(bank.listening.dialogues, draw.dialogues), situational: pick(bank.situational.questions, draw.situational),
        speaking: pick(bank.speaking.prompts, draw.speaking)[0], email: pick(bank.email.prompts, draw.email)[0],
      },
      sessions: {}, plays: {}, speaking: null, email: { subject: '', body: '' },
    };
  });
  refresh();
}


/** Scores the running exam. Called by the submit button, and by the app shell when time runs out. */
export async function finishExam(stage, reason = 'submitted') {
  const bank = await loadBank();
  const { exam } = getState();
  if (!exam || exam.stage !== stage.id) return;
  const content = openPaper(exam.paper, bank);
  const answers = Object.assign({}, ...Object.values(exam.sessions).map((s) => s.answers));

  // A take cut off by the clock still counts for the seconds spoken before the deadline.
  let speaking = null;
  if (exam.speaking?.startedAt) {
    const cutOff = Math.min(SPEAK_SECONDS, Math.round((Math.min(Date.now(), exam.deadline) - exam.speaking.startedAt) / 1000));
    speaking = { seconds: exam.speaking.seconds ?? cutOff };
  }

  const breakdown = content.mcq.map(({ section, questions }) => ({
    section, label: metaFor(stage, section).sectionTitle, total: questions.length,
    score: questions.filter((q) => recordAnswer(q, answers[q.id], metaFor(stage, section))).length,
  }));
  const grade = gradeEmail(exam.email, content.email);
  if (exam.email.body.trim()) recordItem({ id: content.email.id, stage: stage.id, section: 'email', score: grade.score / grade.total });
  else grade.score = 0;
  breakdown.push({ section: 'email', label: 'Email', score: grade.score, total: grade.total });
  const sum = (key) => breakdown.reduce((n, b) => n + b[key], 0);
  const report = {
    id: exam.id, stage: stage.id, startedAt: exam.startedAt, finishedAt: Math.min(Date.now(), exam.deadline), reason,
    paper: exam.paper, answers, email: exam.email, speaking, breakdown, score: sum('score'), total: sum('total'),
  };
  const inFull = Boolean(getState().full);
  archiveExam(report);

  const summary = () => scoreSummary({
    title: reason === 'time' ? 'Time is up: exam submitted' : 'Exam submitted', score: report.score, total: report.total,
    note: 'Unanswered questions count as wrong. Speaking is self-rated in the report and is not part of this score.',
    breakdown: [...breakdown, { label: 'Speaking', note: speaking ? `Spoke for ${formatClock(speaking.seconds)}` : 'Not attempted' }],
  });
  showReport({ stage, report, summary, inFull });
}

export async function renderExam(root, { stage, params }) {
  const bank = await loadBank();
  const { exam, examHistory } = getState();
  if (exam?.stage === stage.id) return renderRunner(root, stage, exam, bank);
  const report = examHistory.find((r) => r.stage === stage.id && r.id === params.get('report'));
  if (report) return renderReport(root, stage, report, bank);
  renderStart(root, stage, examHistory.filter((r) => r.stage === stage.id));
}

function renderStart(root, stage, history) {
  let cap = 1;
  const busy = Boolean(getState().exam); // one exam at a time, across all stages
  const { draw, minutes } = stage.exam;
  const row = (name, detail) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, detail));
  append(root, h('div', { class: 'exam-start' },
    h('section', { class: 'card stack' }, h('h2', {}, `${minutes}-minute mock exam`),
      h('p', {}, 'One clock covers the whole paper. You can move between sections in any order. No feedback appears until you submit.'),
      h('table', { class: 'summary-table' }, h('tbody', {}, row('Grammar', `${draw.grammar} questions`), row('Reading', '1 passage, 5 questions'),
        row('Listening', `${draw.dialogues} conversations, 8 questions`), row('Situations', `${draw.situational} questions`), row('Speaking', '1 prompt, 1 take'), row('Email', '1 prompt'))),
      h('div', {}, h('p', { class: 'field-label' }, 'Listening limit'), segmented('Listening limit', [[1, 'Play once'], [2, 'Max 2 plays']], cap, (v) => { cap = v; })),
      h('p', { class: 'muted small' }, 'The clock keeps running if you reload or leave the page. Items are drawn at random each time.'),
      h('div', {}, h('button', { type: 'button', class: 'btn btn-primary', disabled: busy, onclick: (e) => { e.currentTarget.disabled = true; startExam(stage, cap); } }, icon('play'), 'Start exam'),
        busy && h('p', { class: 'muted small' }, 'Another exam is running. Finish or quit it first.'))),
    h('section', { class: 'card' }, h('h2', {}, 'Past exams'), history.length
      ? h('ul', { class: 'history' }, history.map((r) => h('li', {}, h('a', { href: `#/${stage.id}/exam?report=${r.id}` }, h('span', {}, formatDate(r.startedAt)), h('strong', {}, `${r.score} / ${r.total}`), h('span', { class: 'muted' }, `${percent(r.score, r.total)}%`)))))
      : h('p', { class: 'empty' }, 'Your exam reports will be listed here.'))));
}

function renderRunner(root, stage, exam, bank) {
  const content = openPaper(exam.paper, bank);
  const save = () => update((s) => { if (s.exam?.id === exam.id) s.exam = exam; });
  const sessionFor = (key) => (exam.sessions[key] ??= { index: 0, answers: {} });
  let stopStep = null;

  const mcq = (key, questions, section, onShow) =>
    createMcqSet({ questions, meta: metaFor(stage, section), session: sessionFor(key), mode: 'exam', onShow, onSave: () => { save(); drawNav(); } }).el;
  const answered = (key, questions) => questions.filter((q) => exam.sessions[key]?.answers[q.id] !== undefined).length;

  const mcqStep = (label, key, questions, build) => ({ label, status: () => `${answered(key, questions)}/${questions.length}`, open: () => questions.length - answered(key, questions), build });
  const [grammar, reading, , situational] = content.mcq;
  const steps = [
    mcqStep('Grammar', 'grammar', grammar.questions, () => h('div', { class: 'card narrow' }, mcq('grammar', grammar.questions, 'grammar'))),
    mcqStep('Reading', 'reading', reading.questions, () => splitView(passageView(content.passage).el, mcq('reading', reading.questions, 'reading'))),
    ...content.dialogues.map((d, i) => mcqStep(`Listening ${i + 1}`, d.id, d.questions, () => {
      const player = createPlayer(d, { getCap: () => exam.playCap, getPlays: () => exam.plays[d.id] ?? 0, addPlay: () => { exam.plays[d.id] = (exam.plays[d.id] ?? 0) + 1; save(); } });
      stopStep = () => player.stop();
      return h('div', { class: 'split is-even' }, player.el, h('div', { class: 'card' }, mcq(d.id, d.questions, 'listening')));
    })),
    mcqStep('Situations', 'situational', situational.questions, () => h('div', { class: 'card narrow' }, mcq('situational', situational.questions, 'situational'))),
    { label: 'Speaking', status: () => (exam.speaking ? 'done' : 'to do'), open: () => (exam.speaking ? 0 : 1), build() {
      const used = exam.speaking;
      const studio = createStudio(content.speaking, {
        recordingKey: `exam.${exam.id}`, allowRetake: false, finishedSeconds: used ? used.seconds ?? 0 : null,
        onStart: () => { exam.speaking = { startedAt: null, seconds: null }; save(); drawNav(); },
        onSpeak: () => { exam.speaking.startedAt = Date.now(); save(); },
        onFinish: (seconds) => { exam.speaking.seconds = seconds; save(); drawNav(); },
      });
      stopStep = () => studio.stop();
      return h('div', { class: 'card stack narrow' }, promptView(content.speaking), h('p', { class: 'muted small' }, 'You have one take. Leaving this section ends it.'), studio.el);
    } },
    { label: 'Email', status: () => (exam.email.body.trim() ? 'draft' : 'to do'), open: () => (exam.email.body.trim() ? 0 : 1), build: () =>
      h('div', { class: 'card stack narrow' }, briefView(content.email), createEditor(exam.email, () => { save(); drawNav(); })) },
  ];

  const nav = h('nav', { class: 'tabs', 'aria-label': 'Exam sections' });
  const body = h('div', { class: 'stage-body' });
  const foot = h('div', { class: 'row exam-foot' });
  function drawNav() {
    // Buttons are updated in place so that keyboard focus survives.
    steps.forEach((step, i) => {
      const button = nav.children[i] ?? nav.appendChild(h('button', { type: 'button', onclick: () => openStep(i) }));
      button.replaceChildren(step.label, h('small', {}, step.status()));
      if (i === exam.step) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
    });
  }
  function openStep(index) {
    stopStep?.();
    stopStep = null;
    exam.step = index;
    save();
    mount(body, steps[index].build());
    drawNav();
    revealCurrent(root);
    mount(foot, index < steps.length - 1 && h('button', { type: 'button', class: 'btn', onclick: () => openStep(index + 1) }, `Next section: ${steps[index + 1].label}`));
  }
  function submit() {
    const open = steps.reduce((n, s) => n + s.open(), 0);
    confirmModal({
      title: 'Submit the exam?', message: open ? `${open} ${open === 1 ? 'item is' : 'items are'} unanswered and will count as wrong.` : 'Every item has an answer. You cannot change answers after this.',
      confirm: 'Submit exam', onConfirm: () => { stopStep?.(); stopStep = null; finishExam(stage); },
    });
  }

  // Display only: the app shell closes the exam at the deadline, whichever page is open.
  const timer = new Timer({ seconds: stage.exam.minutes * 60, deadline: exam.deadline }).start();
  append(root, [
    h('div', { class: 'exam-bar' }, timerView(timer, { label: 'Exam time left', warnAt: [600, 300, 60] }),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: submit }, 'Submit exam'),
      h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => confirmModal({
        title: 'Leave this exam?', message: 'Your answers will be deleted and nothing will be scored.', confirm: 'Delete this exam', danger: true,
        onConfirm: () => { update((s) => { s.exam = null; }); refresh(); } }) }, 'Quit without a score')),
    nav, body, foot,
  ]);
  openStep(exam.step);
  return () => { stopStep?.(); timer.stop(); };
}

function renderReport(root, stage, report, bank) {
  const content = openPaper(report.paper, bank);
  const [grammar, reading, , situational] = content.mcq;
  const review = (questions, section, onShow) => createMcqSet({ questions, meta: metaFor(stage, section), session: { index: 0, answers: report.answers }, mode: 'review', onShow }).el;
  const scoreOf = (id) => { const b = report.breakdown.find((x) => x.section === id); return `${b.score} / ${b.total}`; };
  // Built on first open, so the page stays light.
  const panel = (label, score, build) => {
    const slot = h('div', { class: 'panel-body' });
    const el = h('details', { class: 'card panel' }, h('summary', {}, h('strong', {}, label), h('span', {}, score)), slot);
    el.addEventListener('toggle', () => { if (el.open && !slot.hasChildNodes()) append(slot, build()); });
    return el;
  };

  append(root, [
    h('div', { class: 'report-head' }, h('h2', {}, `Exam report, ${formatDate(report.startedAt)}`),
      h('p', { class: 'summary-score' }, h('strong', {}, `${report.score} / ${report.total}`), h('span', {}, `${percent(report.score, report.total)}%`)),
      h('p', { class: 'muted' }, `${report.reason === 'time' ? 'Submitted when time ran out' : 'Submitted'} after ${formatClock((report.finishedAt - report.startedAt) / 1000)}.`)),
    panel('Grammar', scoreOf('grammar'), () => review(grammar.questions, 'grammar')),
    panel('Reading', scoreOf('reading'), () => {
      const view = passageView(content.passage);
      return h('div', { class: 'split' }, view.el, review(reading.questions, 'reading', (q) => view.highlight(q.evidence)));
    }),
    panel('Listening', scoreOf('listening'), () => content.dialogues.map((d) => {
      const transcript = transcriptView(d);
      return h('div', {}, h('h3', {}, d.title), h('div', { class: 'split is-even' }, transcript.el, review(d.questions, 'listening', (q) => transcript.highlight(q.evidenceLine))));
    })),
    panel('Situations', scoreOf('situational'), () => review(situational.questions, 'situational')),
    panel('Email', scoreOf('email'), () => h('div', { class: 'stack' }, briefView(content.email), gradeView(gradeEmail(report.email, content.email)), compareView(report.email, content.email))),
    panel('Speaking', report.speaking ? 'Rate yourself' : 'Not attempted', () => h('div', { class: 'stack' }, promptView(content.speaking),
      report.speaking && createStudio(content.speaking, { recordingKey: `exam.${report.id}`, allowRetake: false, finishedSeconds: report.speaking.seconds, onFinish() {} }).el,
      report.speaking && rubricView(bank.speaking.rubric, {}, (r) => saveRating(content.speaking, bank.speaking.rubric, r, metaFor(stage, 'speaking'))),
      outlineView(content.speaking))),
    h('div', {}, h('a', { class: 'btn', href: `#/${stage.id}/exam` }, 'Back to exams')),
  ]);
  openPendingSummary();
}

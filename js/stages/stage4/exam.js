import { h, append, mount, formatDate, formatClock, percent } from '../../core/dom.js';
import { getState, update, archiveExam } from '../../core/store.js';
import { loadJSON, shuffle } from '../../core/data.js';
import { refresh, showReport, openPendingSummary } from '../../core/exam-flow.js';
import { Timer, timerView } from '../../components/timer.js';
import { confirmModal, scoreSummary } from '../../components/modal.js';
import { resultsTable } from '../../components/test-results.js';
import { LANGS } from '../../core/code-runner.js';
import { createCodingPane, problemView, solutionView, unsupportedNote } from './coding-pane.js';
import { judge, codeOf, starterOf } from './judge.js';
import { recordCoding } from './coding.js';
import { metaFor } from './index.js';

const pick = (set, problems) => set.problems.map((id) => problems.find((p) => p.id === id));

export async function startExam(stage, chosen) {
  const { sets } = await loadJSON('stage4_coding.json');
  const set = chosen ?? shuffle(sets)[0];
  if (getState().exam) return;
  const now = Date.now();
  const lang = getState().sessions['stage4.lang'] ?? 'cpp';
  update((s) => { s.exam = { id: String(now), stage: stage.id, startedAt: now, deadline: now + stage.exam.minutes * 60000, set: set.id, step: 0, work: Object.fromEntries(set.problems.map((id) => [id, { lang, code: {} }])) }; });
  refresh();
}

/** Scores the running set. Called by the submit button, and by the app shell when time runs out. */
export async function finishExam(stage, reason = 'submitted') {
  const { sets, problems } = await loadJSON('stage4_coding.json');
  const { exam } = getState();
  if (!exam || exam.stage !== stage.id) return;
  const set = sets.find((s) => s.id === exam.set);
  const meta = metaFor(stage, 'coding');
  const breakdown = pick(set, problems).map((problem, i) => {
    const work = exam.work[problem.id];
    const code = codeOf(problem, work);
    const verdict = judge(problem, work.lang, code);
    recordCoding(problem, verdict, meta);
    const worth = stage.exam.points[i];
    return { id: problem.id, label: problem.title, lang: work.lang, code, untouched: code === starterOf(problem, work.lang), unscored: Boolean(verdict.unsupported), score: verdict.unsupported ? 0 : Math.round(worth * verdict.share), total: verdict.unsupported ? 0 : worth, passed: verdict.passed, tests: verdict.total };
  });
  const sum = (key) => breakdown.reduce((n, b) => n + b[key], 0);
  const report = { id: exam.id, stage: stage.id, startedAt: exam.startedAt, finishedAt: Math.min(Date.now(), exam.deadline), reason, set: set.id, breakdown, score: sum('score'), total: sum('total') };
  const inFull = Boolean(getState().full);
  archiveExam(report);
  const summary = () => scoreSummary({
    title: reason === 'time' ? 'Time is up: set submitted' : 'Set submitted', score: report.score, total: report.total,
    note: breakdown.some((b) => b.unscored) ? 'One solution uses something that the runner in this page does not support, so it is left out of the score.' : 'Points depend on the share of tests passed.',
    breakdown: breakdown.map((b) => ({ label: b.label, score: b.score, total: b.total, note: b.unscored ? 'Not scored' : undefined })), actions: [{ label: 'See the report', primary: true }],
  });
  showReport({ stage, report, summary, inFull });
}

export async function renderExam(root, { stage, params }) {
  const { sets, problems } = await loadJSON('stage4_coding.json');
  const { exam, examHistory } = getState();
  if (exam?.stage === stage.id) return renderRound(root, stage, exam, pick(sets.find((s) => s.id === exam.set), problems));
  const history = examHistory.filter((r) => r.stage === stage.id);
  const report = history.find((r) => r.id === params.get('report'));
  if (report) return renderReport(root, stage, report, sets, problems);
  const busy = Boolean(exam); // one exam at a time, across all stages
  const wanted = params.get('set');
  append(root, h('div', { class: 'exam-start' },
    h('section', { class: 'card stack' }, h('h2', {}, `Two problems in ${stage.exam.minutes} minutes`),
      h('p', {}, `The first problem is worth ${stage.exam.points[0]} points and the second ${stage.exam.points[1]}. You can switch between them and run the samples at any time. Hints and solutions are off until you submit. Points depend on the share of tests passed.`),
      h('ul', { class: 'set-list' }, sets.map((set) => h('li', { class: set.id === wanted ? 'is-wanted' : '' }, h('div', {}, h('strong', {}, set.title), h('p', { class: 'muted small' }, pick(set, problems).map((p) => p.topic).join(' and '))),
        h('button', { type: 'button', class: `btn ${!wanted || set.id === wanted ? 'btn-primary' : ''}`, disabled: busy, 'aria-label': `Start ${set.title}`, onclick: () => startExam(stage, set) }, 'Start')))),
      busy && h('p', { class: 'muted small' }, 'Another exam is running. Finish or quit it first.'),
      h('p', { class: 'muted small' }, 'The clock keeps running if you reload or leave the page. Tests check results, not speed, although code that runs far too long is stopped.')),
    h('section', { class: 'card' }, h('h2', {}, 'Past sets'), history.length
      ? h('ul', { class: 'history' }, history.map((r) => h('li', {}, h('a', { href: `#/${stage.id}/exam?report=${r.id}` }, h('span', {}, `${formatDate(r.startedAt)}, ${sets.find((s) => s.id === r.set)?.title}`), h('strong', {}, `${r.score} / ${r.total}`)))))
      : h('p', { class: 'empty' }, 'Your reports will be listed here.'))));
  return undefined;
}

function renderRound(root, stage, exam, problems) {
  const save = () => update((s) => { if (s.exam?.id === exam.id) s.exam = exam; });
  const timer = new Timer({ seconds: stage.exam.minutes * 60, deadline: exam.deadline }).start(); // display only: the app shell closes the round
  const slot = h('div', { class: 'lab' });
  const nav = h('nav', { class: 'tabs', 'aria-label': 'Problems' });
  let pane = null;
  const touched = (p) => codeOf(p, exam.work[p.id]) !== starterOf(p, exam.work[p.id].lang);
  function drawNav() {
    problems.forEach((p, i) => {
      const button = nav.children[i] ?? nav.appendChild(h('button', { type: 'button', onclick: () => open(i) }));
      button.replaceChildren(`${i + 1}. ${p.title}`, h('small', {}, `${stage.exam.points[i]} points, ${touched(p) ? 'started' : 'not started'}`));
      if (i === exam.step) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
    });
  }
  function open(i) {
    pane?.stop();
    exam.step = i;
    save();
    pane = createCodingPane({ problem: problems[i], work: exam.work[problems[i].id], onSave: () => { save(); drawNav(); } });
    mount(slot, h('div', { class: 'card' }, problemView(problems[i])), pane.el);
    drawNav();
  }
  append(root, [
    h('div', { class: 'exam-bar' }, timerView(timer, { label: 'Time left', warnAt: [900, 300, 60] }),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: () => { const open2 = problems.filter((p) => !touched(p)).length; confirmModal({ title: 'Submit the set?', message: `${open2 ? `${open2 === 1 ? 'One problem has' : 'Both problems have'} not been started. ` : ''}The hidden tests will run, and you cannot change your code after this.`, confirm: 'Submit both solutions', onConfirm: () => finishExam(stage) }); } }, 'Submit set'),
      h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => confirmModal({ title: 'Leave this set?', message: 'Your code will be deleted and nothing will be scored.', confirm: 'Delete this attempt', danger: true, onConfirm: () => { update((s) => { s.exam = null; }); refresh(); } }) }, 'Quit without a score')),
    nav, slot]);
  open(exam.step);
  return () => { pane?.stop(); timer.stop(); };
}

function renderReport(root, stage, report, sets, problems) {
  append(root, [
    h('div', { class: 'report-head' }, h('h2', {}, `${sets.find((s) => s.id === report.set)?.title}, ${formatDate(report.startedAt)}`),
      h('p', { class: 'summary-score' }, h('strong', {}, `${report.score} / ${report.total}`), h('span', {}, `${percent(report.score, report.total)}%`)),
      h('p', { class: 'muted' }, `${report.reason === 'time' ? 'Submitted when time ran out' : 'Submitted'} after ${formatClock((report.finishedAt - report.startedAt) / 1000)}.`)),
    report.breakdown.map((b, i) => {
      const problem = problems.find((p) => p.id === b.id);
      const verdict = judge(problem, b.lang, b.code);
      return h('details', { class: 'card panel', open: i === 0 }, h('summary', {}, h('strong', {}, b.label), h('span', {}, b.unscored ? 'Not scored' : b.untouched ? 'Not started' : `${b.score} / ${b.total}`)),
        h('div', { class: 'panel-body' }, h('div', { class: 'split is-even' },
          h('section', { class: 'stack' }, h('h3', {}, `Your code, ${LANGS.find(([id]) => id === b.lang)[1]}`), h('pre', { class: 'code', tabindex: '0', 'aria-label': 'Your code' }, b.code), verdict.unsupported && unsupportedNote(verdict.unsupported), resultsTable(problem, verdict.results)),
          h('div', { class: 'stack' }, solutionView(problem, b.lang), h('h3', {}, 'Approach'), h('ol', { class: 'why' }, problem.hints.map((t) => h('li', {}, t)))))));
    }),
    h('div', {}, h('a', { class: 'btn', href: `#/${stage.id}/exam` }, 'Back to timed sets')),
  ]);
  openPendingSummary();
}

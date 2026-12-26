import { icon } from '../components/icon.js';
import { h, append, mount, percent, formatDate, formatClock } from '../core/dom.js';
import { getState, update, skipFullStage } from '../core/store.js';
import { goTo, refresh } from '../core/exam-flow.js';
import { Timer, timerView } from '../components/timer.js';
import { confirmModal } from '../components/modal.js';
import { patternPanel } from '../components/pattern-panel.js';
import { studyReport, clearance, downloadJSON } from './study-report.js';

const hoursAndMinutes = (minutes) => `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
export const totalMinutes = (manifest) => Math.round(manifest.stages.reduce((n, s) => n + s.exam.minutes, 0) + ((manifest.stages.length - 1) * manifest.fullExam.breakSeconds) / 60);

let moving = false;
/** Starts the current stage of the running simulation. loadStage comes from the app shell. */
export async function enterStage(manifest, loadStage) {
  if (moving) return;
  moving = true;
  try {
    const { full, exam } = getState();
    if (!full || exam) return;
    const stage = manifest.stages.find((s) => s.id === full.stages[full.step]);
    const module = await loadStage(stage.id);
    update((s) => { s.full.phase = 'stage'; s.full.breakUntil = null; });
    await module.startExam(stage);
    goTo(`#/${stage.id}/exam`);
  } finally { moving = false; }
}

export function renderFull(root, manifest, params, loadStage) {
  const { full, fullHistory } = getState();
  const report = fullHistory.find((r) => r.id === params.get('report'));
  if (report) return renderReport(root, manifest, report);
  if (full) return renderProgress(root, manifest, loadStage);
  return renderLauncher(root, manifest, loadStage);
}

const steps = (manifest, full) => h('ol', { class: 'session-steps' }, manifest.stages.map((s, i) => { const r = full.results[s.id]; return h('li', { class: r ? 'is-done' : '', 'aria-current': i === full.step ? 'step' : null }, `${r ? (r.skipped ? '– ' : '✓ ') : ''}${s.title}`); }));

function renderLauncher(root, manifest, loadStage) {
  const { exam, fullHistory } = getState();
  const breaks = manifest.fullExam.breakSeconds;
  append(root, [h('h1', {}, 'Full Round 1 simulation'),
    h('div', { class: 'exam-start' }, h('section', { class: 'card stack' }, h('h2', {}, `All five stages, ${hoursAndMinutes(totalMinutes(manifest))}`),
      h('p', {}, `The stages run one after another, each with its own clock. Between them you get a break of up to ${breaks} seconds, and the next stage then starts by itself. You see no results until the end.`),
      h('table', { class: 'summary-table' }, h('tbody', {}, manifest.stages.map((s) => h('tr', {}, h('th', { scope: 'row' }, `${s.number}. ${s.title}`), h('td', {}, `${s.exam.minutes} min`))), h('tr', {}, h('th', { scope: 'row' }, 'Four short breaks'), h('td', {}, `${(4 * breaks) / 60} min`)))),
      h('ul', { class: 'rules' }, ['Use a laptop, a quiet room and headphones.', 'Test your microphone in Stage 1 before you start.', 'Notes and practice pages stay closed until the end.'].map((t) => h('li', {}, t))),
      h('div', {}, h('button', { type: 'button', class: 'btn btn-primary', disabled: Boolean(exam), onclick: (e) => {
        e.currentTarget.disabled = true;
        const now = Date.now();
        update((s) => { s.full = { id: String(now), startedAt: now, stages: manifest.stages.map((x) => x.id), step: 0, phase: 'stage', breakUntil: null, breakSeconds: breaks, results: {} }; });
        enterStage(manifest, loadStage);
      } }, icon('play'), 'Start the simulation'), exam && h('p', { class: 'muted small' }, 'Another exam is running. Finish or quit it first.')),
      h('p', { class: 'muted small' }, 'The order and lengths are an estimate for 2026–27. Your campus drive may differ, so check your invitation.')),
    h('section', { class: 'card' }, h('h2', {}, 'Past simulations'), fullHistory.length ? h('ul', { class: 'history' }, fullHistory.map((r) => h('li', {}, h('a', { href: `#/full?report=${r.id}` }, h('span', {}, formatDate(r.startedAt)), h('strong', {}, `${r.stages.filter((id) => clearance(manifest, r.results[id]).id === 'pass').length} of 5 at Pass`))))) : h('p', { class: 'empty' }, 'Your clearance reports will be listed here.'))),
  ]);
}

function renderProgress(root, manifest, loadStage) {
  const { full, exam } = getState();
  const stage = manifest.stages.find((s) => s.id === full.stages[full.step]);
  const go = (label) => h('button', { type: 'button', class: 'btn btn-primary', onclick: (e) => { e.currentTarget.disabled = true; enterStage(manifest, loadStage); } }, label);
  const stop = h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => confirmModal({ title: 'End the simulation?', message: 'The stages you finished keep their own reports, but there will be no clearance report.', confirm: 'End simulation', danger: true, onConfirm: () => { update((s) => { s.full = null; s.exam = null; }); refresh(); } }) }, 'End the simulation');
  const body = h('section', { class: 'card stack narrow' });
  append(root, [h('h1', {}, 'Full Round 1 simulation'), steps(manifest, full), body]);

  if (exam) { mount(body, h('h2', {}, `${stage.title} is running`), h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: `#/${stage.id}/exam` }, 'Return to the exam'), stop)); return undefined; }
  if (full.phase === 'break') {
    const left = (full.breakUntil - Date.now()) / 1000;
    const timer = new Timer({ seconds: full.breakSeconds, deadline: full.breakUntil });
    mount(body, h('h2', {}, 'Short break'), h('p', {}, 'Look away from the screen, stand up and drink some water.'), left > 0 && timerView(timer, { label: 'Next stage starts in', warnAt: [15] }),
      h('p', {}, 'Next: ', h('strong', {}, `${stage.title}, ${stage.exam.minutes} minutes`), '.'), h('div', { class: 'row' }, go('Start the next stage now'), stop));
    if (left > 0) timer.start();
    return () => timer.stop();
  }
  mount(body, h('h2', {}, `${stage.title} ended without a score`), h('p', {}, 'You can start this stage again, or leave it out. A stage that is left out is shown as “Not taken” in the report.'),
    h('div', { class: 'row' }, go('Start this stage again'), h('button', { type: 'button', class: 'btn', onclick: () => { skipFullStage(); goTo(getState().full ? '#/full' : `#/full?report=${getState().fullHistory[0].id}`); } }, 'Leave it out'), stop));
  return undefined;
}

function renderReport(root, manifest, report) {
  const { pass, borderline, gates } = manifest.fullExam;
  const rows = manifest.stages.map((stage) => { const result = report.results[stage.id]; return { stage, result, verdict: clearance(manifest, result), gate: gates.includes(stage.id), value: result?.total ? percent(result.score, result.total) : null }; });
  const atRisk = rows.filter((r) => r.gate && r.verdict.id !== 'pass');
  const coding = rows.find((r) => !r.gate);
  const weakest = rows.filter((r) => r.verdict.id !== 'pass').sort((a, b) => (a.value ?? -1) - (b.value ?? -1));
  const { examHistory, mistakes } = getState();
  const open = Object.values(mistakes).filter((m) => !m.cleared).sort((a, b) => b.at - a.at);
  const data = () => studyReport(manifest, report);

  append(root, [
    h('div', { class: 'stage-head' }, h('div', {}, h('h1', {}, 'Sectional clearance report'), h('p', { class: 'muted' }, `Simulation of ${formatDate(report.startedAt)}, ${hoursAndMinutes(Math.round((report.finishedAt - report.startedAt) / 60000))} in total`)),
      h('div', { class: 'row no-print' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: () => window.print() }, icon('print'), 'Print or save as PDF'), h('button', { type: 'button', class: 'btn', onclick: () => downloadJSON(data()) }, icon('download'), 'Export JSON'))),
    h('section', { class: 'card stack' }, h('h2', {}, atRisk.length ? `${atRisk.length} of 4 elimination gates ${atRisk.length === 1 ? 'is' : 'are'} at risk` : 'All four elimination gates are at Pass'),
      h('p', {}, atRisk.length ? `Stages 1, 2, 3 and 5 act as gates: missing one can end the round, however well the others go. Put ${atRisk.map((r) => r.stage.title).join(' and ')} first.` : 'Stages 1, 2, 3 and 5 act as gates, and you reached the mark in each of them.'),
      h('p', {}, `Stage 4 separates candidates for the higher offers. ${coding.verdict.id === 'pass' ? 'Your result there supports that aim.' : coding.verdict.id === 'none' ? 'There is no score for it this time.' : 'Once the gates are safe, this is where extra practice pays most.'}`),
      h('div', { class: 'table-scroll' }, h('table', { class: 'topic-table clearance' }, h('thead', {}, h('tr', {}, ['Stage', 'Role', 'Score', 'Result', 'Time used', ''].map((t, i) => h('th', { scope: 'col', class: i === 5 ? 'no-print' : null }, t)))),
        h('tbody', {}, rows.map(({ stage, result, verdict, gate, value }) => h('tr', {}, h('th', { scope: 'row' }, `${stage.number}. ${stage.title}`), h('td', {}, gate ? 'Gate' : 'Higher offers'), h('td', {}, value === null ? '–' : `${result.score} / ${result.total} (${value}%)`),
          h('td', {}, h('span', { class: `verdict is-${verdict.id}` }, `${verdict.icon} ${verdict.label}`)), h('td', {}, result?.seconds ? formatClock(result.seconds) : '–'),
          h('td', { class: 'no-print' }, result?.reportId && examHistory.some((r) => r.id === result.reportId) && h('a', { href: `#/${stage.id}/exam?report=${result.reportId}` }, 'Details'))))))),
      h('p', { class: 'muted small' }, `Pass is ${pass}% or more, and Borderline is ${borderline}% to ${pass - 1}%. These marks are our own estimate, because Capgemini does not publish its cut-offs. Speaking in Stage 1 is self-rated and is not included.`)),
    h('section', { class: 'card stack' }, h('h2', {}, 'What to do next'), weakest.length ? h('ol', { class: 'why' }, weakest.map(({ stage, verdict }) => h('li', {}, h('strong', {}, stage.title), ` (${verdict.label.toLowerCase()}): `, NEXT[stage.id], ' ', h('a', { class: 'no-print', href: `#/${stage.id}` }, 'Practise')))) : h('p', {}, 'Every stage is at Pass. Repeat the simulation in a few days to confirm that the result holds.')),
    h('section', { class: 'card' }, patternPanel()),
    h('section', { class: 'card stack' }, h('h2', {}, `Open mistakes (${open.length})`), open.length ? [h('ul', { class: 'why' }, open.slice(0, 15).map((m) => h('li', {}, h('strong', {}, `${m.sectionTitle}: `), m.prompt.replace(/\[\[|\]\]/g, ''), h('br'), h('span', { class: 'muted' }, `${m.terms ? 'Work on' : 'Answer'}: ${m.terms ? m.explanation : m.correct}`)))), open.length > 15 && h('p', { class: 'muted small' }, `And ${open.length - 15} more. The JSON export holds them all.`)] : h('p', { class: 'empty' }, 'No open mistakes.')),
    h('div', { class: 'row no-print' }, h('a', { class: 'btn', href: '#/full' }, 'Back to simulations'), h('a', { class: 'btn', href: '#/dashboard' }, 'Dashboard')),
  ]);
}
const NEXT = {
  stage1: 'go through your grammar mistakes, then do one listening set and one email a day.', stage2: 'drill your weakest topic, and trace two pseudocode questions a day on the scratchpad.', stage3: 'solve two challenges a day and compare the number of lines you changed with the minimal fix.',
  stage4: 'write one full prompt and audit one AI answer a day, then take a coding set at the weekend.', stage5: 'play each game once without a clock and once against it, every second day.',
};

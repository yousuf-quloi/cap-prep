import { icon, iconTile } from '../components/icon.js';
import { svg } from '../components/svg.js';
import { h, append, mount, meter, plain, segmented, formatDate } from '../core/dom.js';
import { getState, update, resetProgress, subscribe } from '../core/store.js';
import { overallReadiness, stageProgress } from '../core/progress.js';
import { patternPanel } from '../components/pattern-panel.js';
import { totalMinutes } from './full.js';
import { studyReport, downloadJSON } from './study-report.js';
import { confirmModal } from '../components/modal.js';

const pct = (x) => Math.round(x * 100);
const RING = 2 * Math.PI * 52;
const ring = (value) => h('div', { class: 'ring', role: 'progressbar', 'aria-label': 'Overall readiness', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(value) },
  svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, svg('circle', { cx: 60, cy: 60, r: 52, class: 'ring-track' }), value > 0 && svg('circle', { cx: 60, cy: 60, r: 52, class: 'ring-value', 'stroke-dasharray': `${(RING * value) / 100} ${RING}` })), h('strong', {}, `${value}%`));

export function renderDashboard(root, manifest) {
  const readyStages = manifest.stages.filter((s) => s.status === 'ready');
  const readinessEl = h('section', { class: 'card readiness', 'aria-labelledby': 'readiness-h' });
  const stagesEl = h('div', { class: 'stage-grid' });
  const logEl = h('div', {});
  const patternEl = h('section', { class: 'card', 'aria-labelledby': 'patterns-h' });
  const countEl = h('p', { class: 'countdown', role: 'timer' });
  let tab = 'mistakes';

  function drawProgress() {
    const value = pct(overallReadiness(manifest.stages));
    mount(readinessEl, ring(value), h('div', { class: 'stack' }, h('h2', { id: 'readiness-h' }, icon('target'), 'Overall readiness'),
      h('p', { class: 'muted small' }, `Marks earned across every item in all ${readyStages.length} stages. Items you have not tried count as zero.`)));
    mount(stagesEl, manifest.stages.map((stage) => {
      if (stage.status !== 'ready') {
        return h('a', { class: 'card stage-card is-planned', href: `#/${stage.id}` },
          h('h3', {}, `${stage.number}. ${stage.title}`), h('p', { class: 'muted small' }, stage.summary), h('p', { class: 'stage-foot' }, `Phase ${stage.phase}`));
      }
      const { done, score } = stageProgress(stage);
      return h('a', { class: 'card stage-card', href: `#/${stage.id}` },
        h('span', { class: 'stage-top' }, iconTile(stage.id), icon('arrow', 'stage-go')), h('h3', {}, `${stage.number}. ${stage.title.replace('-', '\u2011')}`), h('p', { class: 'muted small' }, stage.summary),
        meter(pct(done), `${stage.title} completion`), h('p', { class: 'stage-foot' }, `${pct(done)}% attempted · ${pct(score)}% earned`));
    }));
  }

  const drawPatterns = () => mount(patternEl, patternPanel());

  function drawLog() {
    const { mistakes, bookmarks } = getState();
    const newest = (a, b) => b[1].at - a[1].at;
    const open = Object.entries(mistakes).filter(([, m]) => !m.cleared).sort(newest);
    const cleared = Object.values(mistakes).length - open.length;
    const saved = Object.entries(bookmarks).sort(newest);
    const heading = (item) => h('summary', {}, h('span', { class: 'log-section' }, item.sectionTitle), h('span', {}, plain(item.prompt)));

    const mistakeRow = ([id, m]) => h('details', { class: 'log-item' }, heading(m), m.code && h('pre', { class: 'code' }, m.code),
      h('dl', {}, h('dt', {}, m.terms?.[0] ?? 'You chose'), h('dd', { class: 'bad' }, m.chosen ?? 'No answer'),
        h('dt', {}, m.terms?.[1] ?? 'Correct answer'), h('dd', { class: 'good' }, m.correct), h('dt', {}, m.terms?.[2] ?? 'Why'), h('dd', {}, m.explanation)),
      h('p', { class: 'muted small' }, `Missed ${m.count} ${m.count === 1 ? 'time' : 'times'}, last on ${formatDate(m.at)}`),
      h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: `${m.href}&retry=1` }, icon('reset'), 'Retry question'),
        h('button', { type: 'button', class: 'btn', onclick: () => update((s) => { s.mistakes[id].cleared = true; }) }, 'Mark as reviewed')));
    const bookmarkRow = ([id, b]) => h('details', { class: 'log-item' }, heading(b),
      h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: b.href }, 'Open question'),
        h('button', { type: 'button', class: 'btn', onclick: () => update((s) => { delete s.bookmarks[id]; }) }, 'Remove bookmark')));

    const showing = tab === 'mistakes' ? open : saved;
    mount(logEl,
      segmented('Review list', [['mistakes', `Mistakes (${open.length})`], ['bookmarks', `Bookmarks (${saved.length})`]], tab, (v) => { tab = v; drawLog(); }),
      showing.length ? showing.map(tab === 'mistakes' ? mistakeRow : bookmarkRow)
        : h('p', { class: 'empty' }, tab === 'mistakes'
          ? 'No open mistakes. Questions you get wrong in practice or an exam are collected here with the explanation.'
          : 'No bookmarks yet. Use “Bookmark” on any question to keep it here.'),
      tab === 'mistakes' && cleared > 0 && h('p', { class: 'muted small' }, `${cleared} cleared by a correct retry or a review.`));
  }

  const slot = h('input', {
    type: 'datetime-local', id: 'exam-slot', value: getState().settings.examSlot ?? '',
    onchange: (e) => { update((s) => { s.settings.examSlot = e.target.value || null; }); drawCountdown(); },
  });
  function drawCountdown() {
    const { examSlot } = getState().settings;
    if (!examSlot) { countEl.textContent = 'Set your slot to start the countdown.'; countEl.className = 'countdown is-empty'; return; }
    const left = Math.floor((new Date(examSlot) - Date.now()) / 1000);
    countEl.className = 'countdown';
    if (left <= 0) { countEl.textContent = 'Your exam slot has started or passed.'; countEl.classList.add('is-empty'); return; }
    const parts = [[Math.floor(left / 86400), 'days'], [Math.floor(left / 3600) % 24, 'hours'], [Math.floor(left / 60) % 60, 'min'], [left % 60, 'sec']];
    mount(countEl, parts.map(([n, unit]) => h('span', {}, h('strong', {}, String(n).padStart(2, '0')), h('small', {}, unit))));
  }

  append(root, [
    h('h1', {}, 'Dashboard'),
    h('div', { class: 'dash-top' }, readinessEl,
      h('section', { class: 'card' }, h('h2', {}, icon('calendar'), 'Time to exam slot'), countEl,
        h('label', { for: 'exam-slot', class: 'field-label' }, 'Exam date and time'), slot)),
    h('section', { class: 'card launch', 'aria-labelledby': 'full-h' }, h('div', { class: 'launch-text' }, iconTile('full'), h('div', {}, h('h2', { id: 'full-h' }, 'Full Exam Mode'), h('p', { class: 'muted' }, `All five stages back to back in ${Math.floor(totalMinutes(manifest) / 60)} h ${totalMinutes(manifest) % 60} min, with a clearance report at the end.`))),
      h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: '#/full' }, icon('play'), getState().full ? 'Return to the simulation' : 'Open Full Exam Mode'), getState().fullHistory[0] && h('a', { class: 'btn', href: `#/full?report=${getState().fullHistory[0].id}` }, 'Last clearance report'))),
    h('h2', {}, 'Stages'), stagesEl,
    h('section', { class: 'card log', 'aria-labelledby': 'log-h' }, h('h2', { id: 'log-h' }, icon('alert'), 'Mistake log'), logEl),
    patternEl,
    h('p', { class: 'dash-foot muted small' }, 'Unofficial practice site, not affiliated with Capgemini. Progress is stored only in this browser. ',
      h('button', { type: 'button', class: 'link', onclick: () => downloadJSON(studyReport(manifest, getState().fullHistory[0])) }, 'Export study report'), ' · ',
      h('button', { type: 'button', class: 'link', onclick: () => confirmModal({
        title: 'Reset all progress?', message: 'This deletes scores, mistakes, bookmarks, email drafts and exam history from this browser. Your theme and exam slot stay.',
        confirm: 'Reset progress', danger: true, onConfirm: resetProgress }) }, 'Reset progress')),
  ]);
  drawProgress(); drawLog(); drawPatterns(); drawCountdown();
  const interval = setInterval(drawCountdown, 1000);
  const unsubscribe = subscribe(() => { drawProgress(); drawLog(); drawPatterns(); });
  return () => { clearInterval(interval); unsubscribe(); };
}

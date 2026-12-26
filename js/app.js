import { icon, pageIcon } from './components/icon.js';
import { h, mount, formatClock, revealCurrent } from './core/dom.js';
import { getState, update, subscribe } from './core/store.js';
import { loadJSON } from './core/data.js';
import { closeModal, toast } from './components/modal.js';
import { renderDashboard } from './views/dashboard.js';
import { renderFull, enterStage } from './views/full.js';
import { renderPlaceholder } from './views/placeholder.js';

const main = document.getElementById('main');
const sidebar = document.getElementById('sidebar');
const themeButton = document.getElementById('theme-button');
const countdown = document.getElementById('countdown-chip');
const examChip = document.getElementById('exam-chip');

let manifest;
let cleanup = null;
let renderId = 0;

/** A stage with status "ready" in the manifest must have js/stages/<id>/index.js. */
const loadStage = (id) => import(`./stages/${id}/index.js`);

function parseRoute() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  const [view = 'dashboard', section = ''] = path.split('/');
  return { view: view || 'dashboard', section, params: new URLSearchParams(query) };
}

function drawNav(view) {
  // The short name shows in the bottom bar on phones, the full one in the sidebar.
  const link = (id, label, short, note) => h('a', { href: `#/${id}`, 'aria-current': view === id || (id === 'dashboard' && view === 'full') ? 'page' : null, 'aria-label': label },
    pageIcon(id), h('span', { class: 'nav-long' }, label), h('span', { class: 'nav-short' }, short), note && h('small', {}, note));
  mount(sidebar, h('nav', { 'aria-label': 'Main' }, link('dashboard', 'Dashboard', 'Home'),
    manifest.stages.map((s) => link(s.id, `${s.number}. ${s.title}`, s.short, s.status === 'ready' ? null : `Phase ${s.phase}`))));
}

async function render() {
  const id = ++renderId;
  const route = parseRoute();
  // During a full simulation, only the running stage, the simulation page and the dashboard are open.
  const { full, exam } = getState();
  if (full && !['dashboard', 'full'].includes(route.view) && route.view !== exam?.stage) { location.replace(exam ? `#/${exam.stage}/exam` : '#/full'); return; }
  cleanup?.();
  cleanup = null;
  closeModal();
  drawNav(route.view);

  const stage = manifest.stages.find((s) => s.id === route.view);
  const root = h('div', { class: 'view' });
  document.title = `${stage ? stage.title : route.view === 'full' ? 'Full simulation' : 'Dashboard'} · Exceller Prep Hub`;
  try {
    let stop;
    if (route.view === 'full') stop = renderFull(root, manifest, route.params, loadStage);
    else if (!stage) stop = renderDashboard(root, manifest);
    else if (stage.status !== 'ready') stop = renderPlaceholder(root, stage);
    else {
      // Every stage module exports render(root, { stage, section, params }) and may return a cleanup function.
      const module = await loadStage(stage.id);
      stop = await module.render(root, { stage, ...route });
    }
    if (id !== renderId) { stop?.(); return; }
    cleanup = stop ?? null;
  } catch (error) {
    if (id !== renderId) return;
    console.error(error);
    mount(root, h('h1', {}, 'This page did not load'), h('p', {}, error.message),
      h('button', { class: 'btn btn-primary', onclick: render }, 'Try again'));
  }
  mount(main, root);
  revealCurrent(root);
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
  tick(); // show or hide the exam chip with the page, not up to a second later
}

const systemDark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const theme = getState().settings.theme ?? (systemDark.matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  mount(themeButton, icon(theme === 'dark' ? 'sun' : 'moon'));
  themeButton.setAttribute('aria-label', label);
  themeButton.title = label;
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#000000' : '#ffffff';
}
themeButton.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  update((s) => { s.settings.theme = next; });
});
systemDark.addEventListener('change', applyTheme);

/** Top-bar clocks. Also closes an exam that runs out while another page, or no page, is open. */
let finishing = false;
async function tick() {
  const { settings, exam, full } = getState();
  const days = settings.examSlot ? (new Date(settings.examSlot) - Date.now()) / 864e5 : -1;
  countdown.hidden = days < 0;
  if (days >= 0) mount(countdown, icon('calendar'), days >= 1 ? `${Math.floor(days)} ${Math.floor(days) === 1 ? 'day' : 'days'} to exam` : 'Exam within 24 hours');
  examChip.hidden = !exam;
  // The break is over. After a long absence, wait for the user instead of starting a clock behind their back.
  const overdue = full?.phase === 'break' && !exam ? Date.now() - full.breakUntil : -1;
  if (overdue >= 0 && overdue < 600000) enterStage(manifest, loadStage);
  if (!exam) return;
  const left = (exam.deadline - Date.now()) / 1000;
  mount(examChip, icon('timer'), h('span', { class: 'chip-text' }, 'Exam running '), formatClock(left));
  examChip.href = `#/${exam.stage}/exam`;
  if (left <= 0 && !finishing) {
    finishing = true;
    try {
      const stage = manifest.stages.find((s) => s.id === exam.stage);
      const module = await loadStage(stage.id);
      await module.finishExam(stage, 'time');
    } catch (error) { console.error(error); } finally { finishing = false; }
  }
}

window.addEventListener('store:unsaved', () => toast('This browser is not saving data. Progress will be lost when you close the tab.'));
window.addEventListener('hashchange', render);
subscribe(applyTheme);
applyTheme();

try {
  manifest = await loadJSON('manifest.json');
  await render();
  tick();
  setInterval(tick, 1000);
} catch (error) {
  mount(main, h('h1', {}, 'The app could not start'), h('p', {}, error.message));
}

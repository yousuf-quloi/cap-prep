import { h, append, mount } from '../../core/dom.js';
import { recordDebug } from '../../core/store.js';
import { loadJSON } from '../../core/data.js';
import { Timer, timerView } from '../../components/timer.js';
import * as motion from './motion.js';
import * as grid from './grid.js';
import * as logic from './logic.js';
import * as profile from './profile.js';

/** Each module exports newState(), describe(state, data) and create({ data, state, timed, onSave, onDone }) → { el, stop }. */
export const GAMES = {
  motion: { module: motion, data: 'stage5/motion.json', rules: ['Bring the red ball to the hole.', 'The ball slides in all four directions. A block slides only along its length. Hatched cells never move.', 'One slide of one piece is one move, over any distance.', 'In the timed game, solving close to par takes you up two levels. You can skip a level that is stuck.'] },
  grid: { module: grid, rules: ['A dot appears for 1.5 seconds. Remember where it was.', 'Answer a quick yes-or-no question about shapes within 4 seconds. You can press Y or N.', 'After 3 to 6 dots, select the positions in the order in which they appeared.', 'Remember every dot and the next round is harder.'] },
  logic: { module: logic, rules: ['Geo-Sudo: every row and column holds each symbol once. Find the symbol in the “?” cell.', 'Switches: a code reorders four symbols. The code 2 4 1 3 puts the second input first, the fourth input second, and so on.', 'Matrices: find the rule for direction, shading and number.', 'The types take turns. A right answer raises the level of that type, and a wrong one lowers it.'] },
  profile: { module: profile, data: 'stage5/profile.json', rules: ['Rate 24 statements from “strongly disagree” to “strongly agree”.', 'Choose one side in 12 pairs. Both sides are good qualities.', 'Some statements return in other words. Honest answers agree with each other without effort.', 'Choosing an answer moves you on. You can go back.'] },
};
export const loadGameData = (id) => (GAMES[id].data ? loadJSON(GAMES[id].data) : Promise.resolve(null));
export const rulesView = (id) => h('ol', { class: 'rules' }, GAMES[id].rules.map((r) => h('li', {}, r)));

/** Runs a game against its own clock. run = { deadline, state } belongs to the caller, so it survives a reload. */
export function runTimed({ id, data, minutes, run, onSave, onFinish }) {
  let over = false;
  const finish = () => { if (over) return; over = true; timer.stop(); game.stop(); onFinish(); };
  const timer = new Timer({ seconds: minutes * 60, deadline: run.deadline, onEnd: finish });
  const game = GAMES[id].module.create({ data, state: run.state, timed: true, onSave, onDone: finish });
  const el = h('div', { class: 'stack' }, h('div', { class: 'game-bar' }, timerView(timer, { label: 'Game time left', warnAt: [60, 10] }), h('button', { type: 'button', class: 'btn', onclick: finish }, 'End this game')), game.el);
  setTimeout(() => { if (!over) timer.start(); });
  return { el, stop() { over = true; timer.stop(); game.stop(); } };
}

export function recordGame(stage, id, state, data) {
  const { score, advice } = GAMES[id].module.describe(state, data);
  const section = stage.sections.find((s) => s.id === id);
  recordDebug({ id: `game-${id}`, meta: { stage: stage.id, section: id, sectionTitle: section.title, route: `#/${stage.id}/${id}` }, title: `${section.title}, timed`, score: score / 100, solved: score >= 70, labels: [], failure: { got: `Scored ${score} out of 100`, expected: '70 or more', why: advice } });
}

export function resultView(id, state, data) {
  const { rows, advice } = GAMES[id].module.describe(state, data);
  return h('div', { class: 'stack' }, h('table', { class: 'summary-table' }, h('tbody', {}, rows.map(([a, b]) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', {}, b))))), h('p', {}, h('strong', {}, 'Next step: '), advice), id === 'profile' && profile.profileReport(state, data));
}

/** Practice page for one game: rules, a relaxed mode and a timed mode. */
export async function renderGame(root, { stage, section: id }) {
  const section = stage.sections.find((s) => s.id === id);
  const data = await loadGameData(id);
  const { module } = GAMES[id];
  const slot = h('div', { class: 'stack' });
  let live = null;
  const swap = (...nodes) => { live?.stop(); live = null; mount(slot, nodes); };
  function intro() {
    swap(h('div', { class: 'card stack narrow' }, h('p', {}, section.blurb), rulesView(id), h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn btn-primary', onclick: relaxed }, id === 'profile' ? 'Answer without a clock' : 'Practise without a clock'), h('button', { type: 'button', class: 'btn', onclick: timed }, `Timed game, ${section.minutes} min`)),
    h('p', { class: 'muted small' }, id === 'profile' ? 'Both modes are saved to your progress.' : 'Only the timed game counts towards your progress. Leaving the page ends it without a score.')));
  }
  function result(state) {
    recordGame(stage, id, state, data);
    const { score } = module.describe(state, data);
    swap(h('div', { class: `card stack ${id === 'profile' ? '' : 'narrow'}` }, h('h3', {}, `Score: ${score} of 100`), resultView(id, state, data), h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: intro }, 'Back to the start'))));
  }
  function relaxed() {
    const state = module.newState();
    swap();
    live = module.create({ data, state, timed: false, onSave: () => {}, onDone: () => result(state) });
    mount(slot, h('div', { class: 'card stack' }, live.el, h('div', {}, h('button', { type: 'button', class: 'btn btn-quiet', onclick: intro }, 'Stop practising'))));
  }
  function timed() {
    const run = { deadline: Date.now() + section.minutes * 60000, state: module.newState() };
    swap();
    live = runTimed({ id, data, minutes: section.minutes, run, onSave: () => {}, onFinish: () => result(run.state) });
    mount(slot, h('div', { class: 'card stack' }, live.el));
  }
  append(root, [h('h2', {}, section.title), slot]);
  intro();
  return () => live?.stop();
}

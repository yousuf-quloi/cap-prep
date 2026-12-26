import { h, mount, segmented } from '../../core/dom.js';
import { svg } from '../../components/svg.js';
import { LEVELS, DOT_MS, ASK_MS, makeRound, recall, stepLevel, scoreGrid } from './grid-engine.js';

export const newState = () => ({ level: 0, ordered: true, rounds: [] });
export function describe(state) {
  const r = scoreGrid(state);
  return { score: r.score, rows: [['Rounds', String(state.rounds.length)], ['Dots recalled', `${Math.round(r.recall * 100)}%`], ['Quick questions right', `${Math.round(r.checks * 100)}%`], ['Time per question', r.seconds === null ? 'none' : `${r.seconds.toFixed(1)} s`], ['Highest level', `${r.level} of ${LEVELS.length}`]],
    advice: r.recall < r.checks ? 'Name each position to yourself, such as “top left”, and repeat the list after every question.' : 'Answer the quick questions on your first look. They are worth less than the dots, but a missed one scores nothing.' };
}

const shape = (cells, n) => svg('svg', { viewBox: `0 0 ${n * 20} ${n * 20}`, class: 'poly', 'aria-hidden': 'true' }, n === 5 && svg('rect', { width: 100, height: 100, class: 'poly-back' }), cells.map(([r, c]) => svg('rect', { x: c * 20 + 1, y: r * 20 + 1, width: 18, height: 18 })));

export function create({ state, timed, onSave }) {
  const el = h('div', { class: 'game memory' });
  const stage = h('div', { class: 'memory-stage' });
  const status = h('p', { class: 'game-message', role: 'status' });
  const bar = h('div', { class: 'game-stats' });
  let timer = null;
  let onKey = null;
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  const clearKeys = () => { if (onKey) document.removeEventListener('keydown', onKey); onKey = null; };

  const board = (size, { lit, picks, solution, onPick } = {}) => h('div', { class: 'dot-grid', style: `--n:${size}` }, Array.from({ length: size * size }, (_, i) => {
    const order = picks?.indexOf(i) ?? -1;
    const right = solution?.indexOf(i) ?? -1;
    const cls = `cell ${lit === i ? 'is-lit' : ''} ${order >= 0 ? 'is-picked' : ''} ${right >= 0 ? 'is-solution' : ''}`;
    const text = solution ? (right >= 0 ? String(right + 1) : '') : order >= 0 ? String(order + 1) : '';
    return onPick ? h('button', { type: 'button', class: cls, 'aria-label': `Row ${Math.floor(i / size) + 1}, column ${(i % size) + 1}${order >= 0 ? `, choice ${order + 1}` : ''}`, onclick: () => onPick(i) }, text) : h('span', { class: cls }, text);
  }));

  function stats() { const r = scoreGrid(state); mount(bar, h('span', {}, 'Level ', h('strong', {}, String(state.level + 1))), h('span', {}, 'Rounds ', h('strong', {}, String(state.rounds.length))), h('span', {}, 'Dots recalled ', h('strong', {}, state.rounds.length ? `${Math.round(r.recall * 100)}%` : '–'))); }

  function begin() {
    stats();
    const round = makeRound(state.level, Math.random);
    const answers = [];
    status.textContent = `Remember ${round.cells.length} dots${state.ordered ? ', in order' : ''}.`;
    mount(stage, board(round.size));
    later(() => dot(round, answers, 0), 1200);
  }
  function dot(round, answers, i) {
    status.textContent = `Dot ${i + 1} of ${round.cells.length}`;
    mount(stage, board(round.size, { lit: round.cells[i] }));
    later(() => ask(round, answers, i), DOT_MS);
  }
  function ask(round, answers, i) {
    const q = round.checks[i];
    const started = performance.now();
    status.textContent = q.prompt;
    const reply = (value) => {
      clearKeys();
      answers.push({ right: value === q.answer, ms: Math.min(ASK_MS, performance.now() - started) });
      if (i + 1 < round.cells.length) dot(round, answers, i + 1); else pick(round, answers);
    };
    mount(stage, h('div', { class: 'quick' }, h('div', { class: 'quick-shapes', role: 'img', 'aria-label': 'Shapes to compare' }, shape(q.a, q.kind === 'symmetry' ? 5 : 3), q.b && shape(q.b, 3)),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn btn-primary', 'data-answer': String(q.answer === true), onclick: () => reply(true) }, 'Yes (Y)'), h('button', { type: 'button', class: 'btn btn-primary', 'data-answer': String(q.answer === false), onclick: () => reply(false) }, 'No (N)')),
      h('div', { class: 'quick-bar', 'aria-hidden': 'true' }, h('span', { style: `animation-duration:${ASK_MS}ms` }))));
    onKey = (e) => { if (e.key.toLowerCase() === 'y') reply(true); else if (e.key.toLowerCase() === 'n') reply(false); };
    document.addEventListener('keydown', onKey);
    later(() => reply(null), ASK_MS);
  }
  function pick(round, answers) {
    clearTimeout(timer);
    const picks = [];
    status.textContent = `Select the ${round.cells.length} dots${state.ordered ? ' in the order you saw them' : ', in any order'}.`;
    const draw = (focus) => {
      mount(stage, board(round.size, { picks, onPick: (i) => { const at = picks.indexOf(i); if (at >= 0) picks.splice(at, 1); else if (picks.length < round.cells.length) picks.push(i); draw(i); } }),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn btn-primary', disabled: picks.length < round.cells.length, onclick: () => check(round, answers, picks) }, 'Confirm'), h('span', { class: 'muted small' }, 'Select a dot again to remove it.')));
      if (focus !== undefined) stage.querySelectorAll('.cell')[focus].focus();
    };
    draw();
  }
  function check(round, answers, picks) {
    const right = recall(round.cells, picks, state.ordered);
    const checksRight = answers.filter((a) => a.right).length;
    state.rounds.push({ level: state.level, dots: round.cells.length, right, checksRight, ms: answers.reduce((n, a) => n + a.ms, 0) });
    state.level = stepLevel(state.level, right, round.cells.length);
    onSave();
    stats();
    status.textContent = `${right} of ${round.cells.length} dots, ${checksRight} of ${round.cells.length} questions.`;
    if (timed) { mount(stage, board(round.size, { solution: round.cells })); later(begin, 1500); return; }
    mount(stage, board(round.size, { solution: round.cells }), h('button', { type: 'button', class: 'btn btn-primary', onclick: begin }, 'Next round'));
  }

  mount(el, bar, !timed && h('div', {}, segmented('Recall rule', [[true, 'Exact order'], [false, 'Any order']], state.ordered, (v) => { state.ordered = v; begin(); })), status, stage);
  begin();
  return { el, stop() { clearTimeout(timer); clearKeys(); } };
}

import { h, mount } from '../../core/dom.js';
import { getState, update } from '../../core/store.js';
import { parseLevel, reach, slide, isSolved, solve, directionsOf, levelPoints, nextLevel, scoreMotion } from './motion-engine.js';

const BEST = 'stage5.motion.best';
const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const axisOf = (direction) => (direction === 'left' || direction === 'right' ? 'x' : 'y');

export const newState = () => ({ index: 0, solved: [], skipped: 0 });
export function describe(state) {
  const extra = state.solved.reduce((n, s) => n + s.moves - s.par, 0);
  return { score: scoreMotion(state), rows: [['Levels solved', String(state.solved.length)], ['Hardest level', state.solved.length ? String(Math.max(...state.solved.map((s) => s.index)) + 1) : 'none'], ['Moves over par', String(extra)], ['Levels skipped', String(state.skipped)]],
    advice: extra > state.solved.length * 2 ? 'Plan the last two moves first, then work back to the start. Fewer moves earn more than faster ones.' : 'Reach higher levels sooner: solve near par and the game jumps two levels.' };
}

/** timed: levels adapt to the player. Otherwise the player picks a level and can ask for a hint. */
export function create({ data, state, timed, onSave, onDone }) {
  const { levels } = data;
  const el = h('div', { class: 'game motion' });
  let level;
  let pieces;
  let history; // [{ pieces, i, axis }], one entry per move
  let nodes;
  let message;
  let stopped = false;
  let wait = null;
  const best = () => getState().sessions[BEST] ?? {};

  function load(index) {
    state.index = index;
    onSave();
    level = parseLevel(levels[index].rows);
    pieces = level.pieces;
    history = [];
    draw();
  }

  /** Sliding the same piece again along the same line continues its last move. */
  function commit(i, direction, n) {
    if (!n || isSolved(level, pieces) || stopped) return;
    const axis = axisOf(direction);
    const last = history.at(-1);
    const moved = slide(pieces, i, direction, n);
    if (last && last.i === i && last.axis === axis) {
      if (last.pieces[i].r === moved[i].r && last.pieces[i].c === moved[i].c) history.pop();
    } else history.push({ pieces, i, axis });
    pieces = moved;
    place();
    if (isSolved(level, pieces)) win();
  }

  function win() {
    const { par } = levels[state.index];
    const moves = history.length;
    const old = best()[state.index];
    if (!old || moves < old) update((s) => { s.sessions[BEST] = { ...s.sessions[BEST], [state.index]: moves }; });
    if (timed) {
      state.solved.push({ index: state.index, moves, par, points: levelPoints(state.index + 1, par, moves) });
      onSave();
      say(moves === par ? 'Solved at par.' : `Solved in ${moves}. Par is ${par}.`);
      wait = setTimeout(() => { const next = nextLevel(state.index, levels.length, state.solved, { moves, par }); if (next === null) onDone(); else load(next); }, 1000);
    } else {
      say(moves === par ? 'Solved in the fewest possible moves.' : `Solved in ${moves} moves. The fewest possible is ${par}.`);
      if (state.index < levels.length - 1) { message.append(' ', h('button', { type: 'button', class: 'btn btn-primary', onclick: () => load(state.index + 1) }, 'Next level')); }
    }
  }
  const say = (text) => mount(message, text);

  /** Update positions in place, so that focus stays on the piece and the slide is animated. */
  function place() {
    pieces.forEach((p, i) => { nodes[i].style.setProperty('--r', p.r); nodes[i].style.setProperty('--c', p.c); });
    el.querySelector('.move-count').textContent = String(history.length);
    el.querySelector('[data-undo]').disabled = !history.length || isSolved(level, pieces);
  }

  function pieceNode(p, i) {
    const ball = p.id === 'ball';
    const node = h('button', { type: 'button', class: `piece ${ball ? 'is-ball' : p.w > p.h ? 'is-flat' : 'is-tall'}`, style: `--w:${p.w};--h:${p.h}`,
      'aria-label': ball ? 'Ball. Arrow keys move it.' : `Block ${p.id}, slides ${p.w > p.h ? 'left and right' : 'up and down'}` });
    let drag = null;
    node.addEventListener('pointerdown', (e) => {
      if (isSolved(level, pieces) || stopped) return;
      node.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, cell: node.parentElement.clientWidth / level.size, axis: ball ? null : p.w > p.h ? 'x' : 'y', offset: 0 };
    });
    node.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
      if (!drag.axis) { if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return; drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; }
      const [back, ahead] = drag.axis === 'x' ? ['left', 'right'] : ['up', 'down'];
      drag.min ??= -reach(level, pieces, i, back) * drag.cell;
      drag.max ??= reach(level, pieces, i, ahead) * drag.cell;
      drag.offset = Math.min(drag.max, Math.max(drag.min, drag.axis === 'x' ? dx : dy));
      node.classList.add('is-dragging');
      node.style.translate = drag.axis === 'x' ? `${drag.offset}px 0` : `0 ${drag.offset}px`;
    });
    const drop = (e) => {
      if (!drag) return;
      const { axis, offset, cell } = drag;
      drag = null;
      node.style.translate = '';
      node.classList.remove('is-dragging');
      const n = Math.round(Math.abs(offset) / cell);
      if (e.type === 'pointerup' && n) commit(i, axis === 'x' ? (offset < 0 ? 'left' : 'right') : offset < 0 ? 'up' : 'down', n);
    };
    node.addEventListener('pointerup', drop);
    node.addEventListener('pointercancel', drop);
    node.addEventListener('keydown', (e) => {
      const direction = KEYS[e.key];
      if (!direction || !directionsOf(p).includes(direction)) return;
      e.preventDefault();
      commit(i, direction, Math.min(1, reach(level, pieces, i, direction)));
    });
    return node;
  }

  function hint() {
    const path = solve(level, pieces);
    if (!path) { say('No solution from here. Undo or reset.'); return; }
    const { i, direction, n } = path[0];
    say(`${path.length} ${path.length === 1 ? 'move' : 'moves'} to go. Next: slide the ${pieces[i].id === 'ball' ? 'ball' : 'marked block'} ${direction} by ${n}.`);
    nodes.forEach((x, k) => x.classList.toggle('is-hint', k === i));
    nodes[i].focus();
  }

  function draw() {
    const { par } = levels[state.index];
    nodes = pieces.map(pieceNode);
    message = h('p', { class: 'game-message', role: 'status' }, 'Drag a piece, or select it and use the arrow keys.');
    const record = best()[state.index];
    mount(el,
      !timed && h('nav', { class: 'palette', 'aria-label': 'Levels' }, levels.map((l, i) => h('button', { type: 'button', class: `dot ${best()[i] ? 'is-correct' : ''}`, 'aria-current': i === state.index ? 'true' : null, 'aria-label': `Level ${i + 1}${best()[i] ? ', solved' : ''}`, onclick: () => load(i) }, String(i + 1)))),
      h('div', { class: 'game-stats' }, h('span', {}, 'Level ', h('strong', {}, String(state.index + 1))), h('span', {}, 'Moves ', h('strong', { class: 'move-count' }, '0')), h('span', {}, 'Par ', h('strong', {}, String(par))), !timed && record && h('span', {}, 'Your best ', h('strong', {}, String(record))), timed && h('span', {}, 'Points ', h('strong', {}, String(scoreMotion(state))))),
      h('div', { class: 'motion-board', style: `--n:${level.size}` },
        [...level.walls].map((w) => h('span', { class: 'wall', style: `--r:${Math.floor(w / level.size)};--c:${w % level.size}` })),
        h('span', { class: 'hole', style: `--r:${level.hole.r};--c:${level.hole.c}`, role: 'img', 'aria-label': `Hole at row ${level.hole.r + 1}, column ${level.hole.c + 1}` }), nodes),
      message,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', 'data-undo': '', onclick: () => { pieces = history.pop().pieces; place(); } }, 'Undo'), h('button', { type: 'button', class: 'btn', onclick: () => load(state.index) }, 'Reset level'),
        timed ? h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => { if (isSolved(level, pieces)) return; state.skipped += 1; load(nextLevel(state.index, levels.length, state.solved, 'skipped') ?? state.index); } }, 'Skip to another level') : h('button', { type: 'button', class: 'btn btn-quiet', onclick: hint }, 'Show the next move')));
    place();
  }
  load(state.index);
  return { el, stop() { stopped = true; clearTimeout(wait); } };
}

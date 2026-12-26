import { icon } from '../../components/icon.js';
import { h, mount, segmented } from '../../core/dom.js';
import { svg } from '../../components/svg.js';
import { SYMBOLS, TYPES, MAX_LEVEL, makeItem, scoreLogic } from './logic-engine.js';

export const newState = () => ({ levels: { sudo: 0, switch: 0, matrix: 0 }, answers: [] });
export function describe(state) {
  const r = scoreLogic(state);
  const weak = [...r.byType].sort((a, b) => a.right / a.total - b.right / b.total)[0];
  const tips = { sudo: 'For Geo-Sudo, list the symbols missing from the row of the “?”, then cross out those in its column.', switch: 'For switches, take the first output symbol, find it in the input, and write down its place. Repeat for all four.', matrix: 'For matrices, follow one feature at a time: direction, then shading, then number.' };
  return { score: r.score, rows: [['Questions answered', String(state.answers.length)], ['Correct', `${Math.round(r.accuracy * 100)}%`], ['Time per question', r.seconds === null ? 'none' : `${Math.round(r.seconds)} s`], ...r.byType.map((t) => [t.label, `${t.right} of ${t.total}`]), ['Hardest level solved', `${r.level} of ${MAX_LEVEL + 1}`]],
    advice: weak ? tips[weak.id] : 'Answer at least six questions for a full score.' };
}

// ---- drawing
const PATHS = {
  circle: () => svg('circle', { cx: 50, cy: 50, r: 34 }), triangle: () => svg('path', { d: 'M50 14 88 82H12Z' }), square: () => svg('rect', { x: 18, y: 18, width: 64, height: 64 }),
  star: () => svg('path', { d: 'M50 10 61 38 91 40 68 59 76 88 50 71 24 88 32 59 9 40 39 38Z' }), cross: () => svg('path', { d: 'M38 14H62V38H86V62H62V86H38V62H14V38H38Z' }),
  arrow: () => svg('path', { d: 'M50 10 82 46H62V90H38V46H18Z' }), flag: () => svg('path', { d: 'M28 10H38V16L82 34 38 54V90H28Z' }), tee: () => svg('path', { d: 'M16 16H84V40H40V88H16Z' }),
};
export const symbol = (id) => svg('svg', { viewBox: '0 0 100 100', class: `symbol is-${SYMBOLS[id]}`, role: 'img', 'aria-label': SYMBOLS[id] }, PATHS[SYMBOLS[id]]());
const FILLS = ['outline', 'grey', 'solid'];
function figure(x) {
  const label = `${x.count} ${FILLS[x.fill]} ${x.shape}${x.count > 1 ? 's' : ''}, turned ${x.turn * 90}°`;
  const spots = { 1: [[50, 50, 0.8]], 2: [[28, 50, 0.46], [72, 50, 0.46]], 3: [[50, 26, 0.44], [26, 73, 0.44], [74, 73, 0.44]] }[x.count];
  return svg('svg', { viewBox: '0 0 100 100', class: `figure fill-${x.fill}`, role: 'img', 'aria-label': label }, spots.map(([cx, cy, k]) => svg('g', { transform: `translate(${cx} ${cy}) scale(${k}) rotate(${x.turn * 90}) translate(-50 -50)` }, PATHS[x.shape]())));
}
const row = (list, label) => h('div', { class: 'symbol-row', role: 'group', 'aria-label': label }, list.map((s, i) => h('span', { class: 'symbol-cell' }, symbol(s), h('small', { 'aria-hidden': 'true' }, String(i + 1)))));

const VIEWS = {
  sudo: { prompt: 'Which symbol belongs in the marked cell? Every row and column holds each symbol once.', body: (q) => h('div', { class: 'sudo', style: `--n:${q.n}` }, q.grid.map((v, i) => h('span', { class: i === q.at ? 'is-target' : '' }, i === q.at ? '?' : v === null ? h('span', { class: 'sr-only' }, 'empty') : symbol(v)))), option: (q, o) => symbol(o) },
  switch: { prompt: 'Which code is missing? The code 2 4 1 3 puts input 2 in place 1, input 4 in place 2, input 1 in place 3 and input 3 in place 4.',
    body: (q) => h('div', { class: 'switches' }, row(q.input, 'Input'), q.codes.map((c) => h('div', { class: `switch-box ${c ? '' : 'is-missing'}` }, c ? c.join(' ') : '?')), row(q.output, 'Output')), option: (q, o) => h('span', { class: 'code-option' }, o.join(' ')) },
  matrix: { prompt: 'Which picture completes the pattern?', body: (q) => h('div', { class: 'matrix', style: `--n:${q.size}` }, q.cells.map((c) => h('span', {}, figure(c))), h('span', { class: 'is-target' }, '?')), option: (q, o) => figure(o) },
};

export function create({ state, timed, onSave }) {
  const el = h('div', { class: 'game logic' });
  const body = h('div', { class: 'stack' });
  let only = null; // practice can stay with one type
  let started = 0;
  let item;
  let type;

  function next() {
    type = only ?? TYPES[state.answers.length % TYPES.length][0];
    item = makeItem(type, state.levels[type], Math.random);
    started = performance.now();
    draw(null);
  }
  function answer(i) {
    const right = i === item.answer;
    const level = state.levels[type];
    state.answers.push({ type, level, right, ms: Math.min(180000, performance.now() - started) });
    state.levels[type] = Math.min(MAX_LEVEL, Math.max(0, level + (right ? 1 : -1)));
    onSave();
    if (timed) next(); else draw(i);
  }
  function draw(chosen) {
    const view = VIEWS[type];
    const correct = type === 'sudo' ? item.options.indexOf(item.answer) : item.answer;
    const shown = chosen !== null;
    mount(body, h('div', { class: 'game-stats' }, h('span', {}, TYPES.find(([id]) => id === type)[1]), h('span', {}, 'Level ', h('strong', {}, String((shown ? state.answers.at(-1).level : state.levels[type]) + 1))), h('span', {}, 'Answered ', h('strong', {}, String(state.answers.length)))),
      h('p', { class: 'prompt', tabindex: '-1' }, view.prompt), view.body(item),
      h('div', { class: `answers is-${type}`, role: 'group', 'aria-label': 'Answers' }, item.options.map((o, i) => h('button', { type: 'button', class: `answer ${shown && i === correct ? 'is-correct' : ''} ${shown && i === chosen && i !== correct ? 'is-wrong' : ''}`, disabled: shown, 'data-right': i === correct ? 'yes' : 'no', onclick: () => answer(type === 'sudo' ? item.options[i] : i) }, view.option(item, o)))),
      shown && h('div', { class: `feedback ${chosen === item.answer ? 'is-good' : 'is-bad'}`, role: 'status' }, h('p', { class: 'feedback-title' }, icon(chosen === item.answer ? 'right' : 'wrong'), chosen === item.answer ? 'Correct' : 'Not quite'), h('p', {}, item.why)),
      shown && h('div', {}, h('button', { type: 'button', class: 'btn btn-primary', onclick: next }, 'Next question')));
    if (state.answers.length) body.querySelector(shown ? '.btn-primary' : '.prompt').focus({ preventScroll: true });
  }
  mount(el, !timed && h('div', {}, segmented('Question type', [[null, 'Mixed'], ...TYPES.map(([id, label]) => [id, label])], null, (v) => { only = v; next(); })), body);
  next();
  return { el, stop() {} };
}

/** Working-memory game: pure round building and scoring. rnd() returns 0..1. */
const pickInt = (rnd, n) => Math.floor(rnd() * n);
export const LEVELS = [
  { dots: 3, size: 4 }, { dots: 4, size: 4 }, { dots: 4, size: 5 }, { dots: 5, size: 5 }, { dots: 6, size: 5 },
];
export const DOT_MS = 1500;
export const ASK_MS = 4000;

const turn = (cells) => cells.map(([r, c]) => [c, 2 - r]);
const flip = (cells) => cells.map(([r, c]) => [r, 2 - c]);
/** Shift to the top-left corner and sort, so that equal shapes give equal text. */
const normal = (cells) => {
  const top = Math.min(...cells.map(([r]) => r));
  const left = Math.min(...cells.map(([, c]) => c));
  return cells.map(([r, c]) => [r - top, c - left]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).join('|');
};
const turns = (cells) => { const all = [cells]; for (let i = 0; i < 3; i++) all.push(turn(all.at(-1))); return all; };
export const isRotation = (a, b) => turns(a).some((t) => normal(t) === normal(b));

/** Shapes that differ from their own mirror image in every rotation, so “only rotated?” has one answer. */
const CHIRAL = [
  [[0, 0], [1, 0], [2, 0], [2, 1]], [[0, 1], [0, 2], [1, 0], [1, 1]], [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2]],
  [[0, 0], [0, 1], [1, 1], [2, 1], [1, 2]], [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [0, 1]], [[0, 0], [1, 0], [2, 0], [1, 1], [2, 1]],
].filter((s) => !isRotation(s, flip(s)));
export const shapes = CHIRAL;

/** Two kinds of quick question. Each: { kind, prompt, a, b?, answer }. */
export function makeDistractor(rnd) {
  const answer = rnd() < 0.5;
  if (rnd() < 0.5) {
    const a = CHIRAL[pickInt(rnd, CHIRAL.length)];
    const source = answer ? a : flip(a);
    return { kind: 'rotation', prompt: 'Is the right shape the left one, only rotated?', a, b: turns(source)[1 + pickInt(rnd, 3)], answer };
  }
  // A 5 × 5 pattern that mirrors across the middle column, or misses by one cell.
  const cells = new Set();
  while (cells.size < 5 || ![...cells].some((k) => !k.endsWith(',2'))) { const r = pickInt(rnd, 5); const c = pickInt(rnd, 3); cells.add(`${r},${c}`); }
  const full = new Set([...cells].flatMap((k) => { const [r, c] = k.split(',').map(Number); return [`${r},${c}`, `${r},${4 - c}`]; }));
  if (!answer) { const side = [...full].filter((k) => !k.endsWith(',2')); full.delete(side[pickInt(rnd, side.length)]); }
  return { kind: 'symmetry', prompt: 'Do the left and right halves mirror each other?', a: [...full].map((k) => k.split(',').map(Number)), answer };
}

export function makeRound(level, rnd) {
  const { dots, size } = LEVELS[level];
  const cells = [];
  while (cells.length < dots) { const cell = pickInt(rnd, size * size); if (!cells.includes(cell)) cells.push(cell); }
  return { size, cells, checks: cells.map(() => makeDistractor(rnd)) };
}

/** ordered: a cell counts only in its own place in the sequence. */
export const recall = (cells, clicked, ordered) => cells.filter((cell, i) => (ordered ? clicked[i] === cell : clicked.includes(cell))).length;
export const stepLevel = (level, right, total) => Math.min(LEVELS.length - 1, Math.max(0, level + (right === total ? 1 : right < total / 2 ? -1 : 0)));

/** 60 recall, 20 quick-question accuracy, 10 speed, 10 for the highest level. Three rounds are needed for full marks. */
export function scoreGrid({ rounds }) {
  if (!rounds.length) return { score: 0, recall: 0, checks: 0, seconds: null, level: 0 };
  const sum = (key) => rounds.reduce((n, r) => n + r[key], 0);
  const memory = sum('right') / sum('dots');
  const checks = sum('checksRight') / sum('dots');
  const seconds = sum('ms') / sum('dots') / 1000;
  const speed = Math.min(1, Math.max(0, (4 - seconds) / 2.5)) * checks;
  const level = Math.max(...rounds.map((r) => r.level)) + 1;
  const raw = 60 * memory + 20 * checks + 10 * speed + 10 * (level / LEVELS.length) * memory;
  return { score: Math.round(raw * Math.min(1, rounds.length / 3)), recall: memory, checks, seconds, level };
}

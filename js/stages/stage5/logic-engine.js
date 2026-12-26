/** Reasoning items: pure generators with a proof that each has exactly one answer. rnd() returns 0..1. */
export const SYMBOLS = ['circle', 'triangle', 'square', 'star', 'cross'];
const int = (rnd, n) => Math.floor(rnd() * n);
export function shuffled(list, rnd) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = int(rnd, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---- Geo-Sudo: a Latin square with one marked cell
/** Can the grid (null = empty) be completed with value v at cell `at`? */
export function canComplete(grid, n, at, v) {
  const g = [...grid];
  const fits = (i, x) => { const r = Math.floor(i / n); const c = i % n; for (let k = 0; k < n; k++) if ((g[r * n + k] === x && r * n + k !== i) || (g[k * n + c] === x && k * n + c !== i)) return false; return true; };
  if (!fits(at, v)) return false;
  g[at] = v;
  const fill = () => {
    // The emptiest choice first keeps the search small.
    let best = -1; let options = null;
    for (let i = 0; i < n * n; i++) if (g[i] === null) { const o = []; for (let x = 0; x < n; x++) if (fits(i, x)) o.push(x); if (!options || o.length < options.length) { best = i; options = o; } }
    if (best < 0) return true;
    for (const x of options) { g[best] = x; if (fill()) return true; }
    g[best] = null;
    return false;
  };
  return fill();
}
export const possible = (grid, n, at) => Array.from({ length: n }, (_, v) => v).filter((v) => canComplete(grid, n, at, v));

const SUDO = [{ n: 4, clear: 6 }, { n: 4, clear: 9 }, { n: 5, clear: 11 }, { n: 5, clear: 14 }, { n: 5, clear: 17 }];
export function makeSudo(level, rnd) {
  const { n, clear } = SUDO[level];
  const [rows, cols, names] = [0, 1, 2].map(() => shuffled(Array.from({ length: n }, (_, i) => i), rnd));
  const full = Array.from({ length: n * n }, (_, i) => names[(rows[Math.floor(i / n)] + cols[i % n]) % n]);
  const at = int(rnd, n * n);
  const grid = [...full];
  grid[at] = null;
  let cleared = 1;
  for (const i of shuffled(full.map((_, k) => k), rnd)) {
    if (cleared >= clear) break;
    if (i === at) continue;
    grid[i] = null;
    if (possible(grid, n, at).length === 1) cleared++; else grid[i] = full[i];
  }
  const r = Math.floor(at / n);
  const c = at % n;
  const seen = new Set();
  for (let k = 0; k < n; k++) for (const x of [grid[r * n + k], grid[k * n + c]]) if (x !== null) seen.add(x);
  const direct = seen.size === n - 1;
  const set = SYMBOLS.slice(0, n);
  return { type: 'sudo', n, grid, at, options: set.map((_, i) => i), answer: full[at], full,
    why: direct ? `Row ${r + 1} and column ${c + 1} already hold every other symbol, so only the ${set[full[at]]} is left.`
      : `Row ${r + 1} and column ${c + 1} leave ${n - seen.size} candidates. Fill in the cells that are forced elsewhere, and only the ${set[full[at]]} still fits here.` };
}

// ---- Switches: code [2,4,1,3] sends the 2nd input to place 1, the 4th to place 2, and so on
export const applyCode = (list, code) => code.map((n) => list[n - 1]);
const inverse = (code) => code.map((_, i) => code.indexOf(i + 1) + 1);
const ONE = [1, 2, 3, 4];
export function makeSwitch(level, rnd) {
  const count = level < 2 ? 1 : level < 4 ? 2 : 3;
  const input = shuffled([0, 1, 2, 3, 4], rnd).slice(0, 4);
  const code = () => { let x; do x = shuffled(ONE, rnd); while (x.join() === ONE.join()); return x; };
  const codes = Array.from({ length: count }, code);
  const missing = int(rnd, count);
  const answer = codes[missing];
  // Wrong options: the reverse reading, a swap, a shift and another order.
  const pool = [inverse(answer), [answer[1], answer[0], answer[2], answer[3]], [answer[0], answer[1], answer[3], answer[2]], [...answer.slice(1), answer[0]], code(), code(), code(), [answer[2], answer[1], answer[0], answer[3]]];
  const options = [answer];
  for (const x of pool) if (options.length < 4 && !options.some((o) => o.join() === x.join())) options.push(x);
  const mixed = shuffled(options, rnd);
  const output = codes.reduce(applyCode, input);
  const before = codes.slice(0, missing).reduce(applyCode, input);
  const after = codes.slice(missing + 1).reduceRight((list, c) => applyCode(list, inverse(c)), output);
  const name = (list) => list.map((i) => SYMBOLS[i]).join(', ');
  return { type: 'switch', input, output, codes: codes.map((c, i) => (i === missing ? null : c)), missing, options: mixed, answer: mixed.indexOf(answer),
    why: `${missing > 0 ? `After the known ${missing === 1 ? 'switch' : 'switches'} the order is ${name(before)}. ` : ''}${missing < count - 1 ? `Working back from the output, the order after the missing switch is ${name(after)}. ` : ''}Place 1 receives input ${answer[0]}, place 2 input ${answer[1]}, place 3 input ${answer[2]} and place 4 input ${answer[3]}, so the code is ${answer.join(' ')}.` };
}

// ---- Matrix: cell = { shape, turn (quarter turns), fill 0..2, count 1..3 }
const SHAPES = ['arrow', 'flag', 'tee']; // these look different in all four rotations
const same = (a, b) => ['shape', 'turn', 'fill', 'count'].every((k) => a[k] === b[k]);
const RULES = [
  { key: 'turn', make: (rnd) => { const by = rnd() < 0.5 ? 1 : 3; return { at: (base, r, c) => (base + by * c) % 4, base: int(rnd, 4), text: `From left to right, each shape turns 90° ${by === 1 ? 'clockwise' : 'anticlockwise'}.` }; } },
  { key: 'fill', make: (rnd, size) => (size === 2 ? { at: (base, r, c) => (c ? 2 : 0), base: 0, text: 'From left to right, an outline becomes solid.' } : { at: (base, r, c) => (base + c) % 3, base: int(rnd, 3), text: 'Each row uses outline, grey and solid in the same repeating order.' }) },
  { key: 'count', make: (rnd, size) => { const up = rnd() < 0.5; return { at: (base, r, c) => (up ? c + 1 : size - c), base: 0, text: `From left to right, the number of shapes ${up ? 'goes up' : 'goes down'} by one.` }; } },
  { key: 'countDown', make: (rnd, size) => { const up = rnd() < 0.5; return { at: (base, r) => (up ? r + 1 : size - r), base: 0, text: `From top to bottom, the number of shapes ${up ? 'goes up' : 'goes down'} by one.` }; } },
  { key: 'turnDown', make: (rnd) => ({ at: (base, r) => (base + r) % 4, base: int(rnd, 4), text: 'From top to bottom, each shape turns 90° clockwise.' }) },
];
const MATRIX = [{ size: 2, rules: 1 }, { size: 2, rules: 2 }, { size: 3, rules: 2 }, { size: 3, rules: 2, vary: true }, { size: 3, rules: 3, vary: true }];
export function makeMatrix(level, rnd) {
  const { size, rules, vary } = MATRIX[level];
  const chosen = [];
  for (const rule of shuffled(RULES, rnd)) {
    const target = rule.key.replace('Down', '');
    if (chosen.length < rules && !chosen.some((x) => x.target === target)) chosen.push({ target, ...rule.make(rnd, size) });
  }
  const rowShapes = vary ? shuffled(SHAPES, rnd) : Array(3).fill(SHAPES[int(rnd, 3)]);
  const fixed = { turn: int(rnd, 4), fill: [0, 2][int(rnd, 2)], count: 1 };
  const cell = (r, c) => { const x = { shape: rowShapes[r], ...fixed }; for (const rule of chosen) x[rule.target] = rule.at(rule.base, r, c); return x; };
  const cells = Array.from({ length: size * size }, (_, i) => cell(Math.floor(i / size), i % size));
  const answer = cells.pop();
  // Wrong options break one rule each, starting with the rules in use.
  const change = { turn: (x) => ({ ...x, turn: (x.turn + 1 + int(rnd, 3)) % 4 }), fill: (x) => ({ ...x, fill: (x.fill + 1 + int(rnd, 2)) % 3 }), count: (x) => ({ ...x, count: (x.count % 3) + 1 }), shape: (x) => ({ ...x, shape: SHAPES[(SHAPES.indexOf(x.shape) + 1 + int(rnd, 2)) % 3] }) };
  const order = [...chosen.map((x) => x.target), 'turn', 'fill', 'count', 'shape'];
  const options = [answer];
  for (let i = 0; options.length < 4; i++) { const x = change[order[i % order.length]](answer); if (!options.some((o) => same(o, x))) options.push(x); }
  const mixed = shuffled(options, rnd);
  return { type: 'matrix', size, cells, options: mixed, answer: mixed.indexOf(answer), why: [...chosen.map((x) => x.text), vary && 'Each row has its own shape.'].filter(Boolean).join(' ') };
}

export const TYPES = [['sudo', 'Geo-Sudo', makeSudo], ['switch', 'Switch Challenge', makeSwitch], ['matrix', 'Pattern matrix', makeMatrix]];
export const makeItem = (type, level, rnd) => TYPES.find(([id]) => id === type)[2](level, rnd);
export const MAX_LEVEL = 4;

/** 70 accuracy weighted by level, 15 speed, 15 for the level reached. Six answers are needed for full marks. */
export function scoreLogic({ answers }) {
  if (!answers.length) return { score: 0, accuracy: 0, seconds: null, level: 0, byType: [] };
  const weight = answers.reduce((n, a) => n + a.level + 1, 0);
  const right = answers.filter((a) => a.right);
  const weighted = right.reduce((n, a) => n + a.level + 1, 0) / weight;
  const seconds = answers.reduce((n, a) => n + a.ms, 0) / answers.length / 1000;
  const accuracy = right.length / answers.length;
  const speed = Math.min(1, Math.max(0, (60 - seconds) / 35)) * accuracy;
  const level = right.length ? Math.max(...right.map((a) => a.level)) + 1 : 0;
  const byType = TYPES.map(([id, label]) => { const list = answers.filter((a) => a.type === id); return { id, label, right: list.filter((a) => a.right).length, total: list.length }; }).filter((t) => t.total);
  return { score: Math.round((70 * weighted + 15 * speed + 15 * (level / (MAX_LEVEL + 1))) * Math.min(1, answers.length / 6)), accuracy, seconds, level, byType };
}

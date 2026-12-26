/**
 * Sliding-block puzzle. A level is a list of rows:
 *   . free   # fixed obstacle   o ball   H hole   A-Z blocks of 2 or 3 cells, which slide along their length
 * The ball slides in all four directions. One slide of one piece, over any distance, is one move.
 * Blocks may cross the hole. A ball that reaches the hole drops in.
 */
export function parseLevel(rows) {
  const size = rows.length;
  const walls = new Set();
  const pieces = [];
  let hole = null;
  rows.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === '#') walls.add(r * size + c);
    else if (ch === 'H') hole = { r, c };
    else if (ch === 'o') pieces.unshift({ id: 'ball', r, c, w: 1, h: 1 });
    else if (ch !== '.') {
      const piece = pieces.find((p) => p.id === ch);
      if (piece) { piece.w = c - piece.c + 1; piece.h = r - piece.r + 1; } else pieces.push({ id: ch, r, c, w: 1, h: 1 });
    }
  }));
  return { size, walls, pieces, hole };
}

const DIRS = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };
export const directionsOf = (piece) => (piece.id === 'ball' ? ['left', 'right', 'up', 'down'] : piece.w > piece.h ? ['left', 'right'] : ['up', 'down']);

function occupied(level, pieces, except) {
  const cells = new Set(level.walls);
  pieces.forEach((p, i) => { if (i !== except) for (let r = p.r; r < p.r + p.h; r++) for (let c = p.c; c < p.c + p.w; c++) cells.add(r * level.size + c); });
  return cells;
}

/** How many cells piece i can slide in a direction. The ball stops at the hole. */
export function reach(level, pieces, i, direction) {
  const [dr, dc] = DIRS[direction];
  const p = pieces[i];
  const cells = occupied(level, pieces, i);
  let n = 0;
  for (;;) {
    const r = p.r + dr * (n + 1);
    const c = p.c + dc * (n + 1);
    if (r < 0 || c < 0 || r + p.h > level.size || c + p.w > level.size) return n;
    for (let y = r; y < r + p.h; y++) for (let x = c; x < c + p.w; x++) if (cells.has(y * level.size + x)) return n;
    n++;
    if (p.id === 'ball' && r === level.hole.r && c === level.hole.c) return n;
  }
}
export const slide = (pieces, i, direction, n) => pieces.map((p, k) => (k === i ? { ...p, r: p.r + DIRS[direction][0] * n, c: p.c + DIRS[direction][1] * n } : p));
export const isSolved = (level, pieces) => pieces[0].r === level.hole.r && pieces[0].c === level.hole.c;

/** Breadth-first search. Returns the shortest list of { i, direction, n }, or null. */
export function solve(level, start = level.pieces, limit = 400000) {
  const key = (pieces) => pieces.map((p) => p.r * level.size + p.c).join();
  const seen = new Map([[key(start), null]]);
  let frontier = [start];
  while (frontier.length && seen.size < limit) {
    const next = [];
    for (const pieces of frontier) {
      const from = key(pieces);
      for (let i = 0; i < pieces.length; i++) for (const direction of directionsOf(pieces[i])) {
        const max = reach(level, pieces, i, direction);
        for (let n = 1; n <= max; n++) {
          const moved = slide(pieces, i, direction, n);
          const k = key(moved);
          if (seen.has(k)) continue;
          seen.set(k, { from, move: { i, direction, n } });
          if (isSolved(level, moved)) {
            const path = [];
            for (let at = k; seen.get(at); at = seen.get(at).from) path.unshift(seen.get(at).move);
            return path;
          }
          next.push(moved);
        }
      }
    }
    frontier = next;
  }
  return null;
}

/** A solved level earns 8 + 2 × its number, less for extra moves. 100 points is full marks. */
export const levelPoints = (number, par, moves) => Math.round((8 + 2 * number) * Math.min(1, par / moves));
export const scoreMotion = (state) => Math.min(100, state.solved.reduce((sum, s) => sum + s.points, 0));
/** Solve near par and the next level jumps two steps. Take the scenic route and it goes up by one. */
export function nextLevel(index, count, solved, result) {
  const done = new Set(solved.map((s) => s.index));
  const step = result === 'skipped' ? -1 : result.moves <= result.par * 1.5 ? 2 : 1;
  const wanted = Math.min(count - 1, Math.max(0, index + step));
  const open = Array.from({ length: count }, (_, i) => i).filter((i) => !done.has(i) && i !== index);
  if (!open.length) return done.has(index) ? null : index;
  return open.sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || b - a)[0];
}

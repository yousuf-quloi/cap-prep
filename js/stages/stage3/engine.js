import { compileError } from '../../interp/index.js';
import { call, runTests } from '../../core/code-runner.js';

/** Pure logic for the lab: diffs, scoring, trace comparison. No DOM. */
export const HINT_COST = 10;

const normalise = (line, lang) => (lang === 'python' ? line.replace(/\s+$/, '').replace(/^(\s*)(.*)$/, (_, indent, rest) => indent + rest.replace(/\s+/g, ' ')) : line.trim().replace(/\s+/g, ' '));

/**
 * Line diff. Spacing changes do not count, and neither do blank lines.
 * Rows: { kind: same | change | del | add, left, right, l, r }, where l and r are line numbers.
 */
export function diffLines(before, after, lang) {
  const read = (text) => text.split('\n').map((line, i) => ({ line, n: i + 1, key: normalise(line, lang) })).filter((x) => x.key.trim());
  const a = read(before);
  const b = read(after);
  const best = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i].key === b[j].key ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const rows = [];
  let i = 0;
  let j = 0;
  let removed = [];
  let added = [];
  const flush = () => {
    for (let k = 0; k < Math.max(removed.length, added.length); k++) {
      const x = removed[k];
      const y = added[k];
      rows.push({ kind: x && y ? 'change' : x ? 'del' : 'add', left: x?.line, right: y?.line, l: x?.n, r: y?.n });
    }
    removed = [];
    added = [];
  };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i].key === b[j].key) { flush(); rows.push({ kind: 'same', left: a[i].line, right: b[j].line, l: a[i].n, r: b[j].n }); i++; j++; } else if (j >= b.length || (i < a.length && best[i + 1][j] >= best[i][j + 1])) removed.push(a[i++]);
    else added.push(b[j++]);
  }
  flush();
  return rows;
}
export const changedLines = (rows) => rows.filter((r) => r.kind !== 'same').length;

export const starter = (challenge, lang) => challenge.code[lang].broken.join('\n');
export const reference = (challenge, lang) => challenge.code[lang].fixed.join('\n');
/**
 * 80 points for passing every test, and 20 for a small fix (5 off for each line beyond the reference).
 * If some tests still fail: up to 40 points for tests repaired since the starter code.
 */
export function evaluate(challenge, lang, code) {
  const results = runTests(challenge, lang, code);
  const lines = changedLines(diffLines(starter(challenge, lang), code, lang));
  const minimum = changedLines(diffLines(starter(challenge, lang), reference(challenge, lang), lang));
  const passed = results.filter((r) => r.pass).length;
  const solved = passed === results.length;
  const unsupported = results.find((r) => r.result.error?.kind === 'unsupported')?.result.error ?? null;
  let points;
  if (solved) points = 80 + Math.max(0, 20 - 5 * Math.max(0, lines - minimum));
  else {
    const start = runTests(challenge, lang, starter(challenge, lang)).filter((r) => r.pass).length;
    points = Math.round(40 * Math.max(0, (passed - start) / (results.length - start)));
  }
  return { results, passed, total: results.length, solved, lines, minimum, points, unsupported };
}

/** Line ranges, in the starter code, that the reference fix touches. */
export function suspectRanges(challenge, lang) {
  const rows = diffLines(starter(challenge, lang), reference(challenge, lang), lang);
  const count = challenge.code[lang].broken.length;
  const ranges = [];
  let last = 0;
  for (const row of rows) {
    if (row.kind !== 'same') {
      const line = row.l ?? last;
      const from = Math.max(1, line - 1);
      const to = Math.min(count, line + 1);
      const open = ranges.at(-1);
      if (open && from <= open[1] + 1) open[1] = Math.max(open[1], to); else ranges.push([from, to]);
    }
    last = row.l ?? last;
  }
  return ranges;
}

/** If the starter does not compile, repair only that, so that its logic can still be traced. */
export function traceableStarter(challenge, lang) {
  const code = starter(challenge, lang);
  if (!compileError(lang, code)) return code;
  const rows = diffLines(code, reference(challenge, lang), lang);
  const lines = code.split('\n');
  for (const row of rows.filter((r) => r.kind === 'change')) {
    const syntaxOnly = lang === 'python' ? `${row.left}:` : `${row.left};`;
    const attempt = [...lines];
    attempt[row.l - 1] = syntaxOnly;
    if (!compileError(lang, attempt.join('\n'))) return attempt.join('\n');
  }
  return null;
}

/**
 * Runs the given code and the reference on one test, and pairs their steps.
 * Steps: { line, actual, expected, off }. Values are taken just before the line runs.
 * first is the index of the first step that differs, or -1.
 */
export function compareTraces(challenge, lang, code, test) {
  const mine = call(challenge, lang, code, test.args, true);
  const right = call(challenge, lang, reference(challenge, lang), test.args, true);
  const pass = mine.ok && JSON.stringify(mine.value) === JSON.stringify(test.expected);
  const base = { mine, right, pass, test };
  if (!mine.trace.length) return { ...base, steps: [], first: -1, comparable: false };

  const rows = diffLines(code, reference(challenge, lang), lang);
  const toRight = new Map(rows.filter((r) => r.l && r.r).map((r) => [r.l, r.r]));
  const known = new Set(toRight.values());
  const shared = rows.filter((r) => r.kind === 'same').length;
  const comparable = shared / rows.filter((r) => r.r).length >= 0.5;
  if (!comparable) return { ...base, steps: mine.trace.map((s) => ({ line: s.line, fn: s.fn, actual: s.vars, expected: null, off: [] })), first: -1, comparable };

  const names = (trace) => new Set(trace.flatMap((s) => Object.keys(s.vars)));
  const [mineNames, rightNames] = [names(mine.trace), names(right.trace)];
  const common = [...mineNames].filter((n) => rightNames.has(n));
  const differ = (a, e) => common.filter((n) => (a.vars[n] ?? '') !== (e.vars[n] ?? ''));
  const steps = [];
  let first = -1;
  let e = 0;
  for (const a of mine.trace) {
    const next = () => right.trace[e];
    if (first < 0) {
      while (next() && !known.has(next().line)) e++; // a line that only the reference has
      if (!toRight.has(a.line)) { steps.push({ line: a.line, fn: a.fn, actual: a.vars, expected: null, off: [] }); continue; }
    }
    const expected = next();
    e++;
    if (!expected) { if (first < 0) first = steps.length; steps.push({ line: a.line, fn: a.fn, actual: a.vars, expected: null, ended: true, off: [] }); continue; }
    const off = differ(a, expected);
    const moved = toRight.get(a.line) !== expected.line || a.depth !== expected.depth;
    if (first < 0 && (moved || off.length)) first = steps.length;
    steps.push({ line: a.line, fn: a.fn, actual: a.vars, expected: expected.vars, moved, off });
  }
  // Every step matched, yet the result is wrong: the last line crashed or returned the wrong value.
  if (first < 0 && !pass) { first = steps.length - 1; steps[first].stops = true; }
  return { ...base, steps, first, comparable };
}

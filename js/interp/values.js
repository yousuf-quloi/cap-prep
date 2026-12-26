/**
 * Runtime values shared by the three languages.
 * Numbers are tagged: i int32, l int64, u uint64, p Python int (BigInt except i), d double, c char.
 * Containers: a list/array/vector, t tuple, m map, h set, o object, s string, f function. Booleans and null are plain.
 */
export class CodeError extends Error {
  /** kind: compile | runtime | limit | unsupported */
  constructor(kind, message, line) { super(message); this.kind = kind; this.line = line; }
}
export const I = (v) => ({ k: 'i', v: v | 0 });
export const L = (v) => ({ k: 'l', v: BigInt.asIntN(64, BigInt(v)) });
export const U = (v) => ({ k: 'u', v: BigInt.asUintN(64, BigInt(v)) });
export const P = (v) => ({ k: 'p', v: BigInt(v) });
export const D = (v) => ({ k: 'd', v });
export const C = (v) => ({ k: 'c', v });
const MAX_TEXT = 1000000;
export const S = (v) => {
  if (v.length > MAX_TEXT) throw new CodeError('limit', 'This string grew too long for the built-in runner.');
  return { k: 's', v };
};
export const A = (v) => ({ k: 'a', v });
export const T = (v) => ({ k: 't', v });
export const O = (cls, f) => ({ k: 'o', cls, f });
export const F = (fn, name = 'function') => ({ k: 'f', fn, name });
/** entries: Map from a text key to [key, value]. */
export const M = (sorted = false, fallback = null) => ({ k: 'm', v: new Map(), sorted, fallback });
export const H = (sorted = false) => ({ k: 'h', v: new Map(), sorted });

export const isNum = (x) => x !== null && typeof x === 'object' && 'ilupdc'.includes(x.k);
export const num = (x) => (typeof x === 'boolean' ? Number(x) : Number(x.v));
export const big = (x) => (typeof x === 'boolean' ? BigInt(x) : typeof x.v === 'bigint' ? x.v : BigInt(Math.trunc(x.v)));

export function keyOf(v) {
  if (v === null) return 'null';
  if (typeof v === 'boolean') return `n${Number(v)}`;
  if (v.k === 's') return `s${v.v}`;
  if (v.k === 't' || v.k === 'a') return `(${v.v.map(keyOf).join(',')})`;
  if (isNum(v)) return `n${Number.isInteger(Number(v.v)) ? BigInt(v.v) : v.v}`;
  if (v.k === 'o' && v.cls === 'pair') return `(${keyOf(v.f.first)},${keyOf(v.f.second)})`;
  return `o${(v.id ??= ++ids)}`;
}
let ids = 0;

export function compare(a, b) {
  if (isNum(a) || typeof a === 'boolean') {
    const x = typeof a === 'boolean' ? Number(a) : a.v;
    const y = typeof b === 'boolean' ? Number(b) : b.v;
    return x < y ? -1 : x > y ? 1 : 0;
  }
  if (a.k === 's') return a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
  if (a.k === 'o' && a.cls === 'pair') return compare(a.f.first, b.f.first) || compare(a.f.second, b.f.second);
  for (let i = 0; i < Math.min(a.v.length, b.v.length); i++) { const c = compare(a.v[i], b.v[i]); if (c) return c; }
  return a.v.length - b.v.length;
}

export const entries = (m) => {
  const list = [...m.v.values()];
  return m.sorted ? list.sort((x, y) => compare(m.k === 'm' ? x[0] : x, m.k === 'm' ? y[0] : y)) : list;
};

export function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null) return false;
  const na = isNum(a) || typeof a === 'boolean';
  const nb = isNum(b) || typeof b === 'boolean';
  // eslint-disable-next-line eqeqeq -- BigInt and Number compare by value
  if (na && nb) return (typeof a === 'boolean' ? Number(a) : a.v) == (typeof b === 'boolean' ? Number(b) : b.v);
  if (na || nb || a.k !== b.k) return false;
  if (a.k === 's') return a.v === b.v;
  if (a.k === 'a' || a.k === 't') return a.v.length === b.v.length && a.v.every((x, i) => deepEqual(x, b.v[i]));
  if (a.k === 'm') return a.v.size === b.v.size && [...a.v].every(([k, [, v]]) => b.v.has(k) && deepEqual(v, b.v.get(k)[1]));
  if (a.k === 'h') return a.v.size === b.v.size && [...a.v.keys()].every((k) => b.v.has(k));
  if (a.k === 'o' && a.cls === 'pair') return deepEqual(a.f.first, b.f.first) && deepEqual(a.f.second, b.f.second);
  return false;
}

/** C++ value semantics. */
export function copy(v) {
  if (v === null || typeof v !== 'object') return v;
  if (v.k === 'a') return A(v.v.map(copy));
  if (v.k === 's') return S(v.v);
  if (v.k === 'm') return { ...v, v: new Map([...v.v].map(([k, [x, y]]) => [k, [x, copy(y)]])) };
  if (v.k === 'h') return { ...v, v: new Map(v.v) };
  if (v.k === 'o' && v.cls === 'pair') return O('pair', { first: copy(v.f.first), second: copy(v.f.second) });
  return v;
}

export function show(v, lang) {
  const py = lang === 'python';
  if (v === undefined) return 'not set';
  if (v === null) return py ? 'None' : lang === 'cpp' ? 'nullptr' : 'null';
  if (typeof v === 'boolean') return py ? (v ? 'True' : 'False') : String(v);
  if (v.k === 'd') return v.v === Infinity ? 'inf' : v.v === -Infinity ? '-inf' : Number.isInteger(v.v) ? `${v.v}.0` : String(v.v);
  if (v.k === 'c') return v.v === 0 ? "'\\0'" : `'${String.fromCharCode(v.v)}'`;
  if (isNum(v)) return String(v.v);
  if (v.k === 's') return JSON.stringify(v.v);
  if (v.k === 'a') return `[${v.v.map((x) => show(x, lang)).join(', ')}]`;
  if (v.k === 't') return `(${v.v.map((x) => show(x, lang)).join(', ')})`;
  if (v.k === 'm') return `{${entries(v).map(([k, x]) => `${show(k, lang)}: ${show(x, lang)}`).join(', ')}}`;
  if (v.k === 'h') return `{${entries(v).map((x) => show(x, lang)).join(', ')}}`;
  if (v.k === 'o' && v.cls === 'Node') {
    const seen = new Set();
    const parts = [];
    for (let n = v; n; n = n.f.next) {
      if (seen.has(n)) { parts.push('(cycle)'); return parts.join(' → '); }
      seen.add(n);
      parts.push(show(n.f.val, lang));
    }
    return [...parts, 'end'].join(' → ');
  }
  if (v.k === 'o' && v.cls === 'TreeNode') return `node ${show(v.f.val, lang)}`;
  if (v.k === 'o' && v.cls === 'pair') return `(${show(v.f.first, lang)}, ${show(v.f.second, lang)})`;
  return v.k === 'f' ? 'function' : v.cls;
}

/** To plain JSON for comparing with an expected answer. */
export function toPlain(v, type) {
  if (type === 'list') {
    const out = [];
    const seen = new Set();
    for (let n = v; n; n = n.f?.next) {
      if (seen.has(n)) throw new CodeError('runtime', 'The returned list never ends: it contains a cycle.');
      if (n.cls !== 'Node') throw new CodeError('runtime', 'The function did not return a list node.');
      seen.add(n);
      out.push(toPlain(n.f.val));
    }
    return out;
  }
  if (v === null || v === undefined || typeof v === 'boolean') return v ?? null;
  if (v.k === 's') return v.v;
  if (v.k === 'c') return String.fromCharCode(v.v);
  if (v.k === 'a' || v.k === 't') return v.v.map((x) => toPlain(x));
  if (v.k === 'd') return Number.isFinite(v.v) ? v.v : String(v.v);
  if (isNum(v)) return Number.isSafeInteger(Number(v.v)) ? Number(v.v) : String(v.v);
  return show(v);
}

export function fromPlain(x, type, lang) {
  const int = lang === 'python' ? P : I;
  if (type === 'list') return x.reduceRight((next, val) => O('Node', { val: int(val), next }), null);
  if (type === 'tree') {
    // Level order, with null for a missing child.
    const nodes = x.map((val) => (val === null ? null : O('TreeNode', { val: int(val), left: null, right: null })));
    let next = 1;
    for (const node of nodes) if (node) { node.f.left = nodes[next++] ?? null; node.f.right = nodes[next++] ?? null; }
    return nodes[0] ?? null;
  }
  if (Array.isArray(x)) return A(x.map((y) => fromPlain(y, null, lang)));
  if (typeof x === 'string') return S(x);
  if (typeof x === 'number') return int(x);
  return x;
}

import { CodeError, I, L, U, P, D, C, S, A, T, O, F, M, H, isNum, num, big, keyOf, compare, entries, deepEqual, show } from './values.js';

/** Library calls. Each table is keyed by name; m is the machine. Unknown names become an "unsupported" error. */
const byCompare = (m, fn, line) => (a, b) => {
  if (!fn) return compare(a, b);
  const r = m.call(fn, [a, b], line);
  if (typeof r !== 'boolean') return num(r); // Java comparator
  return r ? -1 : m.call(fn, [b, a], line) ? 1 : 0; // C++ "less than"
};
const isAlpha = (c) => /[A-Za-z]/.test(c);
const isDigit = (c) => /[0-9]/.test(c);
const range = (it) => { if (it?.k !== 'it') throw new CodeError('unsupported', 'The built-in runner supports only begin() and end() here.'); return it; };
const pick = (list, line, dir, key = (x) => x) => list.reduce((best, x) => (compare(key(x), key(best)) * dir > 0 ? x : best));

export const cppFns = {
  max: (m, a, line) => { if (a[0]?.k === 'a') return pick(a[0].v, line, 1); const [x, y] = m.promote(a[0], a[1]); return compare(x, y) < 0 ? y : x; },
  min: (m, a, line) => { if (a[0]?.k === 'a') return pick(a[0].v, line, -1); const [x, y] = m.promote(a[0], a[1]); return compare(y, x) < 0 ? y : x; },
  abs: (m, [x]) => (num(x) < 0 ? m.arith('-', I(0), x) : x),
  sort: (m, [from, to, fn], line) => { range(from); range(to); if (from.list.k === 's') { const s = from.list.v; from.list.v = s.slice(0, from.at) + [...s.slice(from.at, to.at)].map((c) => C(c.charCodeAt(0))).sort(byCompare(m, fn, line)).map((c) => String.fromCharCode(c.v)).join('') + s.slice(to.at); return null; } const part = from.list.v.slice(from.at, to.at).sort(byCompare(m, fn, line)); from.list.v.splice(from.at, part.length, ...part); return null; },
  reverse: (m, [from, to]) => {
    range(from); range(to);
    if (from.list.k === 's') { const s = from.list.v; from.list.v = s.slice(0, from.at) + [...s.slice(from.at, to.at)].reverse().join('') + s.slice(to.at); } else { const part = from.list.v.slice(from.at, to.at).reverse(); from.list.v.splice(from.at, part.length, ...part); }
    return null;
  },
  fill: (m, [from, to, v]) => { from.list.v.fill(v, from.at, to.at); return null; },
  accumulate: (m, [from, to, init]) => from.list.v.slice(from.at, to.at).reduce((s, x) => m.arith('+', s, x), init),
  max_element: (m, [from, to]) => { const part = from.list.v.slice(from.at, to.at); return { ...from, at: from.at + part.indexOf(pick(part, 0, 1)) }; },
  min_element: (m, [from, to]) => { const part = from.list.v.slice(from.at, to.at); return { ...from, at: from.at + part.indexOf(pick(part, 0, -1)) }; },
  tolower: (m, [c]) => I(String.fromCharCode(num(c)).toLowerCase().charCodeAt(0)),
  toupper: (m, [c]) => I(String.fromCharCode(num(c)).toUpperCase().charCodeAt(0)),
  isalnum: (m, [c]) => I(/[A-Za-z0-9]/.test(String.fromCharCode(num(c))) ? 1 : 0),
  isalpha: (m, [c]) => I(isAlpha(String.fromCharCode(num(c))) ? 1 : 0),
  isdigit: (m, [c]) => I(isDigit(String.fromCharCode(num(c))) ? 1 : 0),
  isspace: (m, [c]) => I(/\s/.test(String.fromCharCode(num(c))) ? 1 : 0),
  pow: (m, [a, b]) => D(num(a) ** num(b)), sqrt: (m, [a]) => D(Math.sqrt(num(a))), floor: (m, [a]) => D(Math.floor(num(a))), ceil: (m, [a]) => D(Math.ceil(num(a))),
  to_string: (m, [a]) => S(String(a.v)), stoi: (m, [s]) => I(parseInt(s.v, 10)), move: (m, [x]) => x,
  make_pair: (m, [first, second]) => O('pair', { first, second }),
};
cppFns.stable_sort = cppFns.sort;
export const cppConst = { INT_MIN: I(-2147483648), INT_MAX: I(2147483647), LLONG_MIN: L(-(2n ** 63n)), LLONG_MAX: L(2n ** 63n - 1n), LONG_MIN: L(-(2n ** 63n)), LONG_MAX: L(2n ** 63n - 1n) };

/** Static members such as Math.max or Integer.MIN_VALUE. */
export const javaStatics = {
  'Integer.MIN_VALUE': I(-2147483648), 'Integer.MAX_VALUE': I(2147483647), 'Long.MIN_VALUE': L(-(2n ** 63n)), 'Long.MAX_VALUE': L(2n ** 63n - 1n),
  'Double.POSITIVE_INFINITY': D(Infinity), 'Double.NEGATIVE_INFINITY': D(-Infinity),
};
const charFn = (fn) => (m, [c]) => fn(String.fromCharCode(num(c)));
const cmp = (m, [a, b]) => I(Math.sign(compare(a, b)));
export const javaFns = {
  'Math.max': cppFns.max, 'Math.min': cppFns.min, 'Math.abs': cppFns.abs, 'Math.pow': cppFns.pow, 'Math.sqrt': cppFns.sqrt,
  'Math.floorMod': (m, [a, b]) => { const r = m.arith('%', a, b); return num(r) !== 0 && (num(r) < 0) !== (num(b) < 0) ? m.arith('+', r, b) : r; },
  'Integer.max': cppFns.max, 'Integer.min': cppFns.min, 'Integer.sum': (m, [a, b]) => m.arith('+', a, b),
  'Integer.compare': cmp, 'Long.compare': cmp, 'Character.compare': cmp,
  'Integer.valueOf': (m, [x]) => x, 'Integer.parseInt': (m, [s]) => I(parseInt(s.v, 10)), 'String.valueOf': (m, [x]) => S(m.text(x)), 'Integer.toString': (m, [x]) => S(m.text(x)),
  'Character.isLetterOrDigit': charFn((c) => /[\p{L}\p{N}]/u.test(c)), 'Character.isLetter': charFn(isAlpha), 'Character.isAlphabetic': charFn(isAlpha), 'Character.isDigit': charFn(isDigit), 'Character.isWhitespace': charFn((c) => /\s/.test(c)),
  'Character.toLowerCase': charFn((c) => C(c.toLowerCase().charCodeAt(0))), 'Character.toUpperCase': charFn((c) => C(c.toUpperCase().charCodeAt(0))),
  'Arrays.sort': (m, [arr, fn], line) => { arr.v.sort(byCompare(m, fn, line)); return null; },
  'Arrays.fill': (m, [arr, v]) => { arr.v.fill(m.coerce(v, arr.t ?? null)); return null; },
  'Arrays.copyOf': (m, [arr, n]) => ({ ...A(Array.from({ length: num(n) }, (_, i) => arr.v[i] ?? I(0))), t: arr.t }),
  'Arrays.toString': (m, [arr]) => S(show(arr)), 'Arrays.equals': (m, [a, b]) => deepEqual(a, b), 'Arrays.asList': (m, a) => A([...a]), 'List.of': (m, a) => A([...a]),
  'Collections.sort': (m, [arr, fn], line) => { arr.v.sort(byCompare(m, fn, line)); return null; }, 'Collections.reverse': (m, [arr]) => { arr.v.reverse(); return null; },
  'Collections.max': (m, [arr]) => pick(arr.v, 0, 1), 'Collections.min': (m, [arr]) => pick(arr.v, 0, -1), 'Objects.equals': (m, [a, b]) => deepEqual(a, b),
  'Comparator.comparingInt': (m, [fn], line) => F(([a, b]) => I(Math.sign(compare(m.call(fn, [a], line), m.call(fn, [b], line))))),
};
javaFns['Comparator.comparing'] = javaFns['Comparator.comparingInt'];

const get = (map, key) => map.v.get(keyOf(key));
const put = (map, key, value) => { const old = get(map, key); if (old) old[1] = value; else map.v.set(keyOf(key), [key, value]); return old ? old[1] : null; };

/** Methods by kind of receiver. r is the receiver. */
export const cppMethods = {
  a: {
    size: (m, r) => U(r.v.length), length: (m, r) => U(r.v.length), empty: (m, r) => r.v.length === 0,
    push_back: (m, r, [x]) => { r.v.push(m.copyIn(x, r.t)); return null; },
    pop_back: (m, r, _, line) => { if (!r.v.length) throw new CodeError('runtime', 'pop_back() on an empty vector.', line); r.v.pop(); return null; },
    back: (m, r, _, line) => m.at(r, r.v.length - 1, line), front: (m, r, _, line) => m.at(r, 0, line), at: (m, r, [i], line) => m.at(r, num(i), line),
    clear: (m, r) => { r.v.length = 0; return null; }, begin: (m, r) => ({ k: 'it', list: r, at: 0 }), end: (m, r) => ({ k: 'it', list: r, at: r.v.length }),
    resize: (m, r, [n, x]) => { const size = num(n); while (r.v.length < size) r.v.push(x ?? m.zero(r.t)); r.v.length = size; return null; }, reserve: () => null,
    emplace_back: (m, r, a, line) => { r.v.push(a.length === 1 ? m.copyIn(a[0], r.t) : m.fromInit(a, r.t, line)); return null; }, emplace: (m, r, a, line) => { r.v.push(a.length === 1 ? m.copyIn(a[0], r.t) : m.fromInit(a, r.t, line)); m.settle(r, line); return null; },
    push_front: (m, r, [x]) => { r.v.unshift(m.copyIn(x, r.t)); return null; }, pop_front: (m, r, _, line) => { if (!r.v.length) throw new CodeError('runtime', 'pop_front() on an empty container.', line); r.v.shift(); return null; },
    insert: (m, r, [at, x, to]) => { if (to) r.v.splice(at.at, 0, ...x.list.v.slice(x.at, to.at).map((y) => m.copyIn(y, r.t))); else r.v.splice(at.at, 0, m.copyIn(x, r.t)); return null; },
    erase: (m, r, [from, to]) => { r.v.splice(from.at, to ? to.at - from.at : 1); return null; },
    push: (m, r, [x], line) => { r.v.push(m.copyIn(x, r.t)); m.settle(r, line); return null; }, top: (m, r, _, line) => m.at(r, r.v.length - 1, line),
    pop: (m, r, _, line) => { if (!r.v.length) throw new CodeError('runtime', 'pop() on an empty container.', line); if (r.queue) r.v.shift(); else r.v.pop(); return null; },
  },
  s: {
    size: (m, r) => U(r.v.length), length: (m, r) => U(r.v.length), empty: (m, r) => !r.v, push_back: (m, r, [c]) => { r.v += String.fromCharCode(num(c)); return null; },
    pop_back: (m, r) => { r.v = r.v.slice(0, -1); return null; }, substr: (m, r, [a, n]) => S(r.v.substr(num(a), n ? num(n) : undefined)),
    append: (m, r, [x]) => { r.v += m.text(x); return r; }, find: (m, r, [x]) => { const i = r.v.indexOf(m.text(x)); return i < 0 ? U(-1) : U(i); }, begin: (m, r) => ({ k: 'it', list: r, at: 0 }), end: (m, r) => ({ k: 'it', list: r, at: r.v.length }), back: (m, r) => C(r.v.charCodeAt(r.v.length - 1)), front: (m, r) => C(r.v.charCodeAt(0)), at: (m, r, [i], line) => m.at(r, num(i), line), clear: (m, r) => { r.v = ''; return null; },
  },
  m: {
    size: (m, r) => U(r.v.size), empty: (m, r) => r.v.size === 0, count: (m, r, [k]) => U(r.v.has(keyOf(k)) ? 1 : 0), erase: (m, r, [k]) => { r.v.delete(keyOf(k)); return null; }, clear: (m, r) => { r.v.clear(); return null; },
    find: (m, r, [k]) => { const e = get(r, k); return e ? O('pair', { first: e[0], second: e[1] }) : { k: 'end', of: r }; }, end: (m, r) => ({ k: 'end', of: r }), contains: (m, r, [k]) => r.v.has(keyOf(k)),
  },
  h: {
    size: (m, r) => U(r.v.size), empty: (m, r) => r.v.size === 0, clear: (m, r) => { r.v.clear(); return null; }, count: (m, r, [k]) => U(r.v.has(keyOf(k)) ? 1 : 0), insert: (m, r, [k, to]) => { if (to) { k.list.v.slice(k.at, to.at).forEach((x) => r.v.set(keyOf(x), x)); return null; } if (!r.v.has(keyOf(k))) r.v.set(keyOf(k), k); return null; },
    erase: (m, r, [k]) => { r.v.delete(keyOf(k)); return null; }, contains: (m, r, [k]) => r.v.has(keyOf(k)), find: (m, r, [k]) => (r.v.has(keyOf(k)) ? r.v.get(keyOf(k)) : { k: 'end', of: r }), end: (m, r) => ({ k: 'end', of: r }),
  },
};

export const javaMethods = {
  a: {
    size: (m, r) => I(r.v.length), isEmpty: (m, r) => r.v.length === 0, get: (m, r, [i], line) => m.at(r, num(i), line), clone: (m, r) => ({ ...r, v: [...r.v] }),
    add: (m, r, a, line) => { if (a.length > 1) { r.v.splice(num(a[0]), 0, a[1]); return null; } r.v.push(a[0]); m.settle(r, line); return true; }, set: (m, r, [i, x], line) => { const old = m.at(r, num(i), line); r.v[num(i)] = x; return old; },
    remove: (m, r, a, line) => { if (!a.length) { if (!r.v.length) throw new CodeError('runtime', 'NoSuchElementException: the collection is empty.', line); return r.v.shift(); } m.at(r, num(a[0]), line); return r.v.splice(num(a[0]), 1)[0]; },
    contains: (m, r, [x]) => r.v.some((y) => deepEqual(x, y)), indexOf: (m, r, [x]) => I(r.v.findIndex((y) => deepEqual(x, y))), sort: (m, r, [fn], line) => { r.v.sort(byCompare(m, fn, line)); return null; },
    push: (m, r, [x]) => { r.v.unshift(x); return x; }, pop: (m, r, _, line) => { if (!r.v.length) throw new CodeError('runtime', 'EmptyStackException: the collection is empty.', line); return r.v.shift(); },
    peek: (m, r) => r.v[0] ?? null, poll: (m, r) => r.v.shift() ?? null, offer: (m, r, [x], line) => { r.v.push(x); m.settle(r, line); return true; },
    peekFirst: (m, r) => r.v[0] ?? null, peekLast: (m, r) => r.v.at(-1) ?? null, pollFirst: (m, r) => r.v.shift() ?? null, pollLast: (m, r) => r.v.pop() ?? null, addFirst: (m, r, [x]) => { r.v.unshift(x); return null; }, addLast: (m, r, [x]) => { r.v.push(x); return null; }, removeFirst: (m, r) => r.v.shift() ?? null, removeLast: (m, r) => r.v.pop() ?? null,
    addAll: (m, r, [x], line) => { r.v.push(...m.iterate(x, line)); return true; }, toArray: (m, r) => ({ ...A([...r.v]), t: r.t }), clear: (m, r) => { r.v.length = 0; return null; },
  },
  s: {
    length: (m, r) => I(r.v.length), isEmpty: (m, r) => !r.v, charAt: (m, r, [i], line) => m.at(r, num(i), line), equals: (m, r, [o]) => deepEqual(r, o), equalsIgnoreCase: (m, r, [o]) => r.v.toLowerCase() === o?.v.toLowerCase(),
    toCharArray: (m, r) => ({ ...A([...r.v].map((c) => C(c.charCodeAt(0)))), t: { n: 'char', dims: 0 } }), toLowerCase: (m, r) => S(r.v.toLowerCase()), toUpperCase: (m, r) => S(r.v.toUpperCase()), trim: (m, r) => S(r.v.trim()),
    substring: (m, r, [a, b], line) => { const to = b ? num(b) : r.v.length; if (num(a) < 0 || to > r.v.length || num(a) > to) throw new CodeError('runtime', `StringIndexOutOfBoundsException: begin ${num(a)}, end ${to}, length ${r.v.length}.`, line); return S(r.v.slice(num(a), to)); },
    indexOf: (m, r, [x]) => I(r.v.indexOf(m.text(x))), lastIndexOf: (m, r, [x]) => I(r.v.lastIndexOf(m.text(x))), contains: (m, r, [x]) => r.v.includes(x.v), compareTo: (m, r, [x]) => I(compare(r, x)),
    append: (m, r, [x]) => { if (r.v.length > 1000000) throw new CodeError('limit', 'This string grew too long for the built-in runner.'); r.v += m.text(x); return r; }, setLength: (m, r, [n]) => { r.v = r.v.slice(0, num(n)); return null; }, deleteCharAt: (m, r, [i], line) => { m.at(r, num(i), line); r.v = r.v.slice(0, num(i)) + r.v.slice(num(i) + 1); return r; }, insert: (m, r, [i, x]) => { r.v = r.v.slice(0, num(i)) + m.text(x) + r.v.slice(num(i)); return r; }, split: (m, r, [d]) => A((d.v ? r.v.split(d.v) : [...r.v]).map(S)), startsWith: (m, r, [x]) => r.v.startsWith(x.v), endsWith: (m, r, [x]) => r.v.endsWith(x.v), reverse: (m, r) => { r.v = [...r.v].reverse().join(''); return r; }, toString: (m, r) => S(r.v),
  },
  m: {
    size: (m, r) => I(r.v.size), isEmpty: (m, r) => r.v.size === 0, get: (m, r, [k]) => get(r, k)?.[1] ?? null, put: (m, r, [k, v]) => put(r, k, v), containsKey: (m, r, [k]) => r.v.has(keyOf(k)),
    getOrDefault: (m, r, [k, d]) => get(r, k)?.[1] ?? d, remove: (m, r, [k]) => { const e = get(r, k); r.v.delete(keyOf(k)); return e?.[1] ?? null; }, putIfAbsent: (m, r, [k, v]) => { if (!get(r, k)) put(r, k, v); return null; },
    merge: (m, r, [k, v, fn], line) => { const e = get(r, k); const next = e ? m.call(fn, [e[1], v], line) : v; put(r, k, next); return next; },
    computeIfAbsent: (m, r, [k, fn], line) => { if (!get(r, k)) put(r, k, m.call(fn, [k], line)); return get(r, k)[1]; }, clear: (m, r) => { r.v.clear(); return null; },
    keySet: (m, r) => A(entries(r).map(([k]) => k)), values: (m, r) => A(entries(r).map(([, v]) => v)), entrySet: (m, r) => A(entries(r).map(([k, v]) => O('Entry', { k, v }))),
  },
  h: { size: (m, r) => I(r.v.size), isEmpty: (m, r) => r.v.size === 0, contains: (m, r, [k]) => r.v.has(keyOf(k)), add: (m, r, [k]) => { const isNew = !r.v.has(keyOf(k)); if (isNew) r.v.set(keyOf(k), k); return isNew; }, remove: (m, r, [k]) => r.v.delete(keyOf(k)), clear: (m, r) => { r.v.clear(); return null; } },
  o: { getKey: (m, r) => r.f.k, getValue: (m, r) => r.f.v }, // Map.Entry
  n: { equals: (m, r, [o]) => deepEqual(r, o), compareTo: (m, r, [o]) => I(Math.sign(compare(r, o))), intValue: (m, r) => r, charValue: (m, r) => r },
};

const pySort = (m, list, kw, line) => {
  const keyed = list.map((x) => [kw.key ? m.call(kw.key, [x], line) : x, x]);
  const sign = kw.reverse && m.truthy(kw.reverse) ? -1 : 1;
  keyed.forEach(([k]) => { if (k === null) throw new CodeError('runtime', 'TypeError: None cannot be compared.', line); });
  return keyed.sort((a, b) => sign * compare(a[0], b[0])).map(([, x]) => x);
};
const extreme = (name, dir) => (m, a, line, kw) => {
  const list = a.length === 1 ? m.iterate(a[0], line) : a;
  if (!list.length) { if ('default' in kw) return kw.default; throw new CodeError('runtime', `ValueError: ${name}() of an empty sequence.`, line); }
  return pick(list, line, dir, kw.key ? (x) => m.call(kw.key, [x], line) : undefined);
};
export const pyFns = {
  len: (m, [x], line) => { if (x === null || !['a', 't', 's', 'm', 'h'].includes(x.k)) throw new CodeError('runtime', `TypeError: ${m.typeName(x)} has no len().`, line); return P(x.v.length ?? x.v.size); },
  range: (m, a, line) => {
    const [from, to, by] = a.length === 1 ? [0, a[0], 1] : [a[0], a[1], a[2] ?? 1];
    const n = (x) => { if (typeof x === 'number') return x; if (x?.k !== 'p') throw new CodeError('runtime', `TypeError: range() needs integers, not ${m.typeName(x)}.`, line); return Number(x.v); };
    const [s, e, d] = [n(from), n(to), n(by)];
    if (!d) throw new CodeError('runtime', 'ValueError: range() step must not be zero.', line);
    if ((e - s) / d > 200000) throw new CodeError('limit', 'This range is too long for the built-in runner.', line);
    const out = [];
    for (let i = s; d > 0 ? i < e : i > e; i += d) out.push(P(i));
    return A(out);
  },
  min: extreme('min', -1), max: extreme('max', 1), abs: (m, [x]) => (num(x) < 0 ? m.arith('*', x, P(-1)) : x), sum: (m, [x, s], line) => m.iterate(x, line).reduce((t, y) => m.arith('+', t, y, line), s ?? P(0)),
  sorted: (m, [x], line, kw) => A(pySort(m, m.iterate(x, line), kw, line)), reversed: (m, [x], line) => A(m.iterate(x, line).reverse()), list: (m, [x], line) => A(x === undefined ? [] : m.iterate(x, line)), tuple: (m, [x], line) => T(x === undefined ? [] : m.iterate(x, line)),
  set: (m, [x], line) => { const h = H(); if (x !== undefined) m.iterate(x, line).forEach((y) => h.v.set(keyOf(y), y)); return h; }, dict: (m, [x], line) => { const d = M(); if (x !== undefined) (x.k === 'm' ? entries(x) : m.iterate(x, line).map((y) => y.v)).forEach(([k, v]) => put(d, k, v)); return d; },
  Counter: (m, [x], line) => { const d = M(false, () => P(0)); d.quiet = true; if (x !== undefined) m.iterate(x, line).forEach((y) => put(d, y, P(big(get(d, y)?.[1] ?? P(0)) + 1n))); return d; }, defaultdict: (m, [fn], line) => M(false, () => m.call(fn, [], line)),
  int: (m, [x], line) => { if (x === undefined) return P(0); if (x?.k === 's') { if (!/^\s*[+-]?\d+\s*$/.test(x.v)) throw new CodeError('runtime', `ValueError: int() cannot read ${show(x)}.`, line); return P(BigInt(x.v.trim())); } return P(big(x)); },
  float: (m, [x]) => D(x.k === 's' ? ({ inf: Infinity, '-inf': -Infinity }[x.v] ?? Number(x.v)) : num(x)), str: (m, [x]) => S(x?.k === 's' ? x.v : show(x, 'python')), bool: (m, [x]) => m.truthy(x), ord: (m, [x]) => P(x.v.codePointAt(0)), chr: (m, [x]) => S(String.fromCodePoint(num(x))),
  enumerate: (m, [x, s], line) => A(m.iterate(x, line).map((y, i) => T([P(i + (s ? num(s) : 0)), y]))), zip: (m, a, line) => { const ls = a.map((x) => m.iterate(x, line)); return A(ls[0].slice(0, Math.min(...ls.map((l) => l.length))).map((_, i) => T(ls.map((l) => l[i])))); },
  any: (m, [x], line) => m.iterate(x, line).some((y) => m.truthy(y)), all: (m, [x], line) => m.iterate(x, line).every((y) => m.truthy(y)), map: (m, [fn, x], line) => A(m.iterate(x, line).map((y) => m.call(fn, [y], line))), filter: (m, [fn, x], line) => A(m.iterate(x, line).filter((y) => m.truthy(fn ? m.call(fn, [y], line) : y))),
  divmod: (m, [a, b], line) => T([m.arith('//', a, b, line), m.arith('%', a, b, line)]), pow: (m, [a, b], line) => m.arith('**', a, b, line), print: () => null,
  deque: (m, [x], line) => A(x === undefined ? [] : m.iterate(x, line)), heapify: (m, [r]) => { r.v.sort(compare); return null; },
  heappush: (m, [r, x]) => { r.v.push(x); r.v.sort(compare); return null; }, heappop: (m, [r], line) => { if (!r.v.length) throw new CodeError('runtime', 'IndexError: pop from an empty heap.', line); r.v.sort(compare); return r.v.shift(); },
  round: (m, [x]) => { const v = num(x); const f = Math.floor(v); return P(v - f === 0.5 ? (f % 2 ? f + 1 : f) : Math.round(v)); },
  TreeNode: (m, [val, left, right]) => O('TreeNode', { val: val ?? P(0), left: left ?? null, right: right ?? null }),
  Node: (m, [val, next]) => O('Node', { val: val ?? P(0), next: next ?? null }),
};
for (const name of ['deque', 'Counter', 'defaultdict']) pyFns[`collections.${name}`] = pyFns[name];
for (const name of ['heapify', 'heappush', 'heappop']) pyFns[`heapq.${name}`] = pyFns[name];
export const pyStatics = { 'math.inf': D(Infinity) };

const strTest = (re) => (m, r) => re.test(r.v);
export const pyMethods = {
  a: {
    append: (m, r, [x]) => { r.v.push(x); return null; }, pop: (m, r, [i], line) => { if (!r.v.length) throw new CodeError('runtime', 'IndexError: pop from empty list.', line); const at = m.pyIndex(r, i ?? P(-1), line); return r.v.splice(at, 1)[0]; },
    sort: (m, r, _, line, kw) => { r.v.splice(0, r.v.length, ...pySort(m, r.v, kw, line)); return null; }, reverse: (m, r) => { r.v.reverse(); return null; }, extend: (m, r, [x], line) => { r.v.push(...m.iterate(x, line)); return null; },
    insert: (m, r, [i, x]) => { r.v.splice(num(i), 0, x); return null; }, copy: (m, r) => A([...r.v]), count: (m, r, [x]) => P(r.v.filter((y) => deepEqual(x, y)).length), clear: (m, r) => { r.v.length = 0; return null; },
    popleft: (m, r, _, line) => { if (!r.v.length) throw new CodeError('runtime', 'IndexError: pop from an empty deque.', line); return r.v.shift(); }, appendleft: (m, r, [x]) => { r.v.unshift(x); return null; },
    remove: (m, r, [x], line) => { const i = r.v.findIndex((y) => deepEqual(x, y)); if (i < 0) throw new CodeError('runtime', 'ValueError: the value is not in the list.', line); r.v.splice(i, 1); return null; },
    index: (m, r, [x], line) => { const i = r.v.findIndex((y) => deepEqual(x, y)); if (i < 0) throw new CodeError('runtime', 'ValueError: the value is not in the list.', line); return P(i); },
  },
  s: {
    lower: (m, r) => S(r.v.toLowerCase()), upper: (m, r) => S(r.v.toUpperCase()), casefold: (m, r) => S(r.v.toLowerCase()), isalnum: strTest(/^[\p{L}\p{N}]+$/u), isalpha: strTest(/^\p{L}+$/u), isdigit: strTest(/^\p{Nd}+$/u), isspace: strTest(/^\s+$/), strip: (m, r) => S(r.v.trim()),
    join: (m, r, [x], line) => S(m.iterate(x, line).map((y) => y.v).join(r.v)), replace: (m, r, [a, b]) => S(r.v.split(a.v).join(b.v)), split: (m, r, [d]) => A((d ? r.v.split(d.v) : r.v.trim().split(/\s+/).filter(Boolean)).map(S)),
    count: (m, r, [x]) => P(r.v.split(x.v).length - 1), find: (m, r, [x]) => P(r.v.indexOf(x.v)), startswith: (m, r, [x]) => r.v.startsWith(x.v), endswith: (m, r, [x]) => r.v.endsWith(x.v),
    index: (m, r, [x], line) => { const i = r.v.indexOf(x.v); if (i < 0) throw new CodeError('runtime', 'ValueError: substring not found.', line); return P(i); },
  },
  m: {
    get: (m, r, [k, d]) => get(r, k)?.[1] ?? d ?? null, keys: (m, r) => A(entries(r).map(([k]) => k)), values: (m, r) => A(entries(r).map(([, v]) => v)), items: (m, r) => A(entries(r).map((e) => T([...e]))),
    pop: (m, r, [k, d], line) => { const e = get(r, k); if (!e && d === undefined) throw new CodeError('runtime', `KeyError: ${show(k, 'python')}.`, line); r.v.delete(keyOf(k)); return e ? e[1] : d; }, setdefault: (m, r, [k, d]) => { if (!get(r, k)) put(r, k, d ?? null); return get(r, k)[1]; },
  },
  h: { add: (m, r, [x]) => { if (!r.v.has(keyOf(x))) r.v.set(keyOf(x), x); return null; }, remove: (m, r, [x], line) => { if (!r.v.delete(keyOf(x))) throw new CodeError('runtime', `KeyError: ${show(x, 'python')}.`, line); return null; }, discard: (m, r, [x]) => { r.v.delete(keyOf(x)); return null; } },
};
pyMethods.t = { count: pyMethods.a.count, index: pyMethods.a.index };
export { get as mapGet, put as mapPut, isNum };

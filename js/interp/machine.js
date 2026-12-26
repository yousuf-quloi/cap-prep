import { CodeError, I, L, U, P, D, C, S, A, T, O, F, M, H, isNum, num, big, keyOf, compare, entries, deepEqual, copy, show } from './values.js';
import * as lib from './builtins.js';

const MAX_DEPTH = 450;
const PY_BUILTINS = new Set('isinstance type hash iter next input open repr format id getattr setattr hasattr object super bytes bytearray complex frozenset slice hex bin oct callable vars dir'.split(' '));
const HUGE = 1n << 20000n;
const RANK = { c: 0, i: 0, l: 1, u: 2, d: 3 };
const INTS = new Set(['int', 'short', 'Integer']);
const LONGS = new Set(['long', 'Long']);
const FLOATS = new Set(['double', 'float', 'Double']);
const CHARS = new Set(['char', 'Character']);
const BOOLS = new Set(['bool', 'boolean', 'Boolean']);
const WORDS = { map: 'm', TreeMap: 'm', unordered_map: 'm', HashMap: 'm', Map: 'm', LinkedHashMap: 'm', set: 'h', TreeSet: 'h', unordered_set: 'h', HashSet: 'h', Set: 'h', LinkedHashSet: 'h' };
const elem = (type) => (type?.dims ? { ...type, dims: type.dims - 1, ref: false } : type?.args?.[0] ?? null);
const isDigits = (type) => type && !type.dims && !type.ptr;

class Scope {
  constructor(up, fn = false) { this.vars = new Map(); this.up = up; this.fn = fn; }
  find(name) { for (let s = this; s; s = s.up) { const c = s.vars.get(name); if (c) return c; } return null; }
}

/** Runs a parsed program, statement by statement. onStep(line, scope, depth, name) is called before each one. */
export class Machine {
  constructor(program, lang, { maxSteps, onStep }) {
    Object.assign(this, { functions: program.functions, imports: program.imports, lang, py: lang === 'python', java: lang === 'java', cpp: lang === 'cpp', maxSteps, onStep, steps: 0, depth: 0, where: 1 });
    this.methods = { python: lib.pyMethods, java: lib.javaMethods, cpp: lib.cppMethods }[lang];
  }

  step(line, scope) {
    this.where = line;
    if (++this.steps > this.maxSteps) throw new CodeError('limit', `Stopped after ${this.maxSteps.toLocaleString('en')} steps. The code is stuck in a loop or repeats far too much work.`, line);
    this.onStep?.(line, scope, this.depth, this.current);
  }
  runtime(message, line) { return new CodeError('runtime', message, line); }

  // ---- calls
  invoke(name, args, line) {
    const fn = this.functions[name];
    const need = fn.params.filter((q) => !q.init).length;
    if (args.length < need || args.length > fn.params.length) throw new CodeError(this.py ? 'runtime' : 'compile', `${name}() takes ${fn.params.length} ${fn.params.length === 1 ? 'argument' : 'arguments'}, not ${args.length}.`, line);
    return this.enter(fn, args, null, line, name);
  }
  enter(fn, args, up, line, name) {
    if (this.depth >= MAX_DEPTH) throw this.runtime(`${{ python: 'RecursionError', java: 'StackOverflowError', cpp: 'Stack overflow' }[this.lang]}: the calls never reach a base case.`, line);
    const scope = new Scope(up, true);
    fn.params.forEach((q, i) => {
      const given = args[i];
      const cell = given && typeof given === 'object' && 'cell' in given ? given.cell : null;
      if (cell && q.type?.ref) scope.vars.set(q.name, cell);
      else {
        const v = cell ? cell.v : given === undefined ? this.eval(q.init, scope) : given;
        scope.vars.set(q.name, { v: this.py || !q.type ? v : this.coerce(this.cpp && !q.type.ref && !q.type.ptr ? copy(v) : v, q.type, line), t: q.type });
      }
    });
    const before = this.current;
    this.current = name;
    this.depth++;
    const out = this.exec(fn.body, scope);
    this.depth--;
    this.current = before;
    if (out?.type === 'return') {
      if (fn.returns?.n === 'void') return null;
      return fn.returns && out.v !== undefined ? this.coerce(out.v, fn.returns, out.line) : out.v ?? null;
    }
    if (this.py || !fn.returns || fn.returns.n === 'void') return null;
    throw new CodeError(this.java ? 'compile' : 'runtime', `${name}() can reach its end without returning a value.`, fn.line);
  }
  call(fn, args, line) {
    if (fn?.k !== 'f') throw this.runtime('This value cannot be called.', line);
    return fn.fn(args, line);
  }

  // ---- types
  zero(type) {
    if (!type) return I(0);
    if (type.ptr || type.dims) return type.dims && this.cpp ? A([]) : null;
    const { n } = type;
    if (INTS.has(n)) return n === 'Integer' ? null : I(0);
    if (LONGS.has(n)) return L(0);
    if (n === 'size_t') return U(0);
    if (FLOATS.has(n)) return D(0);
    if (CHARS.has(n)) return C(0);
    if (BOOLS.has(n)) return false;
    if (this.java) return null;
    if (n === 'string') return S('');
    if (WORDS[n]) return this.container(type);
    if (n === 'pair') return O('pair', { first: this.zero(type.args[0]), second: this.zero(type.args[1]) });
    if (n === 'Node') return O('Node', { val: I(0), next: null });
    return this.container(type);
  }
  container(type) {
    const kind = WORDS[type.n];
    const sorted = ['map', 'set', 'TreeMap', 'TreeSet'].includes(type.n);
    if (kind === 'm') return { ...M(sorted, this.cpp ? () => this.zero(type.args[1]) : null), t: type };
    if (kind === 'h') return { ...H(sorted), t: type };
    return { ...A([]), t: elem(type), queue: type.n === 'queue', heap: type.n === 'PriorityQueue' || type.n === 'priority_queue', least: type.args?.[2]?.n === 'greater' };
  }
  mismatch(v, type, line) {
    const from = v === null ? 'null' : typeof v === 'boolean' ? 'boolean' : { i: 'int', l: 'long', u: 'size_t', d: 'double', c: 'char', s: this.cpp ? 'string' : 'String', a: 'array', m: 'map', h: 'set', o: v.cls }[v.k] ?? 'this value';
    return new CodeError('compile', `${from} cannot be converted to ${type.n}${'[]'.repeat(type.dims)}${type.ptr ? '*' : ''}.`, line);
  }
  /** Convert on assignment, as the declared type requires. */
  coerce(v, type, line, cast = false) {
    if (!type || type.n === 'auto' || type.n === 'var' || type.n === 'Object' || type.n === 'function') return v;
    if (v?.k === 'init') return this.fromInit(v.items, type, line);
    if (type.dims || type.ptr) { if (v !== null && (isNum(v) || typeof v === 'boolean' || v.k === 's')) throw this.mismatch(v, type, line); return v; }
    const { n } = type;
    const digits = isNum(v) || (this.cpp && typeof v === 'boolean');
    const narrow = (to) => { if (this.java && !cast && ((v.k === 'l' && to === 'int') || (v.k === 'd'))) throw new CodeError('compile', `Incompatible types: possible lossy conversion from ${v.k === 'l' ? 'long' : 'double'} to ${to}.`, line); };
    if (INTS.has(n)) { if (v === null && n === 'Integer') return v; if (!digits) throw this.unboxing(v) ?? this.mismatch(v, type, line); narrow('int'); return I(v.k === 'd' ? Math.trunc(v.v) : Number(BigInt.asIntN(32, big(v)))); }
    if (LONGS.has(n)) { if (!digits) throw this.unboxing(v) ?? this.mismatch(v, type, line); narrow('long'); return L(big(v)); }
    if (n === 'size_t') { if (!digits) throw this.mismatch(v, type, line); return U(big(v)); }
    if (FLOATS.has(n)) { if (!digits) throw this.mismatch(v, type, line); return D(num(v)); }
    if (CHARS.has(n)) { if (v === null && n === 'Character') return v; if (!digits) throw this.mismatch(v, type, line); if (this.java && !cast && v.k !== 'c' && v.k !== 'i') narrow('char'); return C(Number(BigInt.asUintN(16, big(v)))); }
    if (BOOLS.has(n)) { if (typeof v === 'boolean') return v; if (this.cpp && (v === null || isNum(v) || v.k === 'o')) return this.truthy(v); throw this.mismatch(v, type, line); }
    if (n === 'string' || n === 'String') { if (v === null && this.java) return v; if (v?.k !== 's') throw this.mismatch(v, type, line); return v; }
    if (isNum(v) || typeof v === 'boolean') throw this.mismatch(v, type, line);
    if (v?.k === 'a' && !v.t) v.t = elem(type);
    return v;
  }
  /** Keep a priority queue in order after an insert. Java serves the front, C++ serves the back. */
  settle(r, line) {
    if (!r.heap) return;
    const by = r.by ? (a, b) => num(this.call(r.by, [a, b], line)) : compare;
    r.v.sort(this.cpp && r.least ? (a, b) => by(b, a) : by);
  }
  unboxing(v) { return v === null && this.java ? this.runtime('NullPointerException: null was used as a number.', this.where) : null; }
  copyIn(v, type) { const x = this.coerce(v, type, this.where); return this.cpp ? copy(x) : x; }
  fromInit(items, type, line) {
    if (type.n === 'pair' && !type.dims) return O('pair', { first: this.coerce(items[0], type.args[0], line), second: this.coerce(items[1], type.args[1], line) });
    if (!type.dims && type.n === 'TreeNode') return O('TreeNode', { val: items[0] ?? I(0), left: items[1] ?? null, right: items[2] ?? null });
    if (!type.dims && type.n === 'Node') return O('Node', { val: items[0] ?? I(0), next: items[1] ?? null });
    if (!type.dims && !type.args?.length) { if (!items.length) return this.zero(type); if (items.length === 1) return this.coerce(items[0], type, line); }
    const out = this.container(type);
    const list = items;
    if (out.k === 'm') list.forEach((x) => { const [k, v] = x.k === 'init' ? x.items : [x.f.first, x.f.second]; lib.mapPut(out, this.coerce(k, type.args[0], line), this.coerce(v, type.args[1], line)); });
    else if (out.k === 'h') list.forEach((x) => out.v.set(keyOf(x), this.coerce(x, type.args[0], line)));
    else { out.t = elem(type); out.v = list.map((x) => this.copyIn(x, out.t)); }
    return out;
  }
  typeName(v) {
    if (v === null || v === undefined) return 'NoneType';
    if (typeof v === 'boolean') return 'bool';
    return { p: 'int', d: 'float', s: 'str', a: 'list', t: 'tuple', m: 'dict', h: 'set', f: 'function', o: v.cls }[v.k] ?? 'object';
  }
  text(v) { return v?.k === 's' ? v.v : v?.k === 'c' ? String.fromCharCode(v.v) : show(v, this.lang); }

  // ---- operators
  promote(a, b) {
    if (!isNum(a) || !isNum(b) || a.k === b.k) return [a, b];
    const make = [I, L, U, D][Math.max(RANK[a.k], RANK[b.k])];
    return [a, b].map((x) => (make === D ? D(num(x)) : make === I ? I(x.v) : make(big(x))));
  }
  truthy(v, line = this.where) {
    if (typeof v === 'boolean') return v;
    if (this.java) throw new CodeError('compile', `Incompatible types: ${isNum(v) ? 'a number' : 'this value'} cannot be converted to boolean.`, line);
    if (v === null || v === undefined) return false;
    if (isNum(v)) return Number(v.v) !== 0;
    if (!this.py) return true;
    return v.k === 's' || v.k === 'a' || v.k === 't' ? v.v.length > 0 : v.k === 'm' || v.k === 'h' ? v.v.size > 0 : true;
  }
  compareOp(op, a, b, line) {
    if (op === '==' || op === '!=') {
      let same;
      if (this.java && a?.k === 's' && b?.k === 's') same = a === b || a.literal && b.literal && a.v === b.v; // reference comparison, as in Java
      else if (this.java && ((isNum(a) && b === null) || (isNum(b) && a === null))) same = false;
      else if (a?.k === 'end' || b?.k === 'end') same = a?.k === 'end' && b?.k === 'end';
      else if (this.java && a && b && ['a', 'm', 'h'].includes(a.k)) same = a === b;
      else if (this.cpp && isNum(a) && isNum(b)) { const [x, y] = this.promote(a, b); same = x.v === y.v; } else same = deepEqual(a, b);
      return op === '==' ? Boolean(same) : !same;
    }
    const plain = (x) => isNum(x) || typeof x === 'boolean';
    const ok = plain(a) && plain(b) || (a && b && a.k === b.k && ['s', 'a', 't', 'o'].includes(a.k) && !(this.java) && (a.k !== 'o' || a.cls === 'pair'));
    if (!ok) {
      if (this.py) throw this.runtime(`TypeError: “${op}” does not work between ${this.typeName(a)} and ${this.typeName(b)}.`, line);
      throw this.java && (a === null || b === null) ? this.runtime('NullPointerException: null was used in a comparison.', line) : new CodeError('compile', `“${op}” does not work on these types.`, line);
    }
    const [x, y] = this.py ? [a, b] : this.promote(a, b);
    const c = compare(x, y);
    return op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0;
  }
  arith(op, a, b, line = this.where) {
    if (this.py) return this.pyArith(op, a, b, line);
    if (typeof a === 'boolean' && typeof b === 'boolean' && '&|^'.includes(op) && this.java) return op === '&' ? a && b : op === '|' ? a || b : a !== b;
    if (a?.k === 's' || b?.k === 's') {
      if (op === '+' && (this.java || [a, b].every((x) => x?.k === 's' || x?.k === 'c'))) return S(this.text(a) + this.text(b));
      throw new CodeError('compile', `“${op}” does not work on a string here.`, line);
    }
    if (this.cpp) { if (typeof a === 'boolean') a = I(Number(a)); if (typeof b === 'boolean') b = I(Number(b)); }
    if (a?.k === 'it' && isNum(b)) return { ...a, at: a.at + (op === '-' ? -num(b) : num(b)) };
    if (a?.k === 'it' && b?.k === 'it') return I(a.at - b.at);
    if (!isNum(a) || !isNum(b)) throw this.java && (a === null || b === null) ? this.runtime('NullPointerException: null was used as a number.', line) : new CodeError('compile', `“${op}” does not work on these types.`, line);
    if (op === '<<' || op === '>>') { const n = Number(big(b)); return a.k === 'l' || a.k === 'u' ? (a.k === 'l' ? L : U)(op === '<<' ? a.v << BigInt(n & 63) : a.v >> BigInt(n & 63)) : I(op === '<<' ? a.v << n : a.v >> n); }
    const [x, y] = this.promote(a, b);
    if (x.k === 'd') { const [p, q] = [x.v, y.v]; if ('&|^'.includes(op)) throw new CodeError('compile', `“${op}” does not work on a double.`, line); return D(op === '+' ? p + q : op === '-' ? p - q : op === '*' ? p * q : op === '/' ? p / q : p % q); }
    if ((op === '/' || op === '%') && !big(y)) throw this.runtime(this.java ? 'ArithmeticException: / by zero.' : 'Division by zero.', line);
    if (x.k === 'i' || x.k === 'c') {
      const [p, q] = [x.v, y.v];
      switch (op) { case '+': return I(p + q); case '-': return I(p - q); case '*': return I(Math.imul(p, q)); case '/': return I(Math.trunc(p / q)); case '%': return I(p % q); case '&': return I(p & q); case '|': return I(p | q); default: return I(p ^ q); }
    }
    const [p, q] = [x.v, y.v];
    const make = x.k === 'l' ? L : U;
    switch (op) { case '+': return make(p + q); case '-': return make(p - q); case '*': return make(p * q); case '/': return make(p / q); case '%': return make(p % q); case '&': return make(p & q); case '|': return make(p | q); default: return make(p ^ q); }
  }
  capped(v, line) { if (v > HUGE || v < -HUGE) throw new CodeError('limit', 'This number is too large for the built-in runner.', line); return v; }
  pyArith(op, a, b, line) {
    const bad = () => this.runtime(`TypeError: “${op}” does not work between ${this.typeName(a)} and ${this.typeName(b)}.`, line);
    if (op === '+' && a && b && a.k === b.k && ['s', 'a', 't'].includes(a.k)) {
      if (a.v.length + b.v.length > 500000) throw new CodeError('limit', 'This value grew too large for the built-in runner.', line);
      return { k: a.k, v: a.k === 's' ? a.v + b.v : [...a.v, ...b.v] };
    }
    if (op === '*' && [a, b].some((x) => ['s', 'a', 't'].includes(x?.k))) {
      const [seq, n] = ['s', 'a', 't'].includes(a?.k) ? [a, b] : [b, a];
      if (n?.k !== 'p') throw bad();
      const times = Math.max(0, Number(n.v));
      if (times * seq.v.length > 500000) throw new CodeError('limit', 'This list is too large for the built-in runner.', line);
      return { k: seq.k, v: seq.k === 's' ? seq.v.repeat(times) : Array.from({ length: times }, () => seq.v).flat() };
    }
    if (a?.k === 'h' && b?.k === 'h') { const h = H(); for (const [k, v] of a.v) if (op === '|' || (op === '&') === b.v.has(k)) h.v.set(k, v); if (op === '|') for (const [k, v] of b.v) h.v.set(k, v); return h; }
    const plain = (x) => isNum(x) || typeof x === 'boolean';
    if (!plain(a) || !plain(b)) throw bad();
    const float = a.k === 'd' || b.k === 'd';
    if (['/', '//', '%'].includes(op) && num(b) === 0) throw this.runtime('ZeroDivisionError: division by zero.', line);
    if (op === '/') return D(num(a) / num(b));
    if (float) {
      const [p, q] = [num(a), num(b)];
      switch (op) { case '+': return D(p + q); case '-': return D(p - q); case '*': return D(p * q); case '//': return D(Math.floor(p / q)); case '%': return D(p - q * Math.floor(p / q)); case '**': return D(p ** q); default: throw bad(); }
    }
    const [p, q] = [big(a), big(b)];
    const floor = () => { const d = p / q; return p % q !== 0n && (p < 0n) !== (q < 0n) ? d - 1n : d; };
    if ((op === '**' || op === '<<') && q > 5000n) throw new CodeError('limit', 'This number is too large for the built-in runner.', line);
    switch (op) { case '+': return P(p + q); case '-': return P(p - q); case '*': return P(this.capped(p * q, line)); case '//': return P(floor()); case '%': return P(p - q * floor()); case '**': return q < 0n ? D(Number(p) ** Number(q)) : P(this.capped(p ** q, line)); case '&': return P(p & q); case '|': return P(p | q); case '^': return P(p ^ q); case '<<': return P(p << q); default: return P(p >> q); }
  }

  // ---- element access
  pyIndex(obj, index, line) {
    if (index?.k !== 'p' && typeof index !== 'boolean') throw this.runtime(`TypeError: list indices must be integers, not ${this.typeName(index)}.`, line);
    let i = num(index);
    if (i < 0) i += obj.v.length;
    if (i < 0 || i >= obj.v.length) throw this.runtime(`IndexError: index ${num(index)} is out of range for length ${obj.v.length}.`, line);
    return i;
  }
  bounds(obj, i, line) {
    if (i >= 0 && i < obj.v.length) return;
    if (this.cpp && obj.k === 's' && i === obj.v.length) return; // s[s.size()] is '\0' by definition
    throw this.runtime(this.java ? `${obj.k === 's' ? 'StringIndexOutOfBoundsException' : 'ArrayIndexOutOfBoundsException'}: index ${i}, length ${obj.v.length}.`
      : `Index ${i} is out of bounds for size ${obj.v.length}. In real C++ this is undefined behaviour.`, line);
  }
  at(obj, i, line) { this.bounds(obj, i, line); return obj.k === 's' ? C(obj.v.charCodeAt(i) || 0) : obj.v[i]; }

  /** A place that can be read and written: { v, t }. */
  place(e, scope) {
    const { line } = e;
    if (e.x === 'Name') {
      const cell = scope.find(e.name);
      if (cell) return cell;
      if (this.py) throw this.runtime(`NameError: “${e.name}” has no value yet.`, line);
      return { v: this.eval(e, scope), t: null };
    }
    if (e.x === 'Deref') { const v = this.eval(e.a, scope); if (v?.k === 'ptr') return v.cell; return { v: this.eval(e, scope), t: null }; }
    if (e.x === 'Index') {
      const obj = this.cpp ? this.place(e.obj, scope).v : this.eval(e.obj, scope);
      const index = this.eval(e.index, scope);
      if (obj === null || obj === undefined) throw this.runtime(this.py ? 'TypeError: None cannot be indexed.' : 'NullPointerException: the array is null.', line);
      const machine = this;
      if (obj.k === 'm') {
        if (this.java) throw new CodeError('compile', 'A Java Map needs get() and put(), not [ ].', line);
        const key = this.cpp && obj.t ? this.coerce(index, obj.t.args[0], line) : index;
        return {
          t: this.cpp ? obj.t?.args[1] : null,
          get v() {
            const hit = lib.mapGet(obj, key);
            if (hit) return hit[1];
            if (!obj.fallback) throw machine.runtime(`KeyError: ${show(key, machine.lang)}.`, line);
            const fresh = obj.fallback();
            if (!obj.quiet) lib.mapPut(obj, key, fresh);
            return fresh;
          },
          set v(x) { lib.mapPut(obj, key, x); },
        };
      }
      if (!['a', 's', 't'].includes(obj.k)) throw new CodeError(this.py ? 'runtime' : 'compile', this.py ? `TypeError: ${this.typeName(obj)} cannot be indexed.` : 'This value cannot be indexed with [ ].', line);
      if (this.java && obj.k === 's') throw new CodeError('compile', 'Java reads a character with charAt(i), not [i].', line);
      if (!this.py && !isNum(index)) throw new CodeError('compile', 'An index must be an integer.', line);
      let i;
      if (this.py) i = this.pyIndex(obj, index, line);
      else { if (this.java && index.k === 'l') throw new CodeError('compile', 'Incompatible types: a long cannot be an array index.', line); i = Number(index.v); if (this.cpp && i > 2 ** 62) i = Number(BigInt.asIntN(64, big(index))); this.bounds(obj, i, line); }
      if (obj.k === 's') return { t: { n: 'char', dims: 0 }, get v() { return machine.py ? S(obj.v[i]) : C(obj.v.charCodeAt(i) || 0); }, set v(x) { if (machine.py) throw machine.runtime('TypeError: a str cannot be changed in place.', line); obj.v = obj.v.slice(0, i) + String.fromCharCode(num(x)) + obj.v.slice(i + 1); } };
      return { t: obj.t ?? null, get v() { return obj.v[i]; }, set v(x) { if (obj.k === 't') throw machine.runtime('TypeError: a tuple cannot be changed.', line); obj.v[i] = x; } };
    }
    if (e.x === 'Member') {
      let obj = this.eval(e.obj, scope);
      if (obj?.k === 'ptr') obj = obj.cell.v;
      if (obj === null || obj === undefined) throw this.runtime(this.py ? `AttributeError: None has no attribute “${e.name}”.` : this.java ? `NullPointerException: cannot read “${e.name}” because the object is null.` : `Null pointer: “${e.name}” was read through nullptr. A real program would crash here.`, e.line);
      const direct = e.obj.x === 'Deref' || e.obj.direct || (e.obj.x === 'Name' && scope.find(e.obj.name)?.t?.ptr === false);
      if (this.cpp && ['Node', 'TreeNode'].includes(obj.cls) && !e.arrow && !direct) throw new CodeError('compile', 'Use “->” to reach a member through a pointer.', e.line);
      if (obj.k !== 'o' || !(e.name in obj.f)) throw new CodeError(this.py ? 'runtime' : 'compile', `${this.py ? 'AttributeError: ' : ''}There is no member called “${e.name}” here.`, e.line);
      return { t: e.name === 'val' && !this.py ? { n: 'int', dims: 0 } : null, get v() { return obj.f[e.name]; }, set v(x) { obj.f[e.name] = x; } };
    }
    if (e.x === 'Npos') return { v: U(-1), t: null };
    if (e.x === 'Inc' && e.pre) { this.eval(e, scope); return this.place(e.target, scope); }
    if (e.x === 'Call' && this.cpp) { const v = this.eval(e, scope); return { v, t: null }; }
    return { v: this.eval(e, scope), t: null };
  }
  /** Python assignment, including unpacking. */
  bind(target, value, scope) {
    if (target.x === 'Tuple' || target.x === 'List') {
      const items = this.iterate(value, target.line);
      if (items.length !== target.items.length) throw this.runtime(`ValueError: ${items.length} values cannot be unpacked into ${target.items.length} names.`, target.line);
      target.items.forEach((t, i) => this.bind(t, items[i], scope));
    } else if (target.x === 'Name') {
      const outer = scope.outer?.has(target.name) ? scope.up.find(target.name) : null;
      const cell = outer ?? scope.vars.get(target.name);
      if (cell) cell.v = value; else scope.vars.set(target.name, { v: value });
    } else if (target.x === 'Slice') {
      const obj = this.eval(target.obj, scope);
      const [from, to] = this.sliceBounds(target, scope, obj.v.length);
      obj.v.splice(from, Math.max(0, to - from), ...this.iterate(value, target.line));
    } else if (target.x === 'Index') {
      const obj = this.eval(target.obj, scope);
      if (obj?.k === 'm') lib.mapPut(obj, this.eval(target.index, scope), value);
      else this.place(target, scope).v = value;
    } else this.place(target, scope).v = value;
  }
  sliceBounds(e, scope, n) {
    const read = (x, d) => { if (!x) return d; let i = num(this.eval(x, scope)); if (i < 0) i += n; return Math.min(Math.max(i, 0), n); };
    return [read(e.start, 0), read(e.stop, n)];
  }
  iterate(v, line) {
    if (v === null || v === undefined || isNum(v) || typeof v === 'boolean' || v.k === 'o') throw this.runtime(this.py ? `TypeError: ${this.typeName(v)} cannot be looped over.` : 'This value cannot be looped over.', line);
    if (v.k === 's') return [...v.v].map((c) => (this.py ? S(c) : C(c.charCodeAt(0))));
    if (v.k === 'm') return entries(v).map(([k, x]) => (this.py ? k : O('pair', { first: k, second: x })));
    if (v.k === 'h') return entries(v);
    return [...v.v];
  }

  // ---- expressions
  eval(e, scope) {
    const { line } = e;
    switch (e.x) {
      case 'Num': return e.kind === 'd' ? D(Number(e.v)) : e.kind === 'p' ? P(e.v) : e.kind === 'l' ? L(e.v) : this.literal(e);
      case 'Str': return { ...S(e.v), literal: true };
      case 'Chr': return C(e.v);
      case 'Bool': return e.v;
      case 'Null': return null;
      case 'Npos': return U(-1);
      case 'Name': return this.name(e, scope);
      case 'If': return this.eval(this.truthy(this.eval(e.cond, scope), line) ? e.a : e.b, scope);
      case 'Logic': {
        const a = this.eval(e.a, scope);
        const stop = e.op === '&&' ? !this.truthy(a, line) : this.truthy(a, line);
        if (this.py) return stop ? a : this.eval(e.b, scope);
        return stop ? e.op === '||' : this.truthy(this.eval(e.b, scope), line);
      }
      case 'Bin': {
        const a = this.eval(e.a, scope);
        const b = this.eval(e.b, scope);
        return ['==', '!=', '<', '>', '<=', '>='].includes(e.op) ? this.compareOp(e.op, a, b, line) : this.arith(e.op, a, b, line);
      }
      case 'Compare': {
        let a = this.eval(e.items[0], scope);
        for (let i = 0; i < e.ops.length; i++) {
          const b = this.eval(e.items[i + 1], scope);
          const op = e.ops[i];
          let ok;
          if (op === 'in' || op === 'not in') {
            const has = b?.k === 'm' || b?.k === 'h' ? b.v.has(keyOf(a)) : b?.k === 's' ? b.v.includes(a.v) : this.iterate(b, line).some((x) => deepEqual(a, x));
            ok = has === (op === 'in');
          } else if (op === 'is' || op === 'is not') ok = (a === b || (a !== null && b !== null && (isNum(a) || typeof a === 'boolean') && deepEqual(a, b))) === (op === 'is');
          else ok = this.compareOp(op, a, b, line);
          if (!ok) return false;
          a = b;
        }
        return true;
      }
      case 'Unary': {
        const a = this.eval(e.a, scope);
        if (e.op === '!') return !this.truthy(a, line);
        if (!isNum(a) && typeof a !== 'boolean') throw new CodeError(this.py ? 'runtime' : 'compile', `“${e.op}” does not work on this value.`, line);
        const zero = this.py ? P(0) : I(0);
        if (e.op === '~') return this.arith('-', this.arith('-', zero, a, line), this.py ? P(1) : I(1), line);
        return e.op === '-' ? this.arith('-', zero, a, line) : a;
      }
      case 'Assign': return this.assign(e, scope);
      case 'Inc': {
        const cell = this.place(e.target, scope);
        const before = cell.v;
        const after = this.arith(e.op, before, I(1), line);
        cell.v = before.k === 'c' ? C(after.v) : after;
        return e.pre ? cell.v : before;
      }
      case 'Index': return this.place(e, scope).v;
      case 'Member': return this.member(e, scope);
      case 'Call': return this.callExpr(e, scope);
      case 'Lambda': return F((args, at) => this.enter({ params: e.params, body: e.body, line }, args, scope, at ?? line, 'lambda'));
      case 'MethodRef': return F((args, at) => {
        if (e.obj.x === 'Name') { const fn = lib.javaFns[`${e.obj.name}.${e.name}`]; if (fn) return fn(this, args, at, {}); if (this.functions[e.name]) return this.invoke(e.name, args, at); }
        return this.method(args[0], e.name, args.slice(1), {}, line);
      });
      case 'Init': return { k: 'init', items: e.items.map((x) => this.eval(x, scope)) };
      case 'Cast': return this.coerce(this.eval(e.a, scope), e.type, line, true);
      case 'Convert': return this.coerce(this.eval(e.a, scope), e.type, line);
      case 'Construct': return this.construct(e, scope);
      case 'NewArray': return this.newArray(e.type, e.sizes.map((s) => Number(big(this.eval(s, scope)))), line);
      case 'Limit': return lib.cppConst[`${e.type.n === 'long' ? 'LLONG' : 'INT'}_${e.which === 'max' ? 'MAX' : 'MIN'}`];
      case 'Deref': {
        const v = this.eval(e.a, scope);
        if (v === null) throw this.runtime('Null pointer: nullptr was dereferenced. A real program would crash here.', line);
        if (v.k === 'it') return this.at(v.list, v.at, line);
        return v.k === 'ptr' ? v.cell.v : v;
      }
      case 'AddressOf': { const cell = this.place(e.a, scope); return ['Node', 'TreeNode'].includes(cell.v?.cls) ? cell.v : { k: 'ptr', cell }; }
      case 'List': return A(e.items.map((x) => this.eval(x, scope)));
      case 'Tuple': return T(e.items.map((x) => this.eval(x, scope)));
      case 'SetLit': { const h = H(); e.items.forEach((x) => { const v = this.eval(x, scope); h.v.set(keyOf(v), v); }); return h; }
      case 'Dict': { const d = M(); e.items.forEach(([k, v]) => lib.mapPut(d, this.eval(k, scope), this.eval(v, scope))); return d; }
      case 'Comp': return this.comprehension(e, scope);
      case 'Slice': {
        const obj = this.eval(e.obj, scope);
        if (!['a', 's', 't'].includes(obj?.k)) throw this.runtime(`TypeError: ${this.typeName(obj)} cannot be sliced.`, line);
        const by = e.step ? num(this.eval(e.step, scope)) : 1;
        const n = obj.v.length;
        let out;
        if (by === 1) { const [from, to] = this.sliceBounds(e, scope, n); out = obj.v.slice(from, Math.max(from, to)); } else {
          const at = (x, d) => { if (!x) return d; let i = num(this.eval(x, scope)); if (i < 0) i += n; return by < 0 ? Math.min(Math.max(i, -1), n - 1) : Math.min(Math.max(i, 0), n); };
          const list = [];
          for (let i = at(e.start, by < 0 ? n - 1 : 0), to = at(e.stop, by < 0 ? -1 : n); by < 0 ? i > to : i < to; i += by) list.push(obj.v[i]);
          out = obj.k === 's' ? list.join('') : list;
        }
        return { k: obj.k, v: out };
      }
      default: throw new CodeError('unsupported', 'The built-in runner does not support this expression.', line);
    }
  }
  literal(e) {
    const v = BigInt(e.v);
    if (v <= 2147483648n) return v === 2147483648n ? (this.java ? { k: 'i', v: -2147483648 } : L(v)) : I(Number(v));
    if (this.java) throw new CodeError('compile', `The number ${e.v} is too large for an int. Add L.`, e.line);
    return L(v);
  }
  name(e, scope) {
    const cell = scope.find(e.name);
    if (cell) {
      if (cell.v === undefined) throw new CodeError(this.java ? 'compile' : 'runtime', `“${e.name}” is used before it has a value.`, e.line);
      return cell.v;
    }
    if (this.cpp && lib.cppConst[e.name]) return lib.cppConst[e.name];
    if (this.functions[e.name]) return F((args, at) => this.invoke(e.name, args, at ?? e.line), e.name);
    const fn = this.py ? lib.pyFns[e.name] : this.cpp ? lib.cppFns[e.name] : null;
    if (fn) return F((args, at) => fn(this, args, at, {}), e.name);
    this.checkKnown(e.name, e.line);
    throw this.runtime(this.py ? `NameError: “${e.name}” has no value yet.` : `“${e.name}” cannot be used here.`, e.line);
  }
  assign(e, scope) {
    const { line } = e;
    if (this.py) {
      const cell = this.place(e.target, scope);
      const old = cell.v;
      const value = this.eval(e.value, scope);
      if (e.op === '+' && old?.k === 'a') { old.v.push(...this.iterate(value, line)); return old; }
      this.bind(e.target, this.pyArith(e.op, old, value, line), scope);
      return null;
    }
    // Java and C++17 differ on order, but no challenge depends on it.
    const cell = e.op || this.java ? this.place(e.target, scope) : null;
    if (!e.op) {
      const value = this.eval(e.value, scope);
      const target = cell ?? this.place(e.target, scope);
      const type = target.t;
      target.v = this.cpp && !type?.ptr ? copy(this.coerce(value, type, line)) : this.coerce(value, type, line);
      return target.v;
    }
    let right = this.eval(e.value, scope);
    if (this.cpp && e.op === '+' && cell.v?.k === 's' && isNum(right)) right = C(num(right) & 255); // string += int appends one character
    const value = this.arith(e.op, cell.v, right, line);
    cell.v = this.coerce(value, cell.t, line, true);
    return cell.v;
  }
  /** Real Python names that this runner lacks are its limit, not a mistake in the code. */
  checkKnown(name, line) {
    if (this.py && (this.imports?.has(name) || PY_BUILTINS.has(name))) throw new CodeError('unsupported', `The built-in runner does not know “${name}”.`, line);
  }
  member(e, scope) {
    if (e.obj.x === 'Name' && !scope.find(e.obj.name)) {
      const v = (this.java ? lib.javaStatics : this.py ? lib.pyStatics : {})[`${e.obj.name}.${e.name}`];
      if (v) return v;
      if (this.java || this.py) throw new CodeError('unsupported', `The built-in runner does not know ${e.obj.name}.${e.name}.`, e.line);
    }
    const obj = this.eval(e.obj, scope);
    if (this.java && obj?.k === 'a' && e.name === 'length') return I(obj.v.length);
    if (this.java && obj?.k === 's' && e.name === 'length') throw new CodeError('compile', 'A Java String needs length(), with brackets.', e.line);
    return this.place({ ...e, obj: { x: 'Value', v: obj, line: e.line, direct: e.obj.x === 'Deref' || (e.obj.x === 'Name' && scope.find(e.obj.name)?.t?.ptr === false) } }, scope).v;
  }
  callExpr(e, scope) {
    const { fn, line } = e;
    const values = () => e.args.map((a) => this.eval(a, scope));
    const kw = Object.fromEntries(Object.entries(e.kw ?? {}).map(([k, v]) => [k, this.eval(v, scope)]));
    if (fn.x === 'Name' && !scope.find(fn.name)) {
      const user = this.functions[fn.name];
      if (user) return this.invoke(fn.name, this.cpp ? e.args.map((a, i) => (user.params[i]?.type.ref ? { cell: this.place(a, scope) } : this.eval(a, scope))) : values(), line);
      if (this.cpp && fn.name === 'swap') { const [a, b] = e.args.map((x) => this.place(x, scope)); [a.v, b.v] = [b.v, a.v]; return null; }
      const table = this.py ? lib.pyFns : this.cpp ? lib.cppFns : {};
      if (Object.hasOwn(table, fn.name)) return this.guard(() => table[fn.name](this, values(), line, kw), fn.name, line);
      this.checkKnown(fn.name, line);
      if (this.py) throw this.runtime(`NameError: “${fn.name}” is not defined.`, line);
      throw new CodeError('unsupported', `The built-in runner does not know ${fn.name}().`, line);
    }
    if (fn.x === 'Member') {
      if (fn.obj.x === 'Name' && !scope.find(fn.obj.name)) {
        const full = `${fn.obj.name}.${fn.name}`;
        if (this.java && Object.hasOwn(lib.javaFns, full)) return this.guard(() => lib.javaFns[full](this, values(), line, kw), full, line);
        if (this.py && Object.hasOwn(lib.pyFns, full)) return this.guard(() => lib.pyFns[full](this, values(), line, kw), full, line);
        if (this.java || (this.py && !lib.pyFns[fn.obj.name])) throw new CodeError('unsupported', `The built-in runner does not know ${full}().`, line);
      }
      const receiver = this.cpp ? this.place(fn.obj, scope).v : this.eval(fn.obj, scope);
      return this.method(receiver, fn.name, values(), kw, line);
    }
    return this.call(this.eval(fn, scope), values(), line);
  }
  method(r, name, args, kw, line) {
    if (r === null || r === undefined) throw this.runtime(this.py ? `AttributeError: None has no method “${name}”.` : 'NullPointerException: a method was called on null.', line);
    const table = this.methods[isNum(r) || typeof r === 'boolean' ? 'n' : r.k] ?? {};
    if (!Object.hasOwn(table, name)) throw new CodeError('unsupported', `The built-in runner does not know the method ${name}().`, line);
    return this.guard(() => table[name](this, r, args, line, kw), name, line);
  }
  /** A library call given the wrong kind of value fails inside JavaScript. Report it as a type problem. */
  guard(run, name, line) {
    try { return run(); } catch (error) {
      if (error instanceof CodeError) { error.line ??= line; throw error; }
      if (error instanceof RangeError) throw error;
      throw new CodeError(this.py ? 'runtime' : 'compile', `${name}() was given the wrong kind of value.`, line);
    }
  }
  construct(e, scope) {
    const { type, line } = e;
    const a = e.args.map((x) => this.eval(x, scope));
    if (type.n === 'TreeNode') return O('TreeNode', { val: a[0] ?? I(0), left: a[1] ?? null, right: a[2] ?? null });
    if (type.n === 'Node') return O('Node', { val: a[0] ?? I(0), next: a[1] ?? null });
    if (type.n === 'greater') return F(([x, y]) => compare(x, y) > 0);
    if (type.n === 'less') return F(([x, y]) => compare(x, y) < 0);
    if (type.n === 'StringBuilder') return S(a[0]?.k === 's' ? a[0].v : '');
    if (type.n === 'string' || type.n === 'String') {
      if (a[0]?.k === 'it') return S(a[0].list.v.slice(a[0].at, a[1].at));
      if (a.length === 2) return S(String.fromCharCode(num(a[1])).repeat(num(a[0])));
      return S(a[0]?.k === 'a' ? a[0].v.map((c) => String.fromCharCode(c.v)).join('') : a[0]?.v ?? '');
    }
    if (INTS.has(type.n) || LONGS.has(type.n) || FLOATS.has(type.n) || CHARS.has(type.n) || BOOLS.has(type.n) || type.n === 'size_t') return a.length ? this.coerce(a[0], type, line, true) : this.zero(type);
    const out = this.container(type);
    if (out.heap) { const by = a.find((x) => x?.k === 'f'); if (by) out.by = by; const from = a.find((x) => x?.k === 'a'); if (from) { out.v = [...from.v]; this.settle(out, line); } return out; }
    if (out.k === 'h' && a.length) (a[0].k === 'it' ? this.iterate({ k: a[0].list.k, v: a[0].list.v.slice(a[0].at, a[1].at) }, line) : this.iterate(a[0], line)).forEach((x) => out.v.set(keyOf(x), x));
    else if (out.k === 'a' && a[0]?.k === 'it') out.v = a[0].list.v.slice(a[0].at, a[1].at).map(copy);
    else if (out.k === 'a' && a[0]?.k === 'h') out.v = entries(a[0]);
    else if (out.k === 'a' && a[0]?.k === 'a') out.v = a[0].v.map((x) => (this.cpp ? copy(x) : x));
    else if (out.k === 'a' && a.length && this.cpp) {
      const n = num(a[0]);
      if (n < 0 || n > 200000) throw this.runtime(`A vector cannot have size ${n}.`, line);
      out.v = Array.from({ length: n }, () => (a.length > 1 ? this.copyIn(a[1], out.t) : this.zero(out.t)));
    }
    return out;
  }
  newArray(type, sizes, line) {
    const [n, ...rest] = sizes;
    if (n < 0) throw this.runtime(`NegativeArraySizeException: ${n}.`, line);
    if (n > 200000) throw new CodeError('limit', 'This array is too large for the built-in runner.', line);
    const inner = elem(type);
    return { ...A(Array.from({ length: n }, () => (rest.length ? this.newArray(inner, rest, line) : this.zero(inner)))), t: inner };
  }
  comprehension(e, scope) {
    const out = e.kind === 'dict' ? M() : e.kind === 'set' ? H() : A([]);
    const inner = new Scope(scope);
    const run = (i) => {
      if (i === e.clauses.length) {
        const v = this.eval(e.value, inner);
        if (e.kind === 'dict') lib.mapPut(out, this.eval(e.key, inner), v); else if (e.kind === 'set') out.v.set(keyOf(v), v); else out.v.push(v);
        return;
      }
      const c = e.clauses[i];
      if (c.cond) { if (this.truthy(this.eval(c.cond, inner))) run(i + 1); return; }
      for (const x of this.iterate(this.eval(c.iter, inner), e.line)) { if (++this.steps > this.maxSteps) this.step(e.line, scope); this.bind(c.target, x, inner); run(i + 1); }
    };
    run(0);
    return out;
  }

  // ---- statements
  exec(s, scope) {
    const { line } = s;
    switch (s.s) {
      case 'Block': {
        const inner = this.py || s.flat ? scope : new Scope(scope);
        for (const child of s.body) { const out = this.exec(child, inner); if (out) return out; }
        return null;
      }
      case 'Expr': this.step(line, scope); this.eval(s.e, scope); return null;
      case 'Assign': { this.step(line, scope); const v = this.eval(s.value, scope); s.targets.forEach((t) => this.bind(t, v, scope)); return null; }
      case 'Var': this.step(line, scope); s.vars.forEach((v) => this.declare(v, scope)); return null;
      case 'Return': { this.step(line, scope); return { type: 'return', v: s.value ? this.eval(s.value, scope) : undefined, line }; }
      case 'Break': this.step(line, scope); return { type: 'break' };
      case 'Continue': this.step(line, scope); return { type: 'continue' };
      case 'If': this.step(line, scope); if (this.truthy(this.eval(s.cond, scope), line)) return this.exec(s.then, scope); return s.other ? this.exec(s.other, scope) : null;
      case 'While':
        for (;;) {
          this.step(line, scope);
          if (!this.truthy(this.eval(s.cond, scope), line)) return null;
          const out = this.exec(s.body, scope);
          if (out?.type === 'break') return null;
          if (out?.type === 'return') return out;
        }
      case 'DoWhile':
        for (;;) {
          const out = this.exec(s.body, scope);
          if (out?.type === 'break') return null;
          if (out?.type === 'return') return out;
          this.step(line, scope);
          if (!this.truthy(this.eval(s.cond, scope), line)) return null;
        }
      case 'For': {
        const outer = new Scope(scope);
        if (s.init) (s.init.s === 'Var' ? s.init.vars.forEach((v) => this.declare(v, outer)) : s.init.s === 'Expr' ? this.eval(s.init.e, outer) : s.init.body.forEach((x) => this.eval(x.e, outer)));
        for (;;) {
          this.step(line, outer);
          if (s.cond && !this.truthy(this.eval(s.cond, outer), line)) return null;
          const out = this.exec(s.body, outer);
          if (out?.type === 'break') return null;
          if (out?.type === 'return') return out;
          this.where = line;
          s.step.forEach((x) => this.eval(x, outer));
        }
      }
      case 'ForEach': return this.forEach(s, scope);
      case 'Bindings': {
        this.step(line, scope);
        const v = this.eval(s.init, scope);
        const parts = v?.cls === 'pair' ? [v.f.first, v.f.second] : v?.k === 'a' ? v.v : null;
        if (parts?.length !== s.names.length) throw new CodeError('compile', `This value cannot be split into ${s.names.length} names.`, line);
        s.names.forEach((name, i) => scope.vars.set(name, { v: copy(parts[i]), t: null }));
        return null;
      }
      case 'Def': scope.vars.set(s.name, { v: F((args, at) => this.enter(s, args, scope, at ?? line, s.name), s.name) }); return null;
      case 'Scope': (scope.outer ??= new Set()); s.names.forEach((n) => scope.outer.add(n)); return null;
      default: throw new CodeError('unsupported', 'The built-in runner does not support this statement.', line);
    }
  }
  forEach(s, scope) {
    const { line } = s;
    this.step(line, scope);
    const list = this.cpp ? this.place(s.iter, scope).v : this.eval(s.iter, scope);
    const items = this.iterate(list, line);
    let first = true;
    for (let i = 0; i < items.length; i++) {
      if (!first) this.step(line, scope);
      first = false;
      const inner = this.py ? scope : new Scope(scope);
      if (this.py) this.bind(s.target, items[i], scope);
      else if (s.target.s === 'Bindings') ['first', 'second'].forEach((f, n) => inner.vars.set(s.target.names[n], { v: items[i].f[f], t: null }));
      else {
        const { name, type } = s.target.vars[0];
        const cell = type.ref && list.k === 'a' ? { t: list.t, get v() { return list.v[i]; }, set v(x) { list.v[i] = x; } } : { v: this.coerce(this.cpp ? copy(items[i]) : items[i], type, line), t: type };
        inner.vars.set(name, cell);
      }
      const out = this.exec(s.body, inner);
      if (out?.type === 'break') return null;
      if (out?.type === 'return') return out;
    }
    return null;
  }
  declare(v, scope) {
    const { type, line } = v;
    if (v.sizes && this.cpp) {
      const init = v.init ? this.eval(v.init, scope).items : [];
      const sizes = v.sizes.map((x) => (x ? num(this.eval(x, scope)) : init.length));
      const arr = this.newArray(type, sizes, line);
      init.forEach((x, i) => { arr.v[i] = this.coerce(x, arr.t, line); });
      scope.vars.set(v.name, { v: arr, t: type });
      return;
    }
    if (type.ref && v.init) { scope.vars.set(v.name, this.place(v.init, scope)); return; }
    let value;
    if (v.init) { value = this.coerce(this.eval(v.init, scope), type, line); if (this.cpp && !type.ptr) value = copy(value); }
    else if (this.cpp && (type.args.length || ['string', 'Node', 'TreeNode'].includes(type.n)) && !type.ptr) value = this.zero(type);
    scope.vars.set(v.name, { v: value, t: isDigits(type) || type.ptr || type.dims ? type : null });
  }
}
const baseEval = Machine.prototype.eval;
/** member() hands an already computed object back through place(), so that it is evaluated only once. */
Machine.prototype.eval = function evaluate(e, scope) { return e.x === 'Value' ? e.v : baseEval.call(this, e, scope); };

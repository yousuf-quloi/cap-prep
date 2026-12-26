import { CodeError } from './values.js';

/** Parser for the Python subset used by the challenges. Same tree as parse-c.js, plus a few Python-only nodes. */
const OPS = ['**=', '//=', '<<=', '>>=', '->', '**', '//', '<<', '>>', '<=', '>=', '==', '!=', ':=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', ...'+-*/%=<>&|^~:,.()[]{};'];
const KEYWORDS = new Set(['def', 'if', 'elif', 'else', 'while', 'for', 'in', 'not', 'and', 'or', 'is', 'return', 'break', 'continue', 'pass', 'lambda', 'None', 'True', 'False', 'import', 'from', 'class', 'global', 'nonlocal', 'try', 'except', 'raise', 'with', 'yield', 'del', 'assert']);
const ESC = { n: '\n', t: '\t', '\\': '\\', "'": "'", '"': '"' };

function lex(code) {
  const out = [];
  const indents = [0];
  let depth = 0;
  code.split('\n').forEach((raw, index) => {
    const line = index + 1;
    const text = raw.replace(/\s+$/, '');
    let i = 0;
    if (!depth) {
      const lead = /^[ \t]*/.exec(text)[0];
      const rest = text.slice(lead.length);
      if (!rest || rest.startsWith('#')) return;
      if (lead.includes('\t') && lead.includes(' ')) throw new CodeError('compile', 'TabError: this line mixes tabs and spaces.', line);
      const width = lead.replace(/\t/g, '    ').length;
      if (width > indents.at(-1)) { indents.push(width); out.push({ t: 'indent', v: 'indent', line }); }
      while (width < indents.at(-1)) { indents.pop(); out.push({ t: 'dedent', v: 'dedent', line }); }
      if (width !== indents.at(-1)) throw new CodeError('compile', 'IndentationError: this line does not match any outer indentation level.', line);
      i = lead.length;
    }
    while (i < text.length) {
      const ch = text[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '#') break;
      const rest = text.slice(i);
      let m;
      if ((m = /^[A-Za-z_]\w*/.exec(rest)) && !/^[fFrRbB]["']/.test(rest)) { out.push({ t: 'id', v: m[0], line }); i += m[0].length; continue; }
      if ((m = /^(0[xX][\da-fA-F]+|0[bB][01]+|\d[\d_]*(\.\d*)?([eE][+-]?\d+)?|\.\d+)/.exec(rest))) {
        out.push({ t: 'num', v: m[0].replace(/_/g, ''), kind: !/^0[xXbB]/.test(m[0]) && /[.eE]/.test(m[0]) ? 'd' : 'p', line }); i += m[0].length; continue;
      }
      if (ch === '"' || ch === "'") {
        if (rest.startsWith(ch.repeat(3))) throw new CodeError('unsupported', 'The built-in runner does not support triple-quoted strings.', line);
        let s = '';
        i++;
        while (text[i] !== ch) {
          if (i >= text.length) throw new CodeError('compile', 'SyntaxError: this string is never closed.', line);
          if (text[i] === '\\') { s += ESC[text[i + 1]] ?? `\\${text[i + 1]}`; i += 2; } else s += text[i++];
        }
        i++;
        out.push({ t: 'str', v: s, line });
        continue;
      }
      if (/^[fFrRbB]["']/.test(rest)) throw new CodeError('unsupported', 'The built-in runner does not support f-strings.', line);
      if (ch === '\\' && i === text.length - 1) throw new CodeError('unsupported', 'Use brackets instead of “\\” to continue a line here.', line);
      if (ch === '!' && text[i + 1] !== '=') throw new CodeError('compile', 'SyntaxError: Python uses “not”, not “!”.', line);
      if (rest.startsWith('&&') || rest.startsWith('||')) throw new CodeError('compile', `SyntaxError: Python uses “${ch === '&' ? 'and' : 'or'}” here.`, line);
      const op = OPS.find((o) => text.startsWith(o, i));
      if (!op) throw new CodeError('compile', `SyntaxError: unexpected character “${ch}”.`, line);
      if ('([{'.includes(op)) depth++;
      if (')]}'.includes(op)) depth = Math.max(0, depth - 1);
      out.push({ t: 'op', v: op, line });
      i += op.length;
    }
    if (!depth) out.push({ t: 'nl', v: 'end of line', line });
  });
  const line = out.at(-1)?.line ?? 1;
  if (depth) throw new CodeError('compile', 'SyntaxError: a bracket is never closed.', line);
  while (indents.length > 1) { indents.pop(); out.push({ t: 'dedent', v: 'dedent', line }); }
  out.push({ t: 'end', v: 'end of code', line });
  return out;
}

export function parsePy(code) {
  const toks = lex(code);
  let p = 0;
  const imports = new Set();
  const peek = (n = 0) => toks[Math.min(p + n, toks.length - 1)];
  const is = (v, n = 0) => peek(n).v === v && ['op', 'id'].includes(peek(n).t);
  const accept = (v) => (is(v) ? toks[p++] : null);
  const fail = (message, line = peek().line) => { throw new CodeError('compile', `SyntaxError: ${message}`, line); };
  const expect = (v) => (is(v) ? toks[p++] : fail(peek().t === 'nl' ? `expected “${v}” at the end of this line.` : `expected “${v}” before “${peek().v}”.`));
  const ident = () => (peek().t === 'id' && !KEYWORDS.has(peek().v) ? toks[p++].v : fail(`expected a name, found “${peek().v}”.`));

  // ---- expressions
  function expr() {
    if (is('lambda')) {
      const { line } = toks[p++];
      const params = [];
      while (!accept(':')) { params.push({ name: ident() }); if (!accept(',') && !is(':')) expect(':'); }
      return { x: 'Lambda', params, body: { s: 'Return', value: expr(), line }, line };
    }
    const a = or();
    if (!is('if')) return a;
    const { line } = toks[p++];
    const cond = or();
    expect('else');
    return { x: 'If', cond, a, b: expr(), line };
  }
  const logic = (word, op, next) => () => { let a = next(); while (is(word)) { const { line } = toks[p++]; a = { x: 'Logic', op, a, b: next(), line }; } return a; };
  function not() { if (is('not')) { const { line } = toks[p++]; return { x: 'Unary', op: '!', a: not(), line }; } return comparison(); }
  const and = logic('and', '&&', not);
  const or = logic('or', '||', and);
  function comparison() {
    const first = bitor();
    const ops = [];
    const items = [first];
    const { line } = peek();
    for (;;) {
      if (peek().t === 'op' && ['<', '>', '<=', '>=', '==', '!='].includes(peek().v)) ops.push(toks[p++].v);
      else if (accept('in')) ops.push('in');
      else if (is('not') && is('in', 1)) { p += 2; ops.push('not in'); }
      else if (accept('is')) ops.push(accept('not') ? 'is not' : 'is');
      else break;
      items.push(bitor());
    }
    return ops.length ? { x: 'Compare', ops, items, line } : first;
  }
  const left = (list, next) => () => { let a = next(); while (peek().t === 'op' && list.includes(peek().v)) { const { v, line } = toks[p++]; a = { x: 'Bin', op: v, a, b: next(), line }; } return a; };
  function unary() {
    const { v, line, t } = peek();
    if (t === 'op' && ['-', '+', '~'].includes(v)) { p++; return { x: 'Unary', op: v, a: unary(), line }; }
    const base = postfix();
    if (accept('**')) return { x: 'Bin', op: '**', a: base, b: unary(), line };
    return base;
  }
  const mul = left(['*', '/', '//', '%'], unary);
  const add = left(['+', '-'], mul);
  const shift = left(['<<', '>>'], add);
  const bitand = left(['&'], shift);
  const bitxor = left(['^'], bitand);
  const bitor = left(['|'], bitxor);

  function postfix() {
    let node = atom();
    for (;;) {
      const { line } = peek();
      if (accept('(')) {
        const args = [];
        const kw = {};
        while (!accept(')')) {
          if (peek().t === 'id' && is('=', 1)) { const name = ident(); p++; kw[name] = expr(); } else {
            const value = expr();
            args.push(is('for') ? comp(value, 'list', line) : value);
          }
          if (!accept(',') && !is(')')) expect(')');
        }
        node = { x: 'Call', fn: node, args, kw, line };
      } else if (accept('[')) {
        const part = () => (is(':') || is(']') ? null : expr());
        const start = part();
        if (accept(':')) { const stop = part(); const step = accept(':') ? part() : null; expect(']'); node = { x: 'Slice', obj: node, start, stop, step, line }; }
        else {
          if (!start) fail('an index is missing.');
          const items = [start];
          while (accept(',')) items.push(expr());
          expect(']');
          node = { x: 'Index', obj: node, index: items.length > 1 ? { x: 'Tuple', items, line } : start, line };
        }
      } else if (accept('.')) node = { x: 'Member', obj: node, name: ident(), line };
      else return node;
    }
  }
  function comp(value, kind, line, key) {
    const clauses = [];
    while (is('for') || is('if')) {
      if (accept('for')) { const target = targets(); expect('in'); clauses.push({ target, iter: or() }); } else { p++; clauses.push({ cond: or() }); }
    }
    return { x: 'Comp', kind, value, key, clauses, line };
  }
  function atom() {
    const tok = peek();
    const { line } = tok;
    if (tok.t === 'num') { p++; return { x: 'Num', kind: tok.kind, v: tok.v, line }; }
    if (tok.t === 'str') { p++; let { v } = tok; while (peek().t === 'str') v += toks[p++].v; return { x: 'Str', v, line }; }
    if (accept('(')) {
      if (accept(')')) return { x: 'Tuple', items: [], line };
      const first = expr();
      if (is('for')) { const c = comp(first, 'list', line); expect(')'); return c; }
      if (!is(',')) { expect(')'); return first; }
      const items = [first];
      while (accept(',')) if (!is(')')) items.push(expr());
      expect(')');
      return { x: 'Tuple', items, line };
    }
    if (accept('[')) {
      if (accept(']')) return { x: 'List', items: [], line };
      const first = expr();
      if (is('for')) { const c = comp(first, 'list', line); expect(']'); return c; }
      const items = [first];
      while (accept(',')) if (!is(']')) items.push(expr());
      expect(']');
      return { x: 'List', items, line };
    }
    if (accept('{')) {
      if (accept('}')) return { x: 'Dict', items: [], line };
      const first = expr();
      if (accept(':')) {
        const value = expr();
        if (is('for')) { const c = comp(value, 'dict', line, first); expect('}'); return c; }
        const items = [[first, value]];
        while (accept(',')) if (!is('}')) { const k = expr(); expect(':'); items.push([k, expr()]); }
        expect('}');
        return { x: 'Dict', items, line };
      }
      if (is('for')) { const c = comp(first, 'set', line); expect('}'); return c; }
      const items = [first];
      while (accept(',')) if (!is('}')) items.push(expr());
      expect('}');
      return { x: 'SetLit', items, line };
    }
    if (tok.t === 'id') {
      if (tok.v === 'True' || tok.v === 'False') { p++; return { x: 'Bool', v: tok.v === 'True', line }; }
      if (accept('None')) return { x: 'Null', line };
      if (!KEYWORDS.has(tok.v)) { p++; return { x: 'Name', name: tok.v, line }; }
    }
    return fail(['nl', 'indent', 'dedent', 'end'].includes(tok.t) ? 'this line is not complete.' : `unexpected “${tok.v}”.`);
  }
  function tupleOr(next) {
    const { line } = peek();
    const first = next();
    if (!is(',')) return first;
    const items = [first];
    while (accept(',')) if (!['nl', 'end'].includes(peek().t) && !is('=') && !is('in')) items.push(next());
    return { x: 'Tuple', items, line };
  }
  const targets = () => tupleOr(postfix);
  const exprs = () => tupleOr(expr);

  // ---- statements
  function suite() {
    if (!is(':')) fail(peek().t === 'nl' ? 'expected “:” at the end of this line.' : `expected “:” before “${peek().v}”.`);
    p++;
    if (peek().t !== 'nl') { const body = simple(); return { s: 'Block', body, line: body[0].line }; }
    const { line } = toks[p++];
    if (peek().t !== 'indent') throw new CodeError('compile', 'IndentationError: expected an indented block after this line.', line);
    p++;
    const body = [];
    while (peek().t !== 'dedent') body.push(...statement());
    p++;
    return { s: 'Block', body, line: body[0]?.line ?? line };
  }
  function simple() {
    const list = [small()];
    while (accept(';')) if (peek().t !== 'nl') list.push(small());
    if (peek().t !== 'nl') fail(`unexpected “${peek().v}”.`);
    p++;
    return list;
  }
  function small() {
    const { line } = peek();
    if (accept('return')) return { s: 'Return', value: peek().t === 'nl' ? null : exprs(), line };
    if (accept('break')) return { s: 'Break', line };
    if (accept('continue')) return { s: 'Continue', line };
    if (accept('pass')) return { s: 'Block', body: [], line };
    if (is('nonlocal') || is('global')) { const kind = toks[p++].v; const names = [ident()]; while (accept(',')) names.push(ident()); return { s: 'Scope', kind, names, line }; }
    if (is('import') || is('from')) { while (peek().t !== 'nl') imports.add(toks[p++].v); return { s: 'Block', body: [], line }; }
    if (['try', 'raise', 'with', 'yield', 'del', 'assert', 'class'].includes(peek().v)) throw new CodeError('unsupported', `The built-in runner does not support “${peek().v}”.`, line);
    const first = exprs();
    if (is('=')) {
      const chain = [first];
      while (accept('=')) chain.push(exprs());
      const value = chain.pop();
      chain.forEach((t) => { if (!['Name', 'Index', 'Member', 'Tuple', 'List', 'Slice'].includes(t.x)) fail('cannot assign to this expression.', line); });
      return { s: 'Assign', targets: chain, value, line };
    }
    if (peek().t === 'op' && /^(\*\*|\/\/|<<|>>|[+\-*/%&|^])=$/.test(peek().v)) { const op = toks[p++].v.slice(0, -1); return { s: 'Expr', e: { x: 'Assign', op, target: first, value: exprs(), line }, line }; }
    if (accept(':')) { expr(); if (accept('=')) return { s: 'Assign', targets: [first], value: exprs(), line }; return { s: 'Block', body: [], line }; }
    return { s: 'Expr', e: first, line };
  }
  /** Conditions: a single “=” is the classic slip, so name it. */
  function condition() { const c = expr(); if (is('=')) fail('a condition needs “==”, not “=”.'); return c; }
  function ifTail(line) {
    const cond = condition();
    const then = suite();
    let other = null;
    if (is('elif')) { const at = toks[p++].line; other = ifTail(at); } else if (accept('else')) other = suite();
    return { s: 'If', cond, then, other, line };
  }
  function def() {
    const { line } = toks[p++];
    const name = ident();
    expect('(');
    const params = [];
    while (!accept(')')) {
      const q = { name: ident() };
      if (accept(':')) expr();
      if (accept('=')) q.init = expr();
      params.push(q);
      if (!accept(',') && !is(')')) expect(')');
    }
    if (accept('->')) expr();
    return { s: 'Def', name, params, body: suite(), line };
  }
  function statement() {
    const { line, t } = peek();
    if (t === 'indent') throw new CodeError('compile', 'IndentationError: unexpected indent.', line);
    if (is('def')) return [def()];
    if (accept('if')) return [ifTail(line)];
    if (accept('while')) { const cond = condition(); return [{ s: 'While', cond, body: suite(), line }]; }
    if (accept('for')) { const target = targets(); expect('in'); const iter = exprs(); return [{ s: 'ForEach', target, iter, body: suite(), line }]; }
    if (is('else') || is('elif')) fail(`“${peek().v}” has no matching “if”.`);
    return simple();
  }
  const functions = Object.create(null);
  while (peek().t !== 'end') for (const s of statement()) {
    if (s.s === 'Def') functions[s.name] = s;
    else if (!(s.s === 'Block' && !s.body.length)) throw new CodeError('unsupported', 'The built-in runner only runs code inside functions.', s.line);
  }
  return { functions, imports };
}

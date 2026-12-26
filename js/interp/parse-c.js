import { CodeError } from './values.js';

/** Parser for the C++ and Java subset used by the challenges. Both produce the same tree. */
const OPS = ['<<=', '->', '::', '++', '--', '&&', '||', '<=', '>=', '==', '!=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', ...'+-*/%=<>!&|^~?:;,.(){}[]'];
const TYPES = new Set(['int', 'short', 'long', 'float', 'double', 'bool', 'boolean', 'char', 'void', 'string', 'String', 'auto', 'var', 'size_t', 'unsigned', 'signed',
  'vector', 'array', 'unordered_map', 'map', 'unordered_set', 'set', 'pair', 'stack', 'queue', 'deque', 'greater', 'less', 'function',
  'List', 'ArrayList', 'LinkedList', 'Map', 'HashMap', 'TreeMap', 'LinkedHashMap', 'Set', 'HashSet', 'TreeSet', 'LinkedHashSet', 'Deque', 'ArrayDeque', 'Stack', 'Queue',
  'Integer', 'Character', 'Long', 'Double', 'Boolean', 'StringBuilder', 'Node', 'TreeNode', 'Object', 'PriorityQueue', 'priority_queue']);
const KEYWORDS = new Set(['if', 'else', 'while', 'for', 'do', 'return', 'break', 'continue', 'new', 'class', 'struct', 'switch', 'case', 'try', 'catch', 'throw', 'const', 'final', 'static', 'public', 'private', 'protected']);
const ESC = { n: '\n', t: '\t', r: '\r', 0: '\0', '\\': '\\', "'": "'", '"': '"' };

function lex(code) {
  const out = [];
  let i = 0;
  let line = 1;
  const push = (t, v, from) => out.push({ t, v, line, end: i, start: from });
  while (i < code.length) {
    const ch = code[i];
    const from = i;
    if (ch === '\n') { line++; i++; continue; }
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '#' || code.startsWith('//', i)) { while (i < code.length && code[i] !== '\n') i++; continue; }
    if (code.startsWith('/*', i)) {
      const end = code.indexOf('*/', i + 2);
      if (end < 0) throw new CodeError('compile', 'This comment is never closed.', line);
      line += code.slice(i, end).split('\n').length - 1; i = end + 2; continue;
    }
    if (/[A-Za-z_$]/.test(ch)) { while (/[\w$]/.test(code[i] ?? '')) i++; push('id', code.slice(from, i), from); continue; }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(code[i + 1] ?? ''))) {
      const m = /^(0[xX][\da-fA-F]+|\d+(\.\d*)?([eE][+-]?\d+)?|\.\d+)([lLuUfFdD]*)/.exec(code.slice(i));
      i += m[0].length;
      const text = m[1];
      const isFloat = !/^0x/i.test(text) && (/[.eE]/.test(text) || /[fFdD]/.test(m[4]));
      out.push({ t: 'num', v: text, kind: isFloat ? 'd' : /l/i.test(m[4]) ? 'l' : 'i', line, start: from, end: i });
      continue;
    }
    if (ch === '"' || ch === "'") {
      let s = '';
      i++;
      while (code[i] !== ch) {
        if (i >= code.length || code[i] === '\n') throw new CodeError('compile', `This ${ch === '"' ? 'string' : 'character'} is never closed.`, line);
        if (code[i] === '\\') { s += ESC[code[i + 1]] ?? code[i + 1]; i += 2; } else s += code[i++];
      }
      i++;
      push(ch === '"' ? 'str' : 'chr', s, from);
      continue;
    }
    const op = OPS.find((o) => code.startsWith(o, i));
    if (!op) throw new CodeError('compile', `Unexpected character “${ch}”.`, line);
    i += op.length;
    push('op', op, from);
  }
  push('end', 'end of code', i);
  return out;
}

export function parseC(code, lang) {
  const java = lang === 'java';
  let toks = lex(code).filter((t, i, all) => !(t.v === 'std' && all[i + 1]?.v === '::') && !(t.v === '::' && all[i - 1]?.v === 'std'));
  let p = 0;
  const peek = (n = 0) => toks[Math.min(p + n, toks.length - 1)];
  const is = (v, n = 0) => peek(n).v === v && ['op', 'id'].includes(peek(n).t);
  const accept = (v) => (is(v) ? toks[p++] : null);
  const fail = (message, line = peek().line) => { throw new CodeError('compile', message, line); };
  function expect(v) {
    if (is(v)) return toks[p++];
    // A missing ; or ) is reported on the line where it belongs.
    const before = toks[p - 1] ?? peek();
    return fail(`Expected “${v}” ${before.line !== peek().line ? `at the end of this line` : `before “${peek().v}”`}.`, before.line);
  }
  const ident = () => (peek().t === 'id' && !KEYWORDS.has(peek().v) ? toks[p++].v : fail(`Expected a name, found “${peek().v}”.`));

  function tryType() {
    const from = p;
    while (['const', 'final', 'static'].includes(peek().v)) p++;
    let n = peek().v;
    if (peek().t !== 'id' || !TYPES.has(n)) { p = from; return null; }
    p++;
    if (n === 'unsigned' || n === 'signed') { const u = n === 'unsigned'; while (['int', 'long'].includes(peek().v)) p++; n = u ? 'size_t' : 'int'; }
    if (n === 'long') { while (['long', 'int'].includes(peek().v)) p++; }
    const args = [];
    if (is('<')) {
      p++;
      while (!is('>')) {
        const arg = peek().t === 'num' ? { n: toks[p++].v, dims: 0 } : tryType();
        if (!arg) { p = from; return null; }
        args.push(arg);
        if (!accept(',') && !is('>')) { p = from; return null; }
      }
      p++;
    }
    accept('const');
    const type = { n, args, dims: 0, ref: false, ptr: false };
    while (is('*') && !java) { p++; type.ptr = true; accept('const'); }
    while (is('[') && is(']', 1)) { p += 2; type.dims++; }
    if (!java && (is('&') || is('&&'))) { p++; type.ref = true; }
    return type;
  }
  /** Is this the start of a declaration? */
  function declares() {
    const from = p;
    const type = tryType();
    const yes = type && ((peek().t === 'id' && !KEYWORDS.has(peek().v)) || (type.n === 'auto' && is('[')));
    p = from;
    return Boolean(yes);
  }

  // ---- expressions
  const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=']);
  function expr() {
    if (java && isLambda()) return lambdaJ();
    const left = ternary();
    if (peek().t === 'op' && ASSIGN.has(peek().v)) {
      const { v: op, line } = toks[p++];
      if (!['Name', 'Index', 'Member', 'Deref', 'Call'].includes(left.x)) fail('The left side of this assignment cannot be changed.', line);
      return { x: 'Assign', op: op.slice(0, -1), target: left, value: is('{') ? braces() : expr(), line };
    }
    return left;
  }
  function ternary() {
    const cond = binary(0);
    if (!is('?')) return cond;
    const { line } = toks[p++];
    const a = expr(); expect(':');
    return { x: 'If', cond, a, b: expr(), line };
  }
  function binaryOp(level) {
    if (peek().t !== 'op') return null;
    if (is('>') && is('>', 1) && peek().end === peek(1).start) return LEVELS[level].includes('>>') ? '>>' : null;
    return LEVELS[level].includes(peek().v) ? peek().v : null;
  }
  function binary(level) {
    if (level === LEVELS.length) return unary();
    let left = binary(level + 1);
    for (let op = binaryOp(level); op; op = binaryOp(level)) {
      const { line } = peek();
      p += op === '>>' ? 2 : 1;
      const right = binary(level + 1);
      left = op === '&&' || op === '||' ? { x: 'Logic', op, a: left, b: right, line } : { x: 'Bin', op, a: left, b: right, line };
    }
    return left;
  }
  function unary() {
    const { v, t, line } = peek();
    if (t === 'op') {
      if (v === '++' || v === '--') { p++; return { x: 'Inc', op: v[0], pre: true, target: unary(), line }; }
      if (v === '!' || v === '-' || v === '~' || v === '+') { p++; return { x: 'Unary', op: v, a: unary(), line }; }
      if (v === '*' && !java) { p++; return { x: 'Deref', a: unary(), line }; }
      if (v === '&' && !java) { p++; return { x: 'AddressOf', a: unary(), line }; }
      if (v === '(') {
        const from = p++;
        const type = tryType();
        if (type && accept(')') && (['id', 'num', 'str', 'chr'].includes(peek().t) || ['(', '-', '~', '!', '*'].includes(peek().v))) return { x: 'Cast', type, a: unary(), line };
        p = from;
      }
    }
    return postfix(primary());
  }
  function args(close = ')') {
    const list = [];
    while (!is(close)) { list.push(is('{') ? braces() : expr()); if (!accept(',') && !is(close)) expect(close); }
    p++;
    return list;
  }
  function braces() { const { line } = expect('{'); return { x: 'Init', items: args('}'), line }; }
  function postfix(node) {
    for (;;) {
      const { line } = peek();
      if (accept('[')) { const index = expr(); expect(']'); node = { x: 'Index', obj: node, index, line }; }
      else if (is('.') || is('->')) {
        const arrow = toks[p++].v === '->';
        if (arrow && java) fail('Java uses “.” here, not “->”.', line);
        node = { x: 'Member', obj: node, name: ident(), arrow, line };
      } else if (java && is('::')) { p++; node = { x: 'MethodRef', obj: node, name: accept('new') ? 'new' : ident(), line }; }
      else if (accept('(')) node = { x: 'Call', fn: node, args: args(), line };
      else if (is('++') || is('--')) node = { x: 'Inc', op: toks[p++].v[0], pre: false, target: node, line };
      else return node;
    }
  }
  function isLambda() {
    if (peek().t === 'id' && is('->', 1)) return true;
    if (!is('(')) return false;
    let depth = 0;
    for (let i = p; i < toks.length; i++) {
      if (toks[i].v === '(') depth++;
      if (toks[i].v === ')' && --depth === 0) return toks[i + 1]?.v === '->';
    }
    return false;
  }
  function lambdaJ() {
    const { line } = peek();
    const params = [];
    if (accept('(')) while (!accept(')')) { params.push(declares() ? { type: tryType(), name: ident() } : { type: null, name: ident() }); accept(','); }
    else params.push({ type: null, name: ident() });
    expect('->');
    return { x: 'Lambda', params, body: is('{') ? block() : { s: 'Return', value: expr(), line }, line };
  }
  function primary() {
    const tok = peek();
    const { line } = tok;
    if (tok.t === 'num') { p++; return { x: 'Num', kind: tok.kind, v: tok.v, line }; }
    if (tok.t === 'str') { p++; return { x: 'Str', v: tok.v, line }; }
    if (tok.t === 'chr') { p++; if (tok.v.length !== 1) fail('Single quotes hold exactly one character.', line); return { x: 'Chr', v: tok.v.charCodeAt(0), line }; }
    if (accept('(')) { const e = expr(); expect(')'); return e; }
    if (!java && is('[')) {
      while (!accept(']')) p++;
      expect('(');
      const list = params();
      if (accept('->')) tryType();
      return { x: 'Lambda', params: list, body: block(), line };
    }
    if (tok.t !== 'id') return fail(`Unexpected “${tok.v}”.`, tok.t === 'end' ? toks[Math.max(0, p - 1)].line : line);
    if (tok.v === 'true' || tok.v === 'false') { p++; return { x: 'Bool', v: tok.v === 'true', line }; }
    if (['null', 'nullptr', 'NULL'].includes(tok.v)) { p++; return { x: 'Null', line }; }
    if (accept('new')) {
      const type = tryType() ?? fail(`“${peek().v}” is not a type this runner knows.`);
      const sizes = [];
      while (accept('[')) { sizes.push(expr()); expect(']'); }
      if (sizes.length) { while (is('[') && is(']', 1)) { p += 2; type.dims++; } return { x: 'NewArray', type: { ...type, dims: type.dims + sizes.length }, sizes, line }; }
      if (is('{')) return { x: 'Convert', type, a: braces(), line };
      expect('(');
      return { x: 'Construct', type, args: args(), heap: true, line };
    }
    if (tok.v === 'string' && is('::', 1) && is('npos', 2)) { p += 3; return { x: 'Npos', line }; }
    if (tok.v === 'static_cast') { p++; expect('<'); const type = tryType(); expect('>'); expect('('); const a = expr(); expect(')'); return { x: 'Cast', type, a, line }; }
    if (tok.v === 'numeric_limits') { p++; expect('<'); const type = tryType(); expect('>'); expect('::'); const which = ident(); expect('('); expect(')'); return { x: 'Limit', type, which, line }; }
    if (TYPES.has(tok.v) && !java) {
      const from = p;
      const type = tryType();
      if (type && is('(')) { p++; return { x: 'Construct', type, args: args(), line }; }
      if (type && is('{')) return { x: 'Convert', type, a: braces(), line };
      p = from;
    }
    if (KEYWORDS.has(tok.v)) return fail(`Unexpected “${tok.v}”.`);
    p++;
    if (['max', 'min'].includes(tok.v) && is('<') && !java) { const from = p; p++; if (!tryType() || !accept('>') || !is('(')) p = from; }
    return { x: 'Name', name: tok.v, line };
  }

  // ---- statements
  function block() {
    const { line } = expect('{');
    const body = [];
    while (!is('}')) { if (peek().t === 'end') fail('A closing “}” is missing.', toks[p - 1].line); body.push(statement()); }
    p++;
    return { s: 'Block', body, line };
  }
  function declaration() {
    const { line } = peek();
    const type = tryType();
    if (type.n === 'auto' && accept('[')) {
      const names = [ident()];
      while (accept(',')) names.push(ident());
      expect(']');
      const init = accept('=') ? expr() : null;
      return { s: 'Bindings', type, names, init, line };
    }
    const vars = [];
    do {
      const own = { ...type };
      while (!java && accept('*')) own.ptr = true;
      const v = { name: ident(), type: own, line: toks[p - 1].line };
      const sizes = [];
      while (accept('[')) { if (is(']')) sizes.push(null); else sizes.push(expr()); expect(']'); own.dims++; }
      if (sizes.length) v.sizes = sizes;
      if (accept('=')) v.init = is('{') ? braces() : expr();
      else if (!java && is('{')) v.init = braces();
      else if (!java && accept('(')) v.init = { x: 'Construct', type: own, args: args(), line };
      vars.push(v);
    } while (accept(','));
    return { s: 'Var', vars, line };
  }
  const unknownType = () => { if (peek().t === 'id' && !KEYWORDS.has(peek().v) && !TYPES.has(peek().v) && peek(1).t === 'id' && !KEYWORDS.has(peek(1).v)) throw new CodeError('unsupported', `The built-in runner does not know the type “${peek().v}”. Check the spelling.`, peek().line); };
  const simple = () => (unknownType(), declares() ? declaration() : { s: 'Expr', e: expr(), line: peek().line });
  function statement() {
    const { v, line } = peek();
    if (is('{')) return block();
    if (accept(';')) return { s: 'Block', body: [], line };
    if (accept('if')) {
      expect('('); const cond = expr(); expect(')');
      const then = statement();
      return { s: 'If', cond, then, other: accept('else') ? statement() : null, line };
    }
    if (accept('while')) { expect('('); const cond = expr(); expect(')'); return { s: 'While', cond, body: statement(), line }; }
    if (accept('do')) { const body = statement(); const at = expect('while').line; expect('('); const cond = expr(); expect(')'); expect(';'); return { s: 'DoWhile', cond, body, line: at }; }
    if (accept('for')) {
      expect('(');
      let init = null;
      if (!is(';')) {
        init = simple();
        init.line = line;
        if (accept(':')) { const iter = expr(); expect(')'); return { s: 'ForEach', target: init, iter, body: statement(), line }; }
        while (init.s === 'Expr' && accept(',')) init = { s: 'Block', flat: true, body: [init, { s: 'Expr', e: expr(), line }], line };
      }
      expect(';');
      const cond = is(';') ? null : expr();
      expect(';');
      const step = [];
      while (!is(')')) { step.push(expr()); if (!accept(',') && !is(')')) expect(')'); }
      p++;
      return { s: 'For', init, cond, step, body: statement(), line };
    }
    if (accept('return')) { const value = is(';') ? null : is('{') ? braces() : expr(); expect(';'); return { s: 'Return', value, line }; }
    if (accept('break')) { expect(';'); return { s: 'Break', line }; }
    if (accept('continue')) { expect(';'); return { s: 'Continue', line }; }
    if (['switch', 'try', 'throw', 'case'].includes(v)) throw new CodeError('unsupported', `The built-in runner does not support “${v}”.`, line);
    const node = simple();
    node.line = line;
    expect(';');
    return node;
  }
  function params() {
    const list = [];
    while (!accept(')')) {
      const type = tryType() ?? fail(`Expected a parameter type, found “${peek().v}”.`);
      const name = ident();
      while (accept('[')) { expect(']'); type.dims++; }
      list.push({ type, name });
      if (!accept(',') && !is(')')) expect(')');
    }
    return list;
  }
  const functions = Object.create(null);
  function members(close) {
    while (peek().t !== 'end' && !(close && is('}'))) {
      const { line } = peek();
      if (accept(';')) continue;
      if (is('using') || is('import') || is('package')) { while (!accept(';')) { if (peek().t === 'end') expect(';'); p++; } continue; }
      while (['public', 'private', 'protected', 'static', 'final', 'inline'].includes(peek().v)) { p++; if (!java) accept(':'); }
      if (accept('class') || accept('struct')) { ident(); expect('{'); members(true); expect('}'); accept(';'); continue; }
      unknownType();
      const type = tryType() ?? fail(`Expected a function, found “${peek().v}”.`);
      const name = ident();
      if (!accept('(')) throw new CodeError('unsupported', 'The built-in runner does not support variables outside a function.', line);
      functions[name] = { name, returns: type, params: params(), body: block(), line };
    }
  }
  members(false);
  checkNames(functions, java);
  return { functions };
}

const GLOBALS = new Set(['INT_MIN', 'INT_MAX', 'LLONG_MIN', 'LLONG_MAX', 'LONG_MIN', 'LONG_MAX', 'max', 'min', 'abs', 'swap', 'sort', 'stable_sort', 'reverse', 'fill', 'accumulate', 'max_element', 'min_element',
  'tolower', 'toupper', 'isalnum', 'isalpha', 'isdigit', 'isspace', 'pow', 'sqrt', 'to_string', 'stoi', 'make_pair', 'floor', 'ceil', 'move']);
const JAVA_GLOBALS = new Set(['Integer', 'Long', 'Double', 'Math', 'Character', 'String', 'Boolean', 'Arrays', 'Collections', 'Comparator', 'List', 'Map', 'Set', 'Objects']);

/** Compile-time check that every name was declared, and that no local is declared twice in one block. */
function checkNames(functions, java) {
  const known = java ? JAVA_GLOBALS : GLOBALS;
  function visit(node, scope) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach((n) => visit(n, scope)); return; }
    const declare = (name, line) => {
      if (scope.own.has(name)) throw new CodeError('compile', `“${name}” is already declared in this block.`, line);
      scope.own.add(name);
    };
    const inner = () => ({ own: new Set(), up: scope });
    if (node.x === 'Name') {
      for (let s = scope; s; s = s.up) if (s.own.has(node.name)) return;
      if (java && !known.has(node.name) && /^[A-Z][a-z]/.test(node.name)) throw new CodeError('unsupported', `The built-in runner does not know the class “${node.name}”.`, node.line);
      if (!known.has(node.name)) throw new CodeError('compile', `“${node.name}” has not been declared here.`, node.line);
      return;
    }
    if (node.x === 'Call' && node.fn.x === 'Name') {
      const { name, line } = node.fn;
      let local = false;
      for (let s = scope; s; s = s.up) local ||= s.own.has(name);
      if (!local && !functions[name] && (java || !known.has(name))) throw new CodeError(java ? 'compile' : 'unsupported', java ? `There is no method called “${name}” here.` : `The built-in runner does not know a function called “${name}”. Check the spelling.`, line);
      visit(node.args, scope);
      return;
    }
    if (node.x === 'Lambda') { const s = inner(); node.params.forEach((q) => s.own.add(q.name)); visit(node.body, s); return; }
    if (node.s === 'Var') { node.vars.forEach((v) => { visit(v.sizes, scope); visit(v.init, scope); declare(v.name, v.line); }); return; }
    if (node.s === 'Bindings') { visit(node.init, scope); node.names.forEach((n) => declare(n, node.line)); return; }
    if (node.s === 'Block' && !node.flat) { const s = inner(); node.body.forEach((n) => visit(n, s)); return; }
    if (node.s === 'For') { const s = inner(); [node.init, node.cond, node.step, node.body].forEach((n) => visit(n, s)); return; }
    if (node.s === 'ForEach') { visit(node.iter, scope); const s = inner(); visit(node.target, s); visit(node.body, s); return; }
    for (const [key, child] of Object.entries(node)) if (key !== 'type' && child && typeof child === 'object') visit(child, scope);
  }
  for (const fn of Object.values(functions)) visit(fn.body, { own: new Set(), up: { own: new Set(fn.params.map((q) => q.name)), up: null } });
}

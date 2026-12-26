import { CodeError, fromPlain, toPlain, show } from './values.js';
import { parseC } from './parse-c.js';
import { parsePy } from './parse-py.js';
import { Machine } from './machine.js';

const MAX_STEPS = 150000;
const MAX_TRACE = 400;

/**
 * Runs one function from a C++, Java or Python snippet in the browser. Nothing is passed to eval().
 * It covers the part of each language that short array, string, map, list and recursion exercises use.
 * Anything else ends with kind "unsupported", never with a wrong verdict.
 * params: [{ name, type }], where "list" is a linked list of Node and "tree" a binary tree of TreeNode.
 * Returns { ok, value, shown, inputs (as the call left them), error: { kind, line, message }, trace }.
 */
export function run({ lang, code, entry, params, args, returns, trace = false }) {
  const steps = [];
  const result = { ok: false, value: undefined, error: null, trace: steps };
  try {
    const program = parse(lang, code);
    if (!Object.hasOwn(program.functions, entry)) throw new CodeError('compile', `The function ${entry}() is missing. Keep its original name.`, 1);
    const machine = new Machine(program, lang, {
      maxSteps: MAX_STEPS,
      onStep: trace ? (line, scope, depth, fn) => { if (steps.length < MAX_TRACE) { steps.push({ line, depth, fn, vars: snapshot(scope, lang) }); } } : null,
    });
    const inputs = args.map((a, i) => fromPlain(a, params[i].type, lang));
    // C++ reference parameters need a place to write to, so that changes to the caller's data are visible.
    const value = machine.invoke(entry, inputs.map((v) => (lang === 'cpp' ? { cell: { v, t: null } } : v)), 1);
    result.value = toPlain(value, returns);
    result.inputs = inputs.map((v, i) => (['list', 'tree'].includes(params[i].type) ? null : toPlain(v)));
    result.shown = show(value, lang);
    result.ok = true;
  } catch (error) {
    if (error instanceof CodeError) result.error = { kind: error.kind, line: error.line ?? null, message: error.message };
    else if (error instanceof RangeError) result.error = { kind: 'runtime', line: null, message: 'The calls nest too deeply. Check the base case.' };
    else { console.error(error); result.error = { kind: 'unsupported', line: null, message: 'The built-in runner could not process this code.' }; }
  }
  return result;
}

export function parse(lang, code) { return lang === 'python' ? parsePy(code) : parseC(code, lang); }

/** null when the code parses, otherwise the first compile error. */
export function compileError(lang, code) {
  try { parse(lang, code); return null; } catch (error) {
    if (error instanceof CodeError) return { kind: error.kind, line: error.line ?? null, message: error.message };
    throw error;
  }
}

function snapshot(scope, lang) {
  const vars = {};
  for (let s = scope; s; s = s.up) {
    for (const [name, cell] of s.vars) if (!(name in vars) && cell.v?.k !== 'f') vars[name] = show(cell.v, lang);
    if (s.fn) break;
  }
  return vars;
}

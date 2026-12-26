import { run } from '../interp/index.js';

/** Runs a coding task's tests. A task has entry, params, returns and tests: [{ args, expected, hidden, note, label }]. */
export const LANGS = [['cpp', 'C++'], ['java', 'Java'], ['python', 'Python']];

/** Large inputs are stored short: { range: [from, to, step] } (to is included) or { repeat: [value, times] }. */
export function expand(x) {
  if (Array.isArray(x)) return x.map(expand);
  if (typeof x !== 'object') return x;
  if (x?.range) { const [from, to, step] = x.range; return Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step); }
  if (x?.repeat) return typeof x.repeat[0] === 'string' ? x.repeat[0].repeat(x.repeat[1]) : Array(x.repeat[1]).fill(x.repeat[0]);
  return x;
}

export const call = (task, lang, code, args, trace) => run({ lang, code, entry: task.entry[lang], params: task.params, returns: task.returns, args: expand(args), trace });

export function runTests(task, lang, code, tests = task.tests) {
  return tests.map((test) => {
    const result = call(task, lang, code, test.args);
    return { test, result, pass: result.ok && JSON.stringify(result.value) === JSON.stringify(test.expected) };
  });
}

export const literal = (value) => (Array.isArray(value) ? `[${value.map(literal).join(', ')}]` : JSON.stringify(value));
const describe = (x) => {
  if (x && typeof x === 'object' && x.range) return `${x.range[0]}, ${x.range[0] + x.range[2]} … ${x.range[1]}`;
  if (x && typeof x === 'object' && x.repeat) return `${literal(x.repeat[0])} repeated ${x.repeat[1]} times`;
  return literal(x);
};
export const describeArgs = (task, args) => task.params.map((p, i) => `${p.name} = ${describe(args[i])}`).join(', ');
export const describeResult = ({ ok, value, error }) => (ok ? literal(value) : `${{ compile: 'Compile error', runtime: 'Runtime error', limit: 'Time limit', unsupported: 'Not supported' }[error.kind]}${error.line ? `, line ${error.line}` : ''}: ${error.message}`);

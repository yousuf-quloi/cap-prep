import { h } from '../core/dom.js';
import { describeArgs, describeResult, literal } from '../core/code-runner.js';

/** One card per test. reveal adds the note that says what the test checks. */
export function resultsTable(task, results, { reveal = true } = {}) {
  return h('ul', { class: 'tests' }, results.map(({ test, result, pass }, i) => h('li', { class: pass ? 'is-pass' : 'is-fail' },
    h('p', { class: 'test-head' }, h('strong', {}, `${pass ? '✓' : '✗'} Test ${i + 1}`), h('span', { class: 'muted' }, test.hidden ? 'Hidden test' : 'Sample')),
    h('dl', {}, h('dt', {}, 'Input'), h('dd', {}, h('code', {}, describeArgs(task, test.args))),
      h('dt', {}, 'Expected'), h('dd', {}, h('code', {}, literal(test.expected))),
      !pass && [h('dt', {}, 'Got'), h('dd', { class: 'bad' }, h('code', {}, describeResult(result)))],
      !pass && reveal && [h('dt', {}, 'Checks'), h('dd', {}, test.note)]))));
}

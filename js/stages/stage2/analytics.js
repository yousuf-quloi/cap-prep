import { h, percent, formatClock } from '../../core/dom.js';

/** Pure summary of a report: the two sections, each topic, and time use. */
export function analyse(report, paper, stage) {
  const summarise = (label, questions, extra = {}) => {
    const score = questions.filter((q) => report.answers[q.id] === q.answer).length;
    const seconds = questions.reduce((n, q) => n + (report.times[q.id] ?? 0), 0);
    return { label, score, total: questions.length, accuracy: percent(score, questions.length), average: questions.length ? seconds / questions.length : 0, ...extra };
  };
  return {
    sections: [
      summarise('AI Literacy', paper.filter((q) => q.topic === 'ai')),
      summarise('Technical and pseudocode', paper.filter((q) => q.topic !== 'ai')),
    ],
    topics: stage.sections.map((s) => summarise(s.title, paper.filter((q) => q.topic === s.id), { id: s.id })).filter((t) => t.total),
    overall: summarise('Overall', paper),
    answered: paper.filter((q) => report.answers[q.id] !== undefined).length,
    slowest: paper.map((q, i) => ({ q, number: i + 1, seconds: report.times[q.id] ?? 0 })).filter((x) => x.seconds > stage.exam.targetSeconds).sort((a, b) => b.seconds - a.seconds),
  };
}

export function renderAnalytics(report, paper, stage, openQuestion) {
  const { benchmark, targetSeconds } = stage.exam;
  const { sections, topics, overall, answered, slowest } = analyse(report, paper, stage);
  const verdict = ({ accuracy }) => (accuracy >= benchmark
    ? h('span', { class: 'good' }, '✓ On target') : h('span', { class: 'bad' }, `✗ ${benchmark - accuracy} points short`));
  const bar = (row) => h('li', { title: `${row.label}: ${row.score} of ${row.total} correct` },
    h('span', { class: 'bench-label' }, row.label),
    h('span', { class: 'bench-track', 'aria-hidden': 'true' }, h('span', { class: 'bench-fill', style: `width:${row.accuracy}%` }), h('span', { class: 'bench-line', style: `left:${benchmark}%` })),
    h('span', { class: 'bench-value' }, h('strong', {}, `${row.accuracy}%`), ' ', verdict(row)));
  const weak = topics.filter((t) => t.accuracy < benchmark).sort((a, b) => a.accuracy - b.accuracy);

  return h('div', { class: 'analytics' },
    h('section', { class: 'card stack' }, h('h2', {}, 'Accuracy by section'),
      h('p', { class: 'muted small bench-key' }, h('span', { class: 'bench-key-line', 'aria-hidden': 'true' }), `The line marks the ${benchmark}% benchmark.`),
      h('ul', { class: 'bench' }, [...sections, overall].map(bar)),
      weak.length ? h('div', {}, h('h3', {}, 'Work on next'), h('div', { class: 'row weak' }, weak.slice(0, 3).map((t) => h('a', { class: 'btn', href: `#/${stage.id}/drill?topic=${t.id}` }, `Drill ${t.label}`))))
        : h('p', {}, 'Every topic reached the benchmark.')),
    h('section', { class: 'card stack' }, h('h2', {}, 'Time'),
      h('p', {}, h('strong', {}, formatClock(overall.average)), ` a question on average. The target is ${formatClock(targetSeconds)}.`),
      h('p', {}, `${answered} of ${paper.length} answered. ${slowest.length} over the target time.`),
      slowest.length > 0 && h('div', {}, h('h3', {}, 'Slowest questions'), h('ul', { class: 'slow' }, slowest.slice(0, 5).map(({ q, number, seconds }) =>
        h('li', {}, h('button', { type: 'button', class: 'link', onclick: () => openQuestion(q.id) }, `Question ${number}, ${q.skill}`),
          h('span', {}, `${formatClock(seconds)}, ${report.answers[q.id] === q.answer ? 'correct' : 'missed'}`)))))),
    h('section', { class: 'card stack analytics-wide' }, h('h2', {}, 'Accuracy by topic'),
      h('div', { class: 'table-scroll' }, h('table', { class: 'topic-table' },
        h('thead', {}, h('tr', {}, ['Topic', 'Correct', 'Accuracy', `Against ${benchmark}%`, 'Average time'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, topics.map((t) => h('tr', {}, h('th', { scope: 'row' }, t.label), h('td', {}, `${t.score} / ${t.total}`), h('td', {}, `${t.accuracy}%`), h('td', {}, verdict(t)), h('td', {}, formatClock(t.average))))))),
      h('p', { class: 'muted small' }, 'Topics with only two to four questions swing a lot from one exam to the next. Look for a pattern over several.')));
}

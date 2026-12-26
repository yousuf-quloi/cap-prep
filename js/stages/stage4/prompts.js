import { h, append, mount, meter } from '../../core/dom.js';
import { getState, update, recordDebug } from '../../core/store.js';
import { loadJSON } from '../../core/data.js';
import { scoreSummary, confirmModal } from '../../components/modal.js';
import { gradePrompt, countWords } from './prompt-grader.js';

export const PASS = 70;
const OUTLINE = 'Role: \n\nContext: \n\nProblem: given …, return …\n\nConstraints: up to … values. Target O(…) time.\n\nApproach: use …\n\nEdge cases: …\n\nLanguage and signature: \n\nOutput format: first explain the approach, then …';

export const taskList = (list, current, meta, done) => h('nav', { class: 'prompt-list', 'aria-label': 'Tasks' }, list.map((p, i) =>
  h('a', { href: `${meta.route}?id=${p.id}`, 'aria-current': p === current ? 'true' : null }, h('span', {}, `${i + 1}. ${p.title}`), h('small', {}, done[p.id] ? `Best ${Math.round(done[p.id].best * 100)}` : 'Not tried'))));

const signalList = (grade) => h('ul', { class: 'signals' }, grade.signals.map((s) => h('li', {},
  h('div', { class: 'signal-head' }, h('span', {}, h('span', { class: s.points === s.max ? 'good' : 'bad', 'aria-hidden': 'true' }, s.points === s.max ? '✓ ' : s.points ? '– ' : '✗ '), s.label), h('strong', {}, `${s.points} / ${s.max}`)),
  meter(Math.round((s.points / s.max) * 100), s.label), s.points < s.max && h('p', { class: 'small' }, s.tip))));

const sample = (title, prompt, problem) => { const g = gradePrompt(prompt, problem); return h('article', { class: 'letter' }, h('div', { class: 'signal-head' }, h('h4', {}, title), h('strong', {}, `${g.score} / 100`)), h('div', { class: 'letter-body' }, prompt), h('p', { class: 'muted small sample-note' }, g.signals.filter((s) => s.points < s.max).length ? `Missing or weak: ${g.signals.filter((s) => s.points < s.max).map((s) => s.label.toLowerCase()).join(', ')}.` : 'All six signals are present.')); };

export async function renderPrompts(root, { params, meta }) {
  const { prompts } = await loadJSON('stage4_coding.json');
  const problem = prompts.find((p) => p.id === params.get('id')) ?? prompts[0];
  const key = `stage4.prompt.${problem.id}`;
  let draft = getState().sessions[key]?.text ?? '';
  const result = h('div', { class: 'stack' });
  const words = h('span', { class: 'word-count', role: 'status' });
  const button = h('button', { type: 'button', class: 'btn btn-primary', onclick: grade }, 'Score my prompt');
  const area = h('textarea', { id: 'prompt-text', rows: '14', spellcheck: 'false', oninput: () => { draft = area.value; save(); refresh(); } });
  const save = () => update((s) => { s.sessions[key] = { text: draft }; });
  function refresh() { const n = countWords(draft); words.textContent = `${n} ${n === 1 ? 'word' : 'words'}`; button.disabled = !draft.trim(); }
  function outline() {
    const insert = () => { draft = OUTLINE; area.value = draft; save(); refresh(); area.focus(); };
    if (draft.trim()) confirmModal({ title: 'Replace your prompt?', message: 'The outline will replace the text you have written.', confirm: 'Replace with outline', danger: true, onConfirm: insert }); else insert();
  }
  function grade() {
    const g = gradePrompt(draft, problem);
    const weak = g.signals.filter((s) => s.points < s.max);
    recordDebug({ id: problem.id, meta, title: `Prompt for “${problem.title}”`, score: g.score / 100, solved: g.score >= PASS, labels: [], failure: { got: `Prompt scored ${g.score} out of 100`, expected: `${PASS} or more`, why: weak.map((s) => s.label.toLowerCase()).join(', ') } });
    mount(result,
      h('section', {}, h('h3', {}, `Score: ${g.score} of 100`), g.short && h('p', { class: 'notice' }, 'Under 25 words, the score is capped at 40. A list of keywords is not a prompt that another developer could follow.'), signalList(g),
        g.extras.length > 0 && h('p', { class: 'small' }, `Not scored, but worth adding: ${g.extras.join(', and ')}.`),
        h('p', { class: 'muted small' }, 'The score comes from fixed rules that look for these six signals. It cannot tell whether what you wrote is correct, so compare it with the approach below.')),
      h('section', {}, h('h3', {}, 'Weak and high-scoring prompts'), h('div', { class: 'compare' }, sample('Weak', problem.weak, problem), sample('High-scoring', problem.strong, problem))),
      h('section', {}, h('h3', {}, 'The approach to steer towards'), h('p', {}, problem.insight)));
    scoreSummary({ title: 'Prompt score', score: g.score, total: 100, breakdown: g.signals.map((s) => ({ label: s.label, score: s.points, total: s.max })), actions: [{ label: 'See tips and examples', primary: true, onClick: () => result.scrollIntoView({ block: 'start' }) }] });
  }
  area.value = draft;
  refresh();
  append(root, [h('h2', {}, 'Prompt builder'), h('p', { class: 'lead' }, 'Write the first message you would send to an AI coding assistant for this task. Do not write the code.'),
    h('div', { class: 'with-list' }, taskList(prompts, problem, meta, getState().items), h('div', { class: 'card stack' },
      h('div', { class: 'brief' }, h('p', { class: 'muted small' }, problem.topic), h('h3', {}, problem.title), h('p', {}, problem.statement)),
      h('div', { class: 'facts' }, h('div', {}, h('h4', {}, 'Constraints'), h('ul', {}, problem.constraints.map((c) => h('li', {}, c)))), h('div', {}, h('h4', {}, 'Examples'), problem.examples.map((e) => h('p', { class: 'example' }, h('code', {}, e.input), h('code', {}, `→ ${e.output}`))))),
      h('div', { class: 'editor' }, h('div', { class: 'editor-label' }, h('label', { for: 'prompt-text', class: 'field-label' }, 'Your prompt'), words), area),
      h('div', { class: 'row' }, button, h('button', { type: 'button', class: 'btn', onclick: outline }, 'Insert an outline'), h('span', { class: 'muted small' }, 'Saved as you type.')), result))]);
}

import { h, append, mount } from '../../core/dom.js';
import { getState, update, recordItem } from '../../core/store.js';
import { loadJSON } from '../../core/data.js';
import { scoreSummary } from '../../components/modal.js';
import { gradeEmail, countWords, MIN_WORDS, MAX_WORDS } from './email-grader.js';
import { promptList } from './speaking.js';

export const briefView = (prompt) => h('div', { class: 'brief' }, h('h3', {}, prompt.title), h('p', {}, prompt.brief), h('p', { class: 'muted small' }, `To: ${prompt.to}`));

export function createEditor(draft, onChange) {
  const counter = h('span', { class: 'word-count', role: 'status' });
  const count = () => {
    const n = countWords(draft.body);
    const state = n < MIN_WORDS ? `${MIN_WORDS - n} to go` : n > MAX_WORDS ? `${n - MAX_WORDS} over` : 'in range';
    counter.textContent = `${n} words, ${state}`;
    counter.classList.toggle('is-ok', n >= MIN_WORDS && n <= MAX_WORDS);
  };
  const field = (key, node) => { node.value = draft[key]; node.addEventListener('input', () => { draft[key] = node.value; count(); onChange(draft); }); return node; };
  const el = h('div', { class: 'editor' },
    h('label', { for: 'email-subject', class: 'field-label' }, 'Subject'), field('subject', h('input', { id: 'email-subject', type: 'text', maxlength: '150', autocomplete: 'off' })),
    h('div', { class: 'editor-label' }, h('label', { for: 'email-body', class: 'field-label' }, 'Message'), counter),
    field('body', h('textarea', { id: 'email-body', rows: '16', spellcheck: 'false' })));
  count();
  return el;
}

export function gradeView({ checks, score, total }) {
  return h('section', { class: 'grade' }, h('h3', { tabindex: '-1' }, `Checklist: ${score} of ${total}`),
    h('ul', {}, checks.map((c) => h('li', { class: c.pass ? 'is-pass' : 'is-fail' },
      h('span', { 'aria-hidden': 'true' }, c.pass ? '✓' : '✗'), h('span', {}, h('span', { class: 'sr-only' }, c.pass ? 'Passed: ' : 'Missing: '), c.label, !c.pass && h('small', {}, c.tip))))),
    h('p', { class: 'muted small' }, 'These checks look for structure and key details. They cannot judge grammar or style, so read your email aloud and compare it with the model.'));
}

const letter = (title, { subject, body }) => h('article', { class: 'letter' }, h('h4', {}, title), h('p', { class: 'letter-subject' }, subject || 'No subject'), h('div', { class: 'letter-body' }, body || 'Nothing written'));
export const compareView = (draft, prompt) => h('section', {}, h('h3', {}, 'Compare with a model email'),
  h('div', { class: 'compare' }, letter('Yours', draft), letter(`Model, ${countWords(prompt.model.body)} words`, prompt.model)));

export async function renderEmail(root, { meta, params }) {
  const { prompts } = await loadJSON('stage1/email.json');
  const current = prompts.find((p) => p.id === params.get('set')) ?? prompts[0];
  const draft = { subject: '', body: '', ...getState().drafts[current.id] };
  const result = h('div', { class: 'stack' });
  const editor = createEditor(draft, () => { update((s) => { s.drafts[current.id] = draft; }); button.disabled = !draft.body.trim(); });
  function grade() {
    const g = gradeEmail(draft, current);
    recordItem({ id: current.id, stage: meta.stage, section: 'email', score: g.score / g.total });
    mount(result, gradeView(g), compareView({ ...draft }, current));
    scoreSummary({
      title: 'Email checklist', score: g.score, total: g.total, note: `${g.words} words. Fix the missing items and check again as often as you like.`,
      breakdown: g.checks.filter((c) => !c.pass).map((c) => ({ label: c.label, note: 'Missing' })),
      actions: [{ label: 'See details and model email', primary: true, onClick: () => result.scrollIntoView({ block: 'start' }) }],
    });
  }
  const button = h('button', { type: 'button', class: 'btn btn-primary', disabled: !draft.body.trim(), onclick: grade }, 'Check my email');
  append(root, [h('h2', {}, 'Business email lab'),
    h('div', { class: 'with-list' }, promptList(prompts, current, meta, getState().items),
      h('div', { class: 'card stack' }, briefView(current), editor,
        h('div', { class: 'row' }, button, h('span', { class: 'muted small' }, 'Your draft is saved as you type.')), result))]);
}

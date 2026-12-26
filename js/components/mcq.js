import { icon } from './icon.js';
import { h, mount, underlined } from '../core/dom.js';
import { traceTable } from './trace-pad.js';
import { recordAnswer, isBookmarked, toggleBookmark } from '../core/store.js';

const LETTERS = 'ABCDEF';

/**
 * One question at a time, with a numbered palette.
 *  mode 'each'   check every question separately (relaxed practice)
 *  mode 'set'    submit the whole set together
 *  mode 'exam'   select only, no feedback
 *  mode 'review' everything revealed, read only
 * marking adds "Mark for review" and a legend. aside(question, revealed) may return a node to sit beside q.code.
 * session = { index, answers: {id: optionIndex}, checked: {id: true} } is owned by the caller; onSave persists it.
 */
export function createMcqSet({ questions, meta, session, mode, startId, onSave = () => {}, onShow = () => {}, onComplete, marking = false, aside }) {
  const el = h('div', { class: 'mcq' });
  session.answers ??= {};
  session.checked ??= {};
  if (marking) session.marked ??= {};
  const startIndex = questions.findIndex((q) => q.id === startId);
  if (startIndex >= 0) session.index = startIndex;
  session.index = Math.min(session.index ?? 0, questions.length - 1);

  const revealed = (q) => mode === 'review' || Boolean(session.checked[q.id]);
  const allChecked = () => questions.every((q) => session.checked[q.id]);
  const score = () => questions.filter((q) => session.answers[q.id] === q.answer).length;

  function go(index) {
    session.index = index;
    onSave();
    render();
    el.querySelector('.question')?.focus({ preventScroll: true });
  }

  function check(q) {
    session.checked[q.id] = true;
    recordAnswer(q, session.answers[q.id], meta);
    onSave();
    render();
    el.querySelector('.feedback')?.focus({ preventScroll: true });
  }

  function submitSet() {
    questions.forEach((q) => { session.checked[q.id] = true; recordAnswer(q, session.answers[q.id], meta); });
    session.index = 0;
    onSave();
    render();
    onComplete?.({ score: score(), total: questions.length });
  }

  function retry(q) {
    delete session.checked[q.id];
    delete session.answers[q.id];
    onSave();
    render();
  }

  function paletteButton(q, i) {
    let status = session.answers[q.id] === undefined ? 'not answered' : 'answered';
    if (revealed(q)) status = session.answers[q.id] === q.answer ? 'correct' : 'wrong';
    const marked = marking && session.marked[q.id];
    if (marked) status += ', marked for review';
    return h('button', {
      type: 'button', class: `dot is-${status.split(',')[0].replace(' ', '-')} ${marked ? 'is-marked' : ''}`,
      'aria-current': i === session.index ? 'true' : null, 'aria-label': `Question ${i + 1}, ${status}`, onclick: () => go(i),
    }, String(i + 1));
  }

  function option(q, text, i) {
    const show = revealed(q);
    const chosen = session.answers[q.id] === i;
    const state = !show ? '' : i === q.answer ? 'is-correct' : chosen ? 'is-wrong' : '';
    const input = h('input', {
      type: 'radio', name: `opt-${q.id}`, checked: chosen, disabled: show,
      onchange: () => {
        session.answers[q.id] = i;
        onSave();
        // Update in place: a full render would drop keyboard focus from the radio group.
        palette.children[session.index].replaceWith(paletteButton(q, session.index));
        if (marking) drawLegend();
        const button = el.querySelector('[data-submit]');
        if (button) button.disabled = !canSubmit(q);
      },
    });
    return h('li', {}, h('label', { class: `option ${state}` }, input,
      h('span', { class: 'option-letter', 'aria-hidden': 'true' }, LETTERS[i]),
      h('span', { class: 'option-text' }, text,
        show && i === q.answer && h('span', { class: 'tag tag-good' }, 'Correct answer'),
        show && chosen && i !== q.answer && h('span', { class: 'tag tag-bad' }, 'Your answer'),
        show && q.why && h('span', { class: 'option-why' }, q.why[i]))));
  }

  const canSubmit = (q) => (mode === 'set'
    ? questions.every((x) => session.answers[x.id] !== undefined)
    : session.answers[q.id] !== undefined);

  function feedback(q) {
    const chosen = session.answers[q.id];
    const good = chosen === q.answer;
    return h('div', { class: `feedback ${good ? 'is-good' : 'is-bad'}`, tabindex: '-1', role: 'status' },
      h('p', { class: 'feedback-title' }, icon(good ? 'right' : 'wrong'), good ? 'Correct' : chosen === undefined ? 'Not answered' : 'Not quite'),
      q.rule && h('p', { class: 'feedback-rule' }, h('strong', {}, `${q.rule}. `), q.ruleText),
      q.explanation && h('p', {}, q.explanation),
      q.steps && h('ol', { class: 'steps' }, q.steps.map((step) => h('li', {}, step))),
      q.trace && traceTable(q.trace));
  }

  function bookmarkButton(q) {
    const button = h('button', { type: 'button', class: 'btn btn-quiet bookmark' });
    const draw = (on) => { mount(button, icon('bookmark', on ? 'is-filled' : ''), on ? 'Bookmarked' : 'Bookmark'); button.setAttribute('aria-pressed', String(on)); };
    draw(isBookmarked(q.id));
    button.addEventListener('click', () => draw(toggleBookmark(q, meta)));
    return button;
  }

  /** The code listing, with the caller's aside next to it. */
  function workbench(q) {
    const extra = aside?.(q, revealed(q));
    if (!q.code && !extra) return null;
    return h('div', { class: `workbench ${extra ? 'has-aside' : ''}` }, q.code && h('pre', { class: 'code', tabindex: '0', 'aria-label': 'Code' }, q.code), extra);
  }

  function toggleMark(q) {
    if (session.marked[q.id]) delete session.marked[q.id]; else session.marked[q.id] = true;
    onSave();
    palette.children[session.index].replaceWith(paletteButton(q, session.index));
    drawLegend();
    drawMark(q);
  }
  const markButton = h('button', { type: 'button', class: 'btn', onclick: () => toggleMark(questions[session.index]) });
  function drawMark(q) {
    const on = Boolean(session.marked[q.id]);
    markButton.textContent = on ? 'Marked for review' : 'Mark for review';
    markButton.setAttribute('aria-pressed', String(on));
  }

  const legend = h('ul', { class: 'legend' });
  function drawLegend() {
    const answered = questions.filter((q) => session.answers[q.id] !== undefined).length;
    const row = (kind, label, n) => h('li', {}, h('span', { class: `dot ${kind}`, 'aria-hidden': 'true' }), `${label}: ${n}`);
    mount(legend, row('is-answered', 'Answered', answered), row('', 'Unanswered', questions.length - answered),
      row('is-marked', 'Marked for review', Object.keys(session.marked).length));
  }

  let palette;
  function render() {
    const q = questions[session.index];
    const last = session.index === questions.length - 1;
    palette = h('div', { class: 'palette', role: 'group', 'aria-label': 'Questions' }, questions.map(paletteButton));
    if (marking) { drawLegend(); drawMark(q); }
    mount(el, marking ? h('div', { class: 'palette-box' }, palette, legend) : palette,
      h('div', { class: 'question', tabindex: '-1' },
        h('div', { class: 'question-head' },
          h('span', { class: 'muted' }, `Question ${session.index + 1} of ${questions.length}${q.skill && mode !== 'exam' ? ` · ${q.skill}` : ''}`),
          mode !== 'exam' && bookmarkButton(q)),
        h('fieldset', {},
          h('legend', { class: q.sentence ? 'sentence' : 'prompt' }, underlined(q.sentence || q.prompt)),
          q.sentence && h('p', { class: 'muted small' }, 'Choose the best replacement for the underlined part.'),
          workbench(q),
          h('ol', { class: 'options' }, q.options.map((text, i) => option(q, text, i)))),
        revealed(q) && feedback(q)),
      h('div', { class: 'mcq-actions' },
        h('button', { type: 'button', class: 'btn', disabled: session.index === 0, onclick: () => go(session.index - 1) }, 'Previous'),
        h('button', { type: 'button', class: 'btn', disabled: last, onclick: () => go(session.index + 1) }, 'Next'),
        marking && markButton,
        h('span', { class: 'spacer' }),
        mode === 'each' && revealed(q) && h('button', { type: 'button', class: 'btn', onclick: () => retry(q) }, 'Try again'),
        mode === 'each' && !revealed(q) && h('button', { type: 'button', class: 'btn btn-primary', 'data-submit': '', disabled: !canSubmit(q), onclick: () => check(q) }, 'Check answer'),
        mode === 'each' && allChecked() && h('button', { type: 'button', class: 'btn btn-primary', onclick: () => onComplete?.({ score: score(), total: questions.length }) }, 'See score'),
        mode === 'set' && !allChecked() && h('button', { type: 'button', class: 'btn btn-primary', 'data-submit': '', disabled: !canSubmit(q), onclick: submitSet }, `Submit all ${questions.length} answers`)));
    onShow(q, revealed(q));
  }

  render();
  return { el, render };
}

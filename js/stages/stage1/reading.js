import { h, append } from '../../core/dom.js';
import { loadJSON } from '../../core/data.js';
import { practiceSet } from '../../components/practice-set.js';

/** Passage pane with highlight(sentence | null). */
export function passageView(passage) {
  const paragraphs = passage.paragraphs.map((text) => h('p', {}, text));
  const el = h('article', { class: 'passage', tabindex: '0', 'aria-label': passage.title }, h('h3', {}, passage.title), h('p', { class: 'muted small' }, passage.kind), paragraphs);
  function highlight(sentence) {
    passage.paragraphs.forEach((text, i) => {
      const at = sentence ? text.indexOf(sentence) : -1;
      if (at < 0) { paragraphs[i].replaceChildren(text); return; }
      const mark = h('mark', {}, sentence);
      paragraphs[i].replaceChildren(text.slice(0, at), mark, text.slice(at + sentence.length));
      // Scroll the pane only, never the page.
      requestAnimationFrame(() => {
        const offset = mark.getBoundingClientRect().top - el.getBoundingClientRect().top;
        el.scrollTo({ top: el.scrollTop + offset - el.clientHeight / 3, behavior: 'smooth' });
      });
    });
  }
  return { el, highlight };
}

export const splitView = (left, right) => h('div', { class: 'split' }, left, h('div', { class: 'card' }, right));

export async function renderReading(root, { meta, params }) {
  const { passages } = await loadJSON('stage1/reading.json');
  const q = params.get('q');
  const current = passages.find((p) => p.id === params.get('set') || p.questions.some((x) => x.id === q)) ?? passages[0];
  const view = passageView(current);
  const set = practiceSet({
    key: `stage1.reading.${current.id}`, title: 'Reading score', questions: current.questions, meta, params,
    onShow: (question, revealed) => view.highlight(revealed ? question.evidence : null),
  });
  append(root, [h('h2', {}, 'Reading comprehension'), setPicker(passages, current, meta),
    h('p', { class: 'muted small' }, 'After you check an answer, the evidence sentence is highlighted in the passage.'), splitView(view.el, set.el)]);
}

export const setPicker = (sets, current, meta) => h('nav', { class: 'picker', 'aria-label': 'Choose a set' }, sets.map((s) =>
  h('a', { href: `${meta.route}?set=${s.id}`, 'aria-current': s === current ? 'true' : null }, s.title)));

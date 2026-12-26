import { h, mount } from '../core/dom.js';

const WORDS = {
  cpp: 'int long bool char void auto const if else while for do return break continue true false nullptr new struct class using namespace vector string unordered_map map set size_t double',
  java: 'int long boolean char void class static public private final if else while for do return break continue true false null new String Node Map HashMap Integer Character Math Arrays double',
  python: 'def if elif else while for in not and or is return break continue pass lambda None True False import from',
};
function paint(code, lang) {
  const words = new Set(WORDS[lang].split(' '));
  const pattern = lang === 'python' ? /(#.*)|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(\b\d[\w.]*)|([A-Za-z_]\w*)/g : /(\/\/.*|\/\*[\s\S]*?(?:\*\/|$))|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(\b\d[\w.]*)|([A-Za-z_]\w*)/g;
  const out = [];
  let last = 0;
  for (const m of code.matchAll(pattern)) {
    const kind = m[1] ? 'comment' : m[2] ? 'string' : m[3] ? 'number' : words.has(m[4]) ? 'keyword' : null;
    if (!kind) continue;
    out.push(code.slice(last, m.index), h('span', { class: `tok-${kind}` }, m[0]));
    last = m.index + m[0].length;
  }
  return [...out, code.slice(last), '\n'];
}

/** A textarea over a coloured copy of itself, with a gutter. mark({ changed: Set, error: line }) decorates line numbers. */
export function createEditor({ value, lang, onInput, readOnly = false }) {
  const area = h('textarea', { class: 'code-input', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', wrap: 'off', readOnly, 'aria-label': 'Code editor. Tab indents. Press Escape, then Tab, to leave.' });
  const view = h('pre', { class: 'code-view', 'aria-hidden': 'true' });
  const gutter = h('div', { class: 'gutter', 'aria-hidden': 'true' });
  const el = h('div', { class: 'editor-frame' }, gutter, h('div', { class: 'code-stack' }, view, area));
  let current = lang;
  let marks = { changed: new Set(), error: null };
  let escaped = false;

  function draw() {
    mount(view, paint(area.value, current));
    mount(gutter, area.value.split('\n').map((_, i) => h('span', { class: `${marks.changed.has(i + 1) ? 'is-changed' : ''} ${marks.error === i + 1 ? 'is-error' : ''}` }, String(i + 1))));
    // Grow with the code, so that the page scrolls and the editor only scrolls sideways.
    area.style.height = `${view.offsetHeight}px`;
    area.style.width = 'auto';
    area.style.width = `${Math.max(view.scrollWidth, view.parentElement.clientWidth)}px`;
  }
  // execCommand keeps the browser's undo history. setRangeText does not.
  const insert = (text) => { if (!document.execCommand('insertText', false, text)) { area.setRangeText(text, area.selectionStart, area.selectionEnd, 'end'); changed(); } };
  function changed() { onInput?.(area.value); draw(); }

  area.addEventListener('input', changed);
  area.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { escaped = true; return; }
    if (readOnly) return;
    const start = area.selectionStart;
    const lineStart = area.value.lastIndexOf('\n', start - 1) + 1;
    if (e.key === 'Tab' && !escaped) {
      e.preventDefault();
      if (e.shiftKey) {
        const lead = /^ {1,4}/.exec(area.value.slice(lineStart))?.[0].length;
        if (lead) { area.setSelectionRange(lineStart, lineStart + lead); document.execCommand('delete'); area.setSelectionRange(Math.max(lineStart, start - lead), Math.max(lineStart, start - lead)); }
      } else insert('    ');
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const before = area.value.slice(lineStart, start);
      insert(`\n${/^\s*/.exec(before)[0]}${/[{:]\s*$/.test(before) ? '    ' : ''}`);
    }
    if (e.key !== 'Shift') escaped = false;
  });
  area.value = value;
  const watcher = new ResizeObserver(() => draw());
  watcher.observe(el);
  return {
    el,
    set(text, nextLang = current) { current = nextLang; area.value = text; draw(); },
    mark(next) { marks = { ...marks, ...next }; draw(); },
    stop() { watcher.disconnect(); },
  };
}

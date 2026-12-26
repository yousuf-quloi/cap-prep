import { h, append } from '../core/dom.js';

export function renderPlaceholder(root, stage) {
  append(root, [
    h('h1', {}, stage.title),
    h('section', { class: 'card placeholder' },
      h('h2', {}, `Phase ${stage.phase}`),
      h('p', {}, stage.summary),
      h('p', { class: 'muted' }, 'This stage is not built yet. It does not count towards your readiness until it is.'),
      h('a', { class: 'btn btn-primary', href: '#/stage1' }, 'Practise English Communication')),
  ]);
}

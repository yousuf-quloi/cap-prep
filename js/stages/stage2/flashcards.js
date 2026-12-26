import { h, append, mount, segmented } from '../../core/dom.js';
import { getState, update } from '../../core/store.js';
import { loadJSON, shuffle } from '../../core/data.js';

const KEY = 'stage2.flashcards';

export async function renderFlashcards(root) {
  const { decks, cards } = await loadJSON('stage2/flashcards.json');
  const state = { deck: 'all', show: 'all', known: {}, ...getState().sessions[KEY] };
  const save = () => update((s) => { s.sessions[KEY] = state; });
  let order = cards;
  let queue = [];
  let index = 0;
  let flipped = false;

  const body = h('div', { class: 'flash' });
  const live = h('p', { class: 'sr-only', 'aria-live': 'polite' });

  function rebuild() {
    queue = order.filter((c) => (state.deck === 'all' || c.deck === state.deck) && (state.show === 'all' || !state.known[c.id]));
    index = 0;
    flipped = false;
    draw();
  }

  function move(step) {
    if (!queue.length) return;
    index = (index + step + queue.length) % queue.length;
    flipped = false;
    draw(true);
  }

  function flip() {
    if (!queue.length) return;
    flipped = !flipped;
    // Toggle classes in place, so the turn animates and focus stays on the card.
    const card = body.querySelector('.flash-card');
    card.classList.toggle('is-flipped', flipped);
    card.querySelector('.flash-front').setAttribute('aria-hidden', String(flipped));
    card.querySelector('.flash-back').setAttribute('aria-hidden', String(!flipped));
    live.textContent = flipped ? queue[index].back : queue[index].front;
  }

  function rate(known) {
    const card = queue[index];
    if (known) state.known[card.id] = true; else delete state.known[card.id];
    save();
    if (state.show === 'learning' && known) {
      queue = queue.filter((c) => c !== card);
      index = queue.length ? index % queue.length : 0;
      flipped = false;
      draw(true);
    } else move(1);
  }

  function draw(focus) {
    const known = cards.filter((c) => state.known[c.id]).length;
    if (!queue.length) {
      mount(body, h('p', { class: 'empty' }, 'You know every card in this selection. Switch to “All cards” to go through them again.'));
      return;
    }
    const card = queue[index];
    const deck = decks.find((d) => d.id === card.deck).title;
    mount(body,
      h('p', { class: 'muted' }, `Card ${index + 1} of ${queue.length}. You know ${known} of ${cards.length}.`),
      h('button', { type: 'button', class: 'flash-card', onclick: flip },
        h('span', { class: 'flash-inner' },
          h('span', { class: 'flash-face flash-front', 'aria-hidden': 'false' }, h('small', {}, deck), h('strong', {}, card.front), h('small', {}, state.known[card.id] ? 'Known. Select to flip' : 'Select to flip')),
          h('span', { class: 'flash-face flash-back', 'aria-hidden': 'true' }, h('small', {}, card.front), h('span', {}, card.back)))),
      h('div', { class: 'row flash-actions' },
        h('button', { type: 'button', class: 'btn', onclick: () => move(-1) }, 'Previous'),
        h('button', { type: 'button', class: 'btn', onclick: () => rate(false) }, 'Still learning'),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => rate(true) }, 'I know this'),
        h('button', { type: 'button', class: 'btn', onclick: () => move(1) }, 'Next')));
    if (focus) body.querySelector('.flash-card').focus({ preventScroll: true });
  }

  function onKey(e) {
    if (e.target.closest?.('input, textarea, dialog') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowLeft') move(-1);
  }
  document.addEventListener('keydown', onKey);

  append(root, [h('h2', {}, 'Rapid-review flashcards'),
    h('div', { class: 'row' },
      segmented('Deck', [['all', 'All'], ...decks.map((d) => [d.id, d.title])], state.deck, (v) => { state.deck = v; save(); rebuild(); }),
      segmented('Cards to show', [['all', 'All cards'], ['learning', 'Still learning']], state.show, (v) => { state.show = v; save(); rebuild(); }),
      h('button', { type: 'button', class: 'btn', onclick: () => { order = shuffle(cards); rebuild(); } }, 'Shuffle')),
    body, live, h('p', { class: 'muted small' }, 'Keyboard: Space or Enter flips the card. Left and right arrows change it.')]);
  rebuild();
  return () => document.removeEventListener('keydown', onKey);
}

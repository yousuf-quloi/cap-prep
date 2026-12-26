import { h, mount } from '../../core/dom.js';
import { radar } from '../../components/svg.js';
import { scoreProfile } from './profile-engine.js';

const SCALE = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];
export const newState = () => ({ index: 0, answers: {} });
export function describe(state, data) {
  const r = scoreProfile(data.items, state.answers, data.values);
  const low = [...r.profile].sort((a, b) => a.score - b.score)[0];
  return { score: r.score, rows: [['Statements answered', `${r.done} of ${r.total}`], ['Consistency', `${r.consistency.percent}%`], ['Contradictions', String(r.consistency.flags.filter((f) => f.level === 'clear').length)]],
    advice: r.done < r.total ? 'Answer every statement. About 15 seconds each is enough.' : r.consistency.percent < 80 ? 'Read the contradictions in the report. Answer from what you usually do, not from what sounds best.' : low.advice };
}

/** Statements one at a time. Choosing an answer moves on; Back allows a change. */
export function create({ data, state, onSave, onDone }) {
  const { items } = data;
  const el = h('div', { class: 'game survey' });
  function choose(value) {
    state.answers[items[state.index].id] = value;
    if (state.index < items.length - 1) state.index += 1;
    onSave();
    draw(true);
  }
  function draw(focus) {
    const item = items[state.index];
    const given = state.answers[item.id];
    const left = items.filter((x) => state.answers[x.id] === undefined);
    const button = (value, label) => h('button', { type: 'button', class: `btn survey-option ${given === value ? 'is-chosen' : ''}`, 'aria-pressed': String(given === value), onclick: () => choose(value) }, label);
    mount(el, h('div', { class: 'game-stats' }, h('span', {}, 'Statement ', h('strong', {}, `${state.index + 1} of ${items.length}`)), h('span', {}, 'Answered ', h('strong', {}, String(items.length - left.length)))),
      h('p', { class: 'survey-text', tabindex: '-1' }, item.kind === 'pair' ? `${item.stem} …` : item.text),
      item.kind === 'pair' ? h('div', { class: 'survey-pair' }, button('a', item.a.text), button('b', item.b.text)) : h('div', { class: 'survey-scale' }, SCALE.map((label, i) => button(i + 1, label))),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', disabled: state.index === 0, onclick: () => { state.index -= 1; draw(true); } }, 'Back'),
        given !== undefined && state.index < items.length - 1 && h('button', { type: 'button', class: 'btn', onclick: () => { state.index += 1; draw(true); } }, 'Forward'),
        !left.length && h('button', { type: 'button', class: 'btn btn-primary', onclick: onDone }, 'Finish')));
    if (focus) el.querySelector('.survey-text').focus({ preventScroll: true });
  }
  draw();
  return { el, stop() {} };
}

const said = (item, answer) => (item.kind === 'pair' ? `${item.stem} … “${item[answer].text}”` : `“${item.text}” ${SCALE[answer - 1]}.`);

export function profileReport(state, data) {
  const r = scoreProfile(data.items, state.answers, data.values);
  if (!r.done) return h('p', { class: 'empty' }, 'No statements were answered.');
  const low = [...r.profile].sort((a, b) => a.score - b.score).slice(0, 2);
  const clear = r.consistency.flags.filter((f) => f.level === 'clear');
  const mild = r.consistency.flags.filter((f) => f.level === 'mild');
  const list = (flags) => h('ul', { class: 'flags' }, flags.map((f) => h('li', {}, f.items.map((x) => h('p', {}, said(x, state.answers[x.id]))))));
  return h('div', { class: 'stack' },
    h('div', { class: 'profile-grid' }, h('div', {}, radar(r.profile.map((v) => ({ label: v.short, value: v.score })))),
      h('div', { class: 'stack' }, h('table', { class: 'topic-table' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Value'), h('th', { scope: 'col' }, 'Score'))), h('tbody', {}, r.profile.map((v) => h('tr', {}, h('th', { scope: 'row' }, v.title), h('td', {}, String(v.score)))))),
        h('p', { class: 'muted small' }, 'Scores run from 0 to 100. In the paired questions, choosing one value means passing over another, so nobody scores 100 on all six.'))),
    h('section', {}, h('h3', {}, `Consistency: ${r.consistency.percent}%`),
      clear.length ? [h('p', {}, `${clear.length} ${clear.length === 1 ? 'pair of answers contradicts' : 'pairs of answers contradict'} each other. An interviewer may ask about these:`), list(clear)] : h('p', { class: 'good' }, '✓ No contradictions between mirrored statements.'),
      mild.length > 0 && h('details', { class: 'trap' }, h('summary', {}, `${mild.length} smaller ${mild.length === 1 ? 'shift' : 'shifts'}`), h('p', { class: 'muted small' }, 'These are not contradictions. The two answers lean in different directions, or a preference changed.'), list(mild)),
      r.extreme > 0.8 && h('p', { class: 'notice' }, 'More than 80% of your ratings are at the very ends of the scale. That can look like an ideal picture and not a real one.'),
      r.middle > 0.5 && h('p', { class: 'notice' }, 'More than half of your ratings are neutral. That gives a profile very little to go on.')),
    h('section', {}, h('h3', {}, 'What to work on'), h('ul', { class: 'why' }, low.map((v) => h('li', {}, h('strong', {}, `${v.title}. `), v.advice)))),
    h('p', { class: 'muted small' }, 'This is a practice tool, not a psychological test. There are no right answers in the real one either: answer honestly and at a steady pace.'));
}

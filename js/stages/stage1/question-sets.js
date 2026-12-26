import { h, append } from '../../core/dom.js';
import { loadJSON } from '../../core/data.js';
import { practiceSet } from '../../components/practice-set.js';

export async function renderGrammar(root, { meta, params }) {
  const { questions } = await loadJSON('stage1/grammar.json');
  append(root, [h('h2', {}, 'Grammar and sentence improvement'),
    h('div', { class: 'card narrow' }, practiceSet({ key: 'stage1.grammar', title: 'Grammar score', questions, meta, params }).el)]);
}

export async function renderSituational(root, { meta, params }) {
  const { questions } = await loadJSON('stage1/situational.json');
  append(root, [h('h2', {}, 'Workplace situations'),
    h('p', { class: 'lead' }, 'Pick the response that is most collaborative, accountable and focused on a solution.'),
    h('div', { class: 'card narrow' }, practiceSet({ key: 'stage1.situational', title: 'Situations score', questions, meta, params }).el)]);
}

import { h, append, mount, segmented } from '../../core/dom.js';
import { getState, update, recordDebug } from '../../core/store.js';
import { loadJSON } from '../../core/data.js';
import { scoreSummary } from '../../components/modal.js';
import { LANGS, literal, describeArgs } from '../../core/code-runner.js';
import { LINE_POINTS, checkCase, scoreLines } from './judge.js';
import { gradeFollowup } from './prompt-grader.js';
import { taskList } from './prompts.js';

const ASK_POINTS = 30;
const CASE_POINTS = 6;

export async function renderAudits(root, { params, meta }) {
  const { audits } = await loadJSON('stage4_coding.json');
  const audit = audits.find((a) => a.id === params.get('id')) ?? audits[0];
  const key = `stage4.audit.${audit.id}`;
  const fresh = () => ({ picked: [], linesDone: false, mode: 'choose', choice: null, text: '', askDone: false, guesses: {}, done: false });
  let work = { ...fresh(), ...getState().sessions[key] };
  const save = () => update((s) => { s.sessions[key] = work; });
  const langName = LANGS.find(([id]) => id === audit.lang)[1];
  const box = h('div', { class: 'stack' });

  const bubble = (who, body, extra) => h('li', { class: `bubble is-${who}` }, h('p', { class: 'bubble-who' }, who === 'you' ? 'Candidate' : 'AI assistant'), h('p', {}, body), extra);

  function codeLines(lines, { pick } = {}) {
    const verdict = work.linesDone && pick ? scoreLines(audit, work.picked) : null;
    return h('ol', { class: `audit-code ${pick && !work.linesDone ? 'can-pick' : ''}`, 'aria-label': `${langName} code` }, lines.map((text, i) => {
      const n = i + 1;
      const flaw = verdict && audit.flaws.some((f) => f.lines.includes(n));
      const chosen = pick && work.picked.includes(n);
      const label = verdict ? (flaw ? (chosen ? 'found' : 'flawed') : chosen ? 'not a flaw' : '') : '';
      const state = `${chosen ? 'is-picked' : ''} ${verdict && flaw ? 'is-flaw' : ''} ${verdict && chosen && !flaw ? 'is-wrong' : ''}`;
      const inner = [h('code', {}, text || ' '), label && h('span', { class: 'line-tag' }, label)];
      if (!pick || work.linesDone) return h('li', { class: state }, h('div', { class: 'audit-line' }, inner));
      return h('li', { class: state }, h('button', { type: 'button', class: 'audit-line', 'aria-pressed': String(chosen), 'aria-label': `Line ${n}: ${text.trim() || 'blank'}`, onclick: () => {
        work.picked = chosen ? work.picked.filter((x) => x !== n) : [...work.picked, n].sort((a, b) => a - b);
        save(); draw(`[aria-label^="Line ${n}:"]`);
      } }, inner));
    }));
  }

  function askScore() { return work.mode === 'choose' ? (audit.followups[work.choice]?.best ? ASK_POINTS : 0) : gradeFollowup(work.text, audit.flaws).score; }

  function stepLines() {
    if (!work.linesDone) {
      return h('section', { class: 'stack' }, h('h3', {}, '1. Click the flawed lines'), h('p', {}, `This answer has ${audit.flaws.length === 1 ? 'one flaw' : `${audit.flaws.length} flaws`}. Select a line for each, in the code above. Each wrong line costs 10 points.`),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn btn-primary', disabled: !work.picked.length, onclick: () => { work.linesDone = true; save(); draw('#step-2'); } }, 'Check my lines'), h('span', { class: 'muted' }, work.picked.length ? `Selected: ${work.picked.join(', ')}` : 'No line selected')));
    }
    const { found, wrong, score } = scoreLines(audit, work.picked);
    return h('section', { class: 'stack' }, h('h3', {}, `1. Flawed lines: ${score} of ${LINE_POINTS}`),
      h('ul', { class: 'why' }, audit.flaws.map((f, i) => h('li', {}, h('strong', { class: found[i] ? 'good' : 'bad' }, `${found[i] ? '✓ Found' : '✗ Missed'}: ${f.title}`), ` (${f.lines.length === 1 ? 'line' : 'lines'} ${f.lines.join(', ')}). ${f.why}`))),
      wrong.length > 0 && h('p', { class: 'muted small' }, `Not flawed: ${wrong.length === 1 ? 'line' : 'lines'} ${wrong.join(', ')}.`));
  }

  function stepAsk() {
    const heading = h('h3', { id: 'step-2', tabindex: '-1' }, work.askDone ? `2. Your follow-up: ${askScore()} of ${ASK_POINTS}` : '2. Tell the AI what to change');
    if (work.askDone) {
      if (work.mode === 'choose') return h('section', { class: 'stack' }, heading, h('ul', { class: 'asks' }, audit.followups.map((f, i) => h('li', { class: f.best ? 'is-correct' : i === work.choice ? 'is-wrong' : '' }, h('p', {}, f.text), h('p', { class: 'small muted' }, `${f.best ? 'Best. ' : ''}${f.why}`)))));
      const g = gradeFollowup(work.text, audit.flaws);
      return h('section', { class: 'stack' }, heading, h('blockquote', {}, work.text), h('ul', { class: 'checks' }, g.checks.map((c) => h('li', { class: c.pass ? 'good' : 'bad' }, `${c.pass ? '✓' : '✗'} ${c.label}`))),
        h('p', {}, h('strong', {}, 'A strong follow-up: '), audit.followups.find((f) => f.best).text), h('p', { class: 'muted small' }, 'Written follow-ups are checked by fixed rules, which look for the cause, a failing input and a limit on the change.'));
    }
    const ready = () => (work.mode === 'choose' ? work.choice !== null : work.text.trim().length > 0);
    const send = h('button', { type: 'button', class: 'btn btn-primary', disabled: !ready(), onclick: () => { work.askDone = true; save(); draw('#step-3'); } }, 'Send follow-up');
    const text = h('textarea', { id: 'followup', rows: '5', oninput: () => { work.text = text.value; save(); send.disabled = !ready(); } });
    text.value = work.text;
    return h('section', { class: 'stack' }, heading, h('div', {}, segmented('Follow-up', [['choose', 'Choose a message'], ['write', 'Write my own']], work.mode, (m) => { work.mode = m; save(); draw(); })),
      work.mode === 'choose' ? h('fieldset', {}, h('legend', { class: 'sr-only' }, 'Follow-up message'), h('ol', { class: 'options' }, audit.followups.map((f, i) => h('li', {}, h('label', { class: 'option' }, h('input', { type: 'radio', name: 'followup', checked: work.choice === i, onchange: () => { work.choice = i; save(); send.disabled = false; } }), h('span', { class: 'option-text' }, f.text))))))
        : h('div', {}, h('label', { for: 'followup', class: 'field-label' }, 'Your message to the AI'), h('div', { class: 'editor' }, text), h('p', { class: 'muted small' }, 'Name the cause, give an input that fails, and limit what may change.')),
      h('div', {}, send));
  }

  function stepVerify() {
    const all = audit.cases.every((_, i) => work.guesses[i] !== undefined);
    const heading = h('h3', { id: 'step-3', tabindex: '-1' }, '3. Check five edge cases');
    if (!work.done) {
      const run = h('button', { type: 'button', class: 'btn btn-primary', disabled: !all, onclick: finish }, 'Run both versions');
      return h('section', { class: 'stack' }, heading, h('p', {}, 'The AI has sent the corrected code. Before you run it, predict what the first version did with each case.'),
        h('ol', { class: 'cases' }, audit.cases.map((c, i) => h('li', {}, h('p', {}, h('code', {}, describeArgs(audit, c.args))), h('p', { class: 'muted small' }, c.note),
          segmented(`First version, case ${i + 1}`, [['ok', 'Handled'], ['broken', 'Broken']], work.guesses[i], (v) => { work.guesses[i] = v; save(); run.disabled = !audit.cases.every((_, k) => work.guesses[k] !== undefined); })))), h('div', {}, run));
    }
    const rows = audit.cases.map((c, i) => { const before = checkCase(audit, audit.flawed, c); return { c, before, after: checkCase(audit, audit.patched, c), right: (work.guesses[i] === 'ok') === before.ok }; });
    return h('section', { class: 'stack' }, heading, h('p', {}, `Predictions: ${rows.filter((r) => r.right).length} of 5 correct. The corrected code passes ${rows.filter((r) => r.after.ok).length} of 5.`),
      h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Edge case results' }, h('table', { class: 'case-table' }, h('thead', {}, h('tr', {}, ['Case', 'Expected', 'First version', 'Corrected', 'Your prediction'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, rows.map(({ c, before, after, right }) => h('tr', {}, h('th', { scope: 'row' }, h('code', {}, describeArgs(audit, c.args)), h('small', {}, c.note)), h('td', {}, h('code', {}, literal(c.expected))),
          h('td', { class: before.ok ? 'good' : 'bad' }, `${before.ok ? '✓' : '✗'} `, h('code', {}, before.text)), h('td', { class: after.ok ? 'good' : 'bad' }, `${after.ok ? '✓' : '✗'} `, h('code', {}, after.text)), h('td', { class: right ? 'good' : 'bad' }, right ? '✓ Right' : '✗ Wrong')))))),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => { work = fresh(); save(); draw(); window.scrollTo(0, 0); } }, 'Start this audit again')));
  }

  function finish() {
    work.done = true;
    save();
    const lines = scoreLines(audit, work.picked);
    const ask = askScore();
    const right = audit.cases.filter((c, i) => (work.guesses[i] === 'ok') === checkCase(audit, audit.flawed, c).ok).length;
    const score = lines.score + ask + right * CASE_POINTS;
    const solved = lines.found.every(Boolean) && score >= 70;
    recordDebug({ id: audit.id, meta, title: `Audit: ${audit.title}`, score: score / 100, solved, labels: audit.flaws.map((f) => f.pattern), failure: { got: `Audit scored ${score} out of 100`, expected: 'Every flaw found, and 70 or more', why: lines.found.every(Boolean) ? 'the follow-up message and the edge-case predictions' : audit.flaws.filter((_, i) => !lines.found[i]).map((f) => `${f.title}. ${f.why}`).join(' ') } });
    draw();
    scoreSummary({ title: solved ? 'Audit passed' : 'Audit finished', score, total: 100, breakdown: [{ label: 'Flawed lines', score: lines.score, total: LINE_POINTS }, { label: 'Follow-up message', score: ask, total: ASK_POINTS }, { label: 'Edge-case predictions', score: right * CASE_POINTS, total: 5 * CASE_POINTS }], actions: [{ label: 'See the results', primary: true, onClick: () => box.querySelector('#step-3')?.scrollIntoView({ block: 'start' }) }] });
  }

  function draw(focus) {
    const [ask1, reply1, ask2, reply2] = audit.chat;
    const sent = work.mode === 'choose' ? audit.followups[work.choice]?.text : work.text;
    mount(box,
      h('ol', { class: 'chat' }, bubble('you', ask1.text), bubble('ai', reply1.text, codeLines(audit.flawed, { pick: true })), bubble('you', ask2.text), bubble('ai', reply2.text),
        work.askDone && bubble('you', sent), work.askDone && bubble('ai', audit.reply, codeLines(audit.patched))),
      stepLines(), work.linesDone && stepAsk(), work.askDone && stepVerify());
    if (focus) { const el = box.querySelector(focus); el?.focus({ preventScroll: !focus.startsWith('#') }); }
  }
  draw();
  append(root, [h('h2', {}, 'Audit the AI output'), h('p', { class: 'lead' }, 'The conversation is simulated. The AI sounds sure of itself, but its code is flawed, and so is at least one of its claims.'),
    h('div', { class: 'with-list' }, taskList(audits, audit, meta, getState().items), h('div', { class: 'card stack' },
      h('div', { class: 'brief' }, h('p', { class: 'muted small' }, `${audit.topic} · ${langName}`), h('h3', {}, audit.title), h('p', {}, audit.statement)), box))]);
}

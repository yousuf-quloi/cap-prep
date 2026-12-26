import { icon } from '../../components/icon.js';
import { h, append, mount, segmented } from '../../core/dom.js';
import { getState, update } from '../../core/store.js';
import { loadJSON } from '../../core/data.js';
import { playDialogue, playCaptions, speechSupported } from '../../core/speech.js';
import { practiceSet } from '../../components/practice-set.js';
import { setPicker } from './reading.js';

const FAILURES = {
  'no-voices': 'This browser has no speech voices installed.',
  silent: 'The browser did not produce any sound.',
  stalled: 'The audio stopped responding.',
  engine: 'The browser could not play the audio.',
};

/** getPlays/addPlay keep the count with the caller, so a reload does not hand out extra plays. cap may be Infinity. */
export function createPlayer(dialogue, { getCap, getPlays, addPlay, isLocked = () => false }) {
  let playback = null;
  let problem = null;
  const stage = h('div', { class: 'speakers' }, Object.entries(dialogue.speakers).map(([name, { role }]) =>
    h('div', { class: 'speaker', dataset: { name } }, h('span', { class: 'avatar', 'aria-hidden': 'true' }, name[0]), h('span', {}, h('strong', {}, name), h('small', {}, role)))));
  const caption = h('p', { class: 'caption', hidden: true });
  const controls = h('div', { class: 'player-controls' });
  const el = h('section', { class: 'card player', 'aria-label': `Audio: ${dialogue.title}` }, h('p', {}, dialogue.setting), stage, caption, controls);

  function setSpeaker(index) {
    const speaker = index === null ? null : dialogue.lines[index][0];
    stage.querySelectorAll('.speaker').forEach((s) => s.classList.toggle('is-speaking', s.dataset.name === speaker));
  }

  function finish(reason) {
    playback = null;
    problem = reason ?? null;
    caption.hidden = true;
    setSpeaker(null);
    draw();
  }

  function play(captions) {
    if (playback || getPlays() >= getCap()) return;
    problem = null;
    const handlers = {
      onStart: () => { addPlay(); draw(); },
      onLine: (i) => { setSpeaker(i); if (captions) { caption.hidden = false; caption.textContent = dialogue.lines[i][1]; } },
      onEnd: () => finish(),
      onError: finish,
    };
    // Captions start synchronously, so mark playback before draw() runs inside onStart.
    playback = { stop() {} };
    playback = (captions ? playCaptions : playDialogue)(dialogue, handlers);
    draw();
  }

  function draw() {
    const cap = getCap();
    const left = cap - getPlays();
    const used = getPlays();
    const status = playback ? 'Playing' : isLocked() ? `Played ${used} ${used === 1 ? 'time' : 'times'}`
      : cap === Infinity ? 'Unlimited plays' : left > 0 ? `${left} ${left === 1 ? 'play' : 'plays'} left` : 'No plays left';
    const blocked = Boolean(playback) || left <= 0;
    mount(controls,
      speechSupported() && h('button', { type: 'button', class: 'btn btn-primary', disabled: blocked, onclick: () => play(false) }, icon('play'), 'Play conversation'),
      playback && cap === Infinity && h('button', { type: 'button', class: 'btn', onclick: () => { playback.stop(); finish(); } }, 'Stop'),
      (problem || !speechSupported()) && h('button', { type: 'button', class: 'btn', disabled: blocked, onclick: () => play(true) }, 'Show as timed captions'),
      h('span', { class: 'muted', role: 'status' }, status),
      problem && h('p', { class: 'notice' }, `${FAILURES[problem]} You can use timed captions, which show one line at a time and count as a play.`));
  }
  draw();
  return { el, draw, stop() { playback?.stop(); playback = null; } };
}

export function transcriptView(dialogue) {
  const rows = dialogue.lines.map(([name, text]) => h('p', {}, h('strong', {}, `${name}: `), h('span', {}, text)));
  const el = h('section', { class: 'card transcript' }, h('h3', {}, 'Transcript'), rows);
  return { el, highlight: (line) => rows.forEach((row, i) => row.classList.toggle('is-evidence', i === line)) };
}

export async function renderListening(root, { meta, params }) {
  const { dialogues } = await loadJSON('stage1/listening.json');
  const q = params.get('q');
  const current = dialogues.find((d) => d.id === params.get('set') || d.questions.some((x) => x.id === q)) ?? dialogues[0];
  const key = `stage1.listening.${current.id}`;
  const session = getState().sessions[key] ?? { index: 0, plays: 0 };
  session.plays ??= 0;
  const capSetting = () => getState().settings.playCap;
  const submitted = () => current.questions.every((x) => session.checked?.[x.id]);
  const save = () => update((s) => { s.sessions[key] = session; });

  const player = createPlayer(current, {
    getCap: () => (submitted() ? Infinity : capSetting() || Infinity),
    getPlays: () => session.plays,
    addPlay: () => { session.plays += 1; save(); drawCap(); },
    isLocked: submitted,
  });

  const capEl = h('div', { class: 'row' });
  function drawCap() {
    const locked = session.plays > 0 && !submitted() && capSetting() > 0;
    mount(capEl, locked
      ? h('p', { class: 'muted small' }, `Limit set to ${capSetting() === 1 ? 'one play' : 'two plays'} until you submit.`)
      : segmented('Play limit', [[1, 'Play once'], [2, 'Max 2 plays'], [0, 'Unlimited']], capSetting(), (v) => { update((s) => { s.settings.playCap = v; }); player.draw(); }));
  }

  const transcriptSlot = h('div', {});
  let transcript = null;
  const set = practiceSet({
    key, title: 'Listening score', questions: current.questions, meta, params, mode: 'set', session,
    onShow(question, revealed) {
      if (!revealed) return;
      if (!transcript) { transcript = transcriptView(current); transcriptSlot.append(transcript.el); }
      transcript.highlight(question.evidenceLine);
    },
    onComplete() { player.stop(); player.draw(); drawCap(); drawRedo(); },
  });
  const redoSlot = h('div', { class: 'row' });
  function drawRedo() {
    mount(redoSlot, submitted() && h('button', { type: 'button', class: 'btn', onclick: set.restart }, 'Clear answers and redo this set'));
  }
  drawCap(); drawRedo();
  append(root, [h('h2', {}, 'Listening comprehension'), setPicker(dialogues, current, meta), capEl,
    h('div', { class: 'split is-even' }, h('div', { class: 'stack' }, player.el, transcriptSlot),
      h('div', { class: 'card' }, h('p', { class: 'muted small' }, 'Take notes as you listen. The transcript appears after you submit all four answers.'), set.el, redoSlot))]);
  return () => player.stop();
}

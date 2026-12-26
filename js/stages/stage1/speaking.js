import { icon } from '../../components/icon.js';
import { h, append, mount, formatClock } from '../../core/dom.js';
import { getState, update, recordItem } from '../../core/store.js';
import { loadJSON } from '../../core/data.js';
import { Timer, timerView } from '../../components/timer.js';
import { toast } from '../../components/modal.js';

export const PREP_SECONDS = 15;
export const SPEAK_SECONDS = 90;

/** Audio stays in memory for this visit only: localStorage is far too small for it. */
const recordings = new Map();
export const getRecording = (id) => recordings.get(id);

const micSupported = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

export function promptView(prompt) {
  return h('div', { class: 'speaking-prompt' }, h('p', { class: 'muted small' }, prompt.type), h('p', { class: 'prompt' }, prompt.prompt),
    prompt.images && h('div', { class: 'image-pair' }, prompt.images.map((img) =>
      h('figure', {}, h('img', { src: img.src, alt: img.alt, width: '480', height: '300' }), h('figcaption', {}, img.caption)))));
}

/** Prep, then speak, then done. onStart fires when the take begins; onFinish(seconds) when it ends. */
export function createStudio(prompt, { recordingKey = prompt.id, onStart = () => {}, onSpeak = () => {}, onFinish, allowRetake = true, finishedSeconds = null }) {
  const el = h('div', { class: 'studio' });
  let timer = null;
  let stream = null;
  let recorder = null;
  let phase = 'idle';
  let disposed = false;
  let useMic = micSupported();

  function releaseMic() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  async function begin() {
    phase = 'starting';
    draw();
    if (useMic) {
      // Ask before the clock starts, so the permission prompt does not use up preparation time.
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        useMic = false;
        toast('The microphone is not available, so this take will not be recorded.');
      }
      if (disposed) { releaseMic(); return; }
    }
    onStart();
    phase = 'prep';
    timer = new Timer({ seconds: PREP_SECONDS, onEnd: speak }).start();
    draw();
  }

  function speak() {
    timer.stop();
    phase = 'speak';
    if (stream) {
      try {
        const chunks = [];
        const old = recordings.get(recordingKey);
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        recorder.onstop = () => {
          releaseMic();
          if (!chunks.length) return;
          if (old) URL.revokeObjectURL(old);
          recordings.set(recordingKey, URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType })));
          if (!disposed && phase === 'done') draw();
        };
        recorder.start();
      } catch {
        recorder = null;
        releaseMic();
        toast('Recording could not start. The timer will still run.');
      }
    }
    timer = new Timer({ seconds: SPEAK_SECONDS, onEnd: finish }).start();
    onSpeak();
    draw();
  }

  function finish() {
    if (phase !== 'speak') return;
    finishedSeconds = Math.min(SPEAK_SECONDS, Math.round(timer.elapsed));
    timer.stop();
    phase = 'done';
    if (recorder?.state === 'recording') recorder.stop(); else releaseMic();
    onFinish(finishedSeconds);
    if (!disposed) draw();
  }

  function draw() {
    if (phase === 'prep' || phase === 'speak') {
      const prep = phase === 'prep';
      mount(el, timerView(timer, { label: prep ? 'Prepare' : stream ? 'Speak, recording' : 'Speak', warnAt: prep ? [] : [45, 10] }),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: prep ? speak : finish }, prep ? 'Start speaking now' : 'Finish'));
      return;
    }
    if (finishedSeconds !== null) {
      const s = finishedSeconds;
      const advice = s < 45 ? 'Under 45 seconds. Add one point or a concrete example.' : 'Within the 45 to 90 second range.';
      const url = recordings.get(recordingKey);
      mount(el, h('p', {}, h('strong', {}, `You spoke for ${formatClock(s)}. `), advice),
        url && h('audio', { controls: true, src: url, 'aria-label': 'Your recording' }),
        url && h('p', { class: 'muted small' }, 'The recording never leaves this tab and is gone when you close it.'),
        allowRetake && h('button', { type: 'button', class: 'btn', onclick: () => { finishedSeconds = null; begin(); } }, 'Record another take'));
      return;
    }
    mount(el, h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn btn-primary', disabled: phase === 'starting', onclick: begin }, icon('mic'), phase === 'starting' ? 'Waiting for the microphone' : 'Start: 15 s to prepare'),
      micSupported() ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: useMic, onchange: (e) => { useMic = e.target.checked; } }), 'Record me for playback')
        : h('span', { class: 'muted small' }, 'Recording needs a microphone and a localhost or https address.')));
  }
  draw();
  return {
    el,
    stop() {
      if (phase === 'speak') finish();
      disposed = true;
      timer?.stop();
      if (recorder?.state !== 'recording') releaseMic();
    },
  };
}

/** Four self-ratings, 1 to 4. */
export function rubricView(rubric, saved = {}, onSave) {
  const ratings = { ...saved };
  const button = h('button', { type: 'button', class: 'btn btn-primary', disabled: !rubric.every((r) => ratings[r.id]), onclick: () => { onSave(ratings); button.textContent = 'Saved'; } }, 'Save self-check');
  return h('section', { class: 'rubric' }, h('h3', {}, 'Self-check'), rubric.map((row) =>
    h('fieldset', {}, h('legend', {}, row.label), h('div', { class: 'levels' }, row.levels.map((text, i) =>
      h('label', {}, h('input', { type: 'radio', name: `rubric-${row.id}`, checked: ratings[row.id] === i + 1,
        onchange: () => { ratings[row.id] = i + 1; button.textContent = 'Save self-check'; button.disabled = !rubric.every((r) => ratings[r.id]); } }), h('span', {}, h('strong', {}, String(i + 1)), ` ${text}`)))))), button);
}

const PARTS = ['Direct answer', 'Points', 'Example', 'Wrap-up'];
export const outlineView = (prompt) => h('details', { class: 'outline' }, h('summary', {}, 'Show a sample outline'),
  h('dl', {}, prompt.outline.flatMap((text, i) => [h('dt', {}, PARTS[i]), h('dd', {}, text)])));

export function saveRating(prompt, rubric, ratings, meta) {
  const sum = rubric.reduce((total, r) => total + ratings[r.id], 0);
  recordItem({ id: prompt.id, stage: meta.stage, section: 'speaking', score: sum / (rubric.length * 4) });
  update((s) => { s.sessions[`rubric.${prompt.id}`] = { ...ratings }; });
}

export async function renderSpeaking(root, { meta, params }) {
  const { prompts, rubric } = await loadJSON('stage1/speaking.json');
  const current = prompts.find((p) => p.id === params.get('set')) ?? prompts[0];
  const { items, sessions } = getState();
  const rubricSlot = h('div', {});
  const showRubric = () => mount(rubricSlot, rubricView(rubric, sessions[`rubric.${current.id}`], (r) => saveRating(current, rubric, r, meta)));
  const studio = createStudio(current, { onStart: () => mount(rubricSlot), onFinish: showRubric });
  if (items[current.id]) showRubric();
  append(root, [h('h2', {}, 'Speaking studio'),
    h('p', { class: 'lead' }, 'Answer directly, give two or three points, add one concrete example, then wrap up.'),
    h('div', { class: 'with-list' }, promptList(prompts, current, meta, items),
      h('div', { class: 'card stack' }, promptView(current), studio.el, rubricSlot, outlineView(current)))]);
  return () => studio.stop();
}

export const promptList = (prompts, current, meta, items) => h('nav', { class: 'prompt-list', 'aria-label': 'Prompts' }, prompts.map((p, i) =>
  h('a', { href: `${meta.route}?set=${p.id}`, 'aria-current': p === current ? 'true' : null },
    h('span', {}, `${i + 1}. ${p.title ?? p.type}`), h('small', {}, items[p.id] ? `Best ${Math.round(items[p.id].best * 100)}%` : 'Not tried'))));

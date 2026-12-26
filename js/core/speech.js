/** Multi-speaker playback on top of speechSynthesis. */
const FEMALE = /female|zira|samantha|heera|neerja|veena|raveena|susan|hazel|karen|moira|tessa|aria|jenny|sonia|libby|fiona|victoria|google uk english female|google us english/i;
const MALE = /\bmale|david|mark|ravi|prabhat|daniel|george|rishi|alex|fred|guy|ryan|thomas|james|google uk english male/i;

export const speechSupported = () => 'speechSynthesis' in window;

function getVoices() {
  return new Promise((resolve) => {
    const now = speechSynthesis.getVoices();
    if (now.length) return resolve(now);
    const finish = () => { clearTimeout(timer); resolve(speechSynthesis.getVoices()); };
    const timer = setTimeout(finish, 1500);
    speechSynthesis.addEventListener('voiceschanged', finish, { once: true });
  });
}

/** Give each speaker a different voice where possible, and a different pitch always. */
function castVoices(speakers, voices) {
  const region = (v) => ['en-in', 'en-gb', 'en-us'].indexOf(v.lang.toLowerCase().replace('_', '-'));
  const english = voices.filter((v) => /^en/i.test(v.lang))
    .sort((a, b) => (region(a) + 1 || 9) - (region(b) + 1 || 9));
  const used = new Set();
  const cast = {};
  Object.entries(speakers).forEach(([name, { voice: gender }], index) => {
    const isFemale = (v) => FEMALE.test(v.name);
    const fits = (v) => (gender === 'female' ? isFemale(v) : MALE.test(v.name) && !isFemale(v));
    const pick = english.find((v) => fits(v) && !used.has(v)) || english.find(fits)
      || english.find((v) => !used.has(v)) || english[0];
    if (pick) used.add(pick);
    const matched = pick && fits(pick);
    const base = matched ? 1 : gender === 'female' ? 1.25 : 0.75;
    cast[name] = { voice: pick, pitch: base + (index % 3) * 0.08, rate: 0.96 + (index % 2) * 0.05 };
  });
  return cast;
}

/** Returns { stop }. onStart fires only once sound has really begun, so a silent failure costs no play. */
export function playDialogue(dialogue, { onStart, onLine, onEnd, onError }) {
  let stopped = false;
  let started = false;
  let current; // keeps a reference: Chrome drops events for collected utterances
  let watchdog;

  const fail = (reason) => {
    if (stopped) return;
    stopped = true;
    clearTimeout(watchdog);
    speechSynthesis.cancel();
    onError(reason);
  };

  (async () => {
    speechSynthesis.cancel();
    const voices = await getVoices();
    if (stopped) return;
    if (!voices.length) return fail('no-voices');
    const cast = castVoices(dialogue.speakers, voices);

    const speak = (index) => {
      if (stopped) return;
      if (index >= dialogue.lines.length) { stopped = true; onEnd(); return; }
      const [speaker, text] = dialogue.lines[index];
      current = new SpeechSynthesisUtterance(text);
      const { voice, pitch, rate } = cast[speaker];
      if (voice) { current.voice = voice; current.lang = voice.lang; } else current.lang = 'en-GB';
      current.pitch = pitch;
      current.rate = rate;
      current.onstart = () => {
        clearTimeout(watchdog);
        if (stopped) return;
        if (!started) { started = true; onStart(); }
        onLine(index);
        // Some engines never fire "end". Allow three times the expected length, then report it.
        watchdog = setTimeout(() => fail('stalled'), 8000 + text.length * 200);
      };
      current.onend = () => { clearTimeout(watchdog); if (!stopped) setTimeout(() => speak(index + 1), 280); };
      current.onerror = () => fail('engine');
      watchdog = setTimeout(() => fail('silent'), 6000);
      speechSynthesis.speak(current);
    };
    speak(0);
  })();

  return { stop() { stopped = true; clearTimeout(watchdog); speechSynthesis.cancel(); } };
}

/** Same contract as playDialogue, but shows each line on screen at speaking speed. */
export function playCaptions(dialogue, { onStart, onLine, onEnd }) {
  let timer;
  const next = (index) => {
    if (index >= dialogue.lines.length) return onEnd();
    onLine(index);
    const words = dialogue.lines[index][1].split(/\s+/).length;
    timer = setTimeout(() => next(index + 1), 700 + words * 380);
  };
  onStart();
  next(0);
  return { stop() { clearTimeout(timer); } };
}

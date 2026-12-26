/** All persistence lives here: one versioned localStorage key, one shape. */
const KEY = 'exceller-prep:v1';

const defaults = () => ({
  version: 1,
  settings: { theme: null, examSlot: null, playCap: 2 },
  items: {},       // itemId -> { stage, section, score 0..1, best 0..1, attempts, at }
  mistakes: {},    // itemId -> snapshot, so the dashboard needs no stage content
  bookmarks: {},   // itemId -> snapshot
  sessions: {},    // setKey -> in-progress practice answers
  patterns: {},    // itemId -> { labels, solved, fails, at }: which kinds of bug an item tests
  drafts: {},      // promptId -> { subject, body }
  exam: null,      // the running mock exam, if any
  full: null,      // the running full simulation, if any: { id, startedAt, step, phase, breakUntil, results }
  fullHistory: [], // newest first, last 5
  examHistory: [], // newest first, last 10 per stage
});

let state = load();
const listeners = new Set();
let persistFailed = false;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && saved.version === 1) {
      const base = defaults();
      return { ...base, ...saved, settings: { ...base.settings, ...saved.settings } };
    }
  } catch { /* unreadable or blocked storage: start clean */ }
  return defaults();
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    persistFailed = false;
  } catch {
    if (!persistFailed) window.dispatchEvent(new CustomEvent('store:unsaved'));
    persistFailed = true;
  }
}

const notify = () => listeners.forEach((fn) => fn(state));

export const getState = () => state;

export function update(mutate) {
  mutate(state);
  save();
  notify();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function resetProgress() {
  const { settings } = state;
  state = { ...defaults(), settings };
  save();
  notify();
}

// Keep two open tabs in step.
window.addEventListener('storage', (event) => {
  if (event.key === KEY || event.key === null) { state = load(); notify(); }
});

/** Record any scored item. score is 0..1. */
export function recordItem({ id, stage, section, score }) {
  update((s) => {
    const previous = s.items[id];
    s.items[id] = {
      stage, section, score,
      best: Math.max(score, previous?.best ?? 0),
      attempts: (previous?.attempts ?? 0) + 1,
      at: Date.now(),
    };
  });
}

/** Record an MCQ. Wrong answers enter the mistake log; a later correct answer clears them. */
export function recordAnswer(question, chosen, meta) {
  const correct = chosen === question.answer;
  recordItem({ id: question.id, stage: meta.stage, section: meta.section, score: correct ? 1 : 0 });
  update((s) => {
    const previous = s.mistakes[question.id];
    if (correct) {
      if (previous) previous.cleared = true;
      return;
    }
    s.mistakes[question.id] = {
      ...snapshot(question, meta),
      chosen: chosen === undefined ? null : question.options[chosen],
      correct: question.options[question.answer],
      explanation: question.explanation || question.why[question.answer],
      count: (previous?.count ?? 0) + 1,
      cleared: false,
      at: Date.now(),
    };
  });
  return correct;
}

function snapshot(question, meta) {
  return {
    prompt: question.sentence || question.prompt,
    ...(question.code && { code: question.code }),
    stage: meta.stage, section: meta.section, sectionTitle: meta.sectionTitle,
    href: `${meta.route}?q=${question.id}`,
  };
}

/**
 * Record open-ended work: the score, any bug patterns it tests, and a mistake-log entry until it is solved.
 * failure: { got, expected, why? }. why replaces the list of patterns in the log.
 */
export function recordDebug({ id, meta, title, score, solved, labels, failure }) {
  recordItem({ id, stage: meta.stage, section: meta.section, score });
  update((s) => {
    const before = s.patterns[id];
    if (labels.length) s.patterns[id] = { labels, solved: solved || Boolean(before?.solved), fails: (before?.fails ?? 0) + (solved ? 0 : 1), at: Date.now() };
    const logged = s.mistakes[id];
    if (solved) { if (logged) logged.cleared = true; return; }
    s.mistakes[id] = {
      prompt: title, stage: meta.stage, section: meta.section, sectionTitle: meta.sectionTitle, href: `${meta.route}?id=${id}`,
      terms: ['Result', 'Expected', failure.why ? 'Work on' : 'Bug patterns'], chosen: failure.got, correct: failure.expected, explanation: failure.why ?? labels.join(', '),
      count: (logged?.count ?? 0) + 1, cleared: false, at: Date.now(),
    };
  });
}

function closeStage(s, result) {
  const { full } = s;
  full.results[full.stages[full.step]] = result;
  full.step += 1;
  if (full.step < full.stages.length) { full.phase = 'break'; full.breakUntil = Date.now() + full.breakSeconds * 1000; return; }
  const { id, startedAt, stages, results } = full;
  s.fullHistory = [{ id, startedAt, finishedAt: Date.now(), stages, results }, ...s.fullHistory].slice(0, 5);
  s.full = null;
}
/** Leaves out the current stage of a full simulation. */
export const skipFullStage = () => update((s) => { if (s.full && !s.exam) closeStage(s, { skipped: true, score: 0, total: 0 }); });

/** Ends the running exam and files its report. Each stage keeps its own last 10. */
export function archiveExam(report) {
  update((s) => {
    s.exam = null;
    // Inside a full simulation, the result also moves it on to the break, or to the end.
    if (s.full?.phase === 'stage' && s.full.stages[s.full.step] === report.stage) closeStage(s, { score: report.score, total: report.total, reportId: report.id, reason: report.reason, seconds: Math.round((report.finishedAt - report.startedAt) / 1000) });
    const others = s.examHistory.filter((r) => r.id !== report.id);
    const kept = [report, ...others.filter((r) => r.stage === report.stage)].slice(0, 10);
    s.examHistory = [...kept, ...others.filter((r) => r.stage !== report.stage)].sort((a, b) => b.startedAt - a.startedAt);
  });
}

export const isBookmarked = (id) => Boolean(state.bookmarks[id]);

export function toggleBookmark(question, meta) {
  update((s) => {
    if (s.bookmarks[question.id]) delete s.bookmarks[question.id];
    else s.bookmarks[question.id] = { ...snapshot(question, meta), at: Date.now() };
  });
  return isBookmarked(question.id);
}

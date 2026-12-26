import { newPad, padIsEmpty, tracePad } from '../../components/trace-pad.js';

export const metaFor = (stage, topic) => ({
  stage: stage.id, section: topic, sectionTitle: stage.sections.find((s) => s.id === topic).title, route: `#/${stage.id}/drill`,
});

/** A scratchpad beside every pseudocode question, kept in session.scratch. */
export const scratchpad = (session, save) => (question) => {
  if (question.topic !== 'pseudocode') return null;
  session.scratch ??= {};
  const pad = session.scratch[question.id] ?? newPad();
  return tracePad(pad, { onChange: () => { session.scratch[question.id] = pad; save(); } });
};

/** In a report, show what was written during the exam, if anything was. */
export const savedScratchpad = (scratch) => (question) =>
  (padIsEmpty(scratch?.[question.id]) ? null : tracePad(scratch[question.id], { readOnly: true }));

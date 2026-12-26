import { getState } from './store.js';

/** What happens on screen after a stage exam is scored. Shared by every stage. */
export const refresh = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
export function goTo(hash) { if (location.hash === hash) refresh(); else location.hash = hash; }

let pending = null;
/** inFull: the exam was part of a full simulation, which shows its own break or report instead. */
export function showReport({ stage, report, summary, inFull }) {
  pending = inFull ? null : summary;
  if (!inFull) goTo(`#/${stage.id}/exam?report=${report.id}`);
  else goTo(getState().full ? '#/full' : `#/full?report=${getState().fullHistory[0].id}`);
}
/** Call when a report page has been built: opens the score summary once. */
export function openPendingSummary() { if (pending) { const show = pending; pending = null; setTimeout(show); } }

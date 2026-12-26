import { getState, update } from '../core/store.js';
import { scoreSummary } from './modal.js';
import { createMcqSet } from './mcq.js';

/** A practice set whose answers survive a reload. */
export function practiceSet({ key, title, questions, meta, params, mode = 'each', onShow, onComplete, aside, session = getState().sessions[key] ?? { index: 0 } }) {
  const save = () => update((s) => { s.sessions[key] = session; });
  // "Retry question" links from the mistake log open the question unanswered, once.
  if (params.get('retry') && mode === 'each') {
    const id = params.get('q');
    delete session.answers?.[id];
    delete session.checked?.[id];
    save();
    history.replaceState(null, '', `${meta.route}?q=${id}`);
  }
  const set = createMcqSet({
    questions, meta, session, mode, onShow, aside, startId: params.get('q'), onSave: save,
    onComplete(result) {
      onComplete?.(result);
      const bySkill = new Map();
      for (const q of questions) {
        const name = q.rule ?? q.skill;
        const row = bySkill.get(name) ?? { label: name, score: 0, total: 0 };
        row.total += 1;
        row.score += session.answers[q.id] === q.answer ? 1 : 0;
        bySkill.set(name, row);
      }
      scoreSummary({
        title, ...result, breakdown: [...bySkill.values()],
        actions: [{ label: 'Start again', onClick: restart }, { label: 'Review answers', primary: true }],
      });
    },
  });
  function restart() {
    Object.assign(session, { index: 0, answers: {}, checked: {}, scratch: {}, plays: 0 });
    save();
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  return { ...set, session, save, restart };
}

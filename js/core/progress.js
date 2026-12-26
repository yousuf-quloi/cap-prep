import { getState } from './store.js';

/** done: share attempted. score: share of all marks earned, so unattempted items count as zero. */
export function sectionProgress(stage, section) {
  const items = Object.values(getState().items).filter((i) => i.stage === stage.id && i.section === section.id);
  const latest = section.unit === 'questions';
  return {
    attempted: Math.min(items.length, section.items),
    total: section.items,
    done: Math.min(1, items.length / section.items),
    score: Math.min(1, items.reduce((sum, i) => sum + (latest ? i.score : i.best), 0) / section.items),
  };
}

/** Sections may carry a weight in the manifest. Without one, they count equally. */
function weighted(stage, parts, key) {
  const weights = stage.sections.map((s) => s.weight ?? 1);
  return parts.reduce((sum, part, i) => sum + part[key] * weights[i], 0) / weights.reduce((a, b) => a + b, 0);
}

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

export function stageProgress(stage) {
  const parts = stage.sections.map((section) => sectionProgress(stage, section));
  return { done: weighted(stage, parts, 'done'), score: weighted(stage, parts, 'score') };
}

export function overallReadiness(stages) {
  return mean(stages.filter((s) => s.status === 'ready').map((s) => stageProgress(s).score));
}

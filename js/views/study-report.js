import { percent } from '../core/dom.js';
import { getState } from '../core/store.js';
import { overallReadiness, sectionProgress, stageProgress } from '../core/progress.js';

export function clearance(manifest, result) {
  const { pass, borderline } = manifest.fullExam;
  if (!result || result.skipped) return { id: 'none', label: 'Not taken', icon: '–' };
  if (!result.total) return { id: 'none', label: 'Not scored', icon: '–' };
  const value = percent(result.score, result.total);
  return value >= pass ? { id: 'pass', label: 'Pass', icon: '✓' } : value >= borderline ? { id: 'borderline', label: 'Borderline', icon: '!' } : { id: 'needs-work', label: 'Needs work', icon: '✗' };
}

const pct = (x) => Math.round(x * 100);
/** Everything worth keeping from this browser, as plain data. simulation is optional. */
export function studyReport(manifest, simulation) {
  const { mistakes, patterns, examHistory, settings } = getState();
  return {
    title: `${manifest.app}: study report`, createdAt: new Date().toISOString(), examSlot: settings.examSlot,
    note: 'Unofficial practice results. Thresholds and scores are estimates.',
    readinessPercent: pct(overallReadiness(manifest.stages)),
    stages: manifest.stages.map((stage) => ({ stage: stage.title, attemptedPercent: pct(stageProgress(stage).done), earnedPercent: pct(stageProgress(stage).score), sections: stage.sections.map((s) => { const p = sectionProgress(stage, s); return { section: s.title, attempted: p.attempted, total: p.total, earnedPercent: pct(p.score) }; }) })),
    simulation: simulation ? { startedAt: new Date(simulation.startedAt).toISOString(), finishedAt: new Date(simulation.finishedAt).toISOString(), passPercent: manifest.fullExam.pass, borderlinePercent: manifest.fullExam.borderline,
      stages: manifest.stages.map((stage) => { const r = simulation.results[stage.id]; return { stage: stage.title, role: manifest.fullExam.gates.includes(stage.id) ? 'elimination gate' : 'higher offers', score: r?.total ? r.score : null, total: r?.total || null, result: clearance(manifest, r).label, secondsUsed: r?.seconds ?? null }; }) } : null,
    exams: examHistory.map((r) => ({ stage: manifest.stages.find((s) => s.id === r.stage)?.title, startedAt: new Date(r.startedAt).toISOString(), score: r.score, total: r.total })),
    errorPatterns: Object.values(patterns).map(({ labels, solved, fails }) => ({ patterns: labels, solved, failedSubmissions: fails })),
    openMistakes: Object.values(mistakes).filter((m) => !m.cleared).map((m) => ({ section: m.sectionTitle, question: m.prompt.replace(/\[\[|\]\]/g, ''), result: m.chosen, expected: m.correct, explanation: m.explanation, timesMissed: m.count })),
  };
}

export function downloadJSON(data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `exceller-study-report-${data.createdAt.slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

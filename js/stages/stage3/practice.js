import { h, append } from '../../core/dom.js';
import { getState, update, recordDebug } from '../../core/store.js';
import { loadJSON } from '../../core/data.js';
import { Timer, timerView } from '../../components/timer.js';
import { toast } from '../../components/modal.js';
import { createWorkbench } from './workbench.js';
import { guidePanel } from './panels.js';
import { failureOf } from './report.js';

const LANG_KEY = 'stage3.lang';

export async function renderPractice(root, { stage, params, meta }) {
  const [{ challenges }, { patterns }] = await Promise.all([loadJSON('stage3_debugging.json'), loadJSON('stage3/guide.json')]);
  const index = Math.max(0, challenges.findIndex((c) => c.id === params.get('id')));
  const challenge = challenges[index];
  const key = `stage3.${challenge.id}`;
  const { sessions } = getState();
  const total = stage.exam.minutes * 60;
  const work = { lang: sessions[LANG_KEY] ?? 'cpp', code: {}, hints: 0, left: total, ...sessions[key] };
  const save = () => update((s) => { s.sessions[key] = work; s.sessions[LANG_KEY] = work.lang; });

  // The clock starts with the first edit. In practice it is a guide, not a cut-off.
  const timer = new Timer({ seconds: total, onEnd: () => { work.left = 0; save(); toast('20 minutes are up. You can keep working on this challenge.'); } });
  timer.left = work.left;
  const clock = h('div', { class: 'practice-clock' }, timerView(timer, { label: 'Time left', warnAt: [300, 60] }),
    h('button', { type: 'button', class: 'link small', onclick: () => { timer.stop(); timer.left = total; work.left = total; save(); timer.tick(); } }, 'Restart clock'));

  const bench = createWorkbench({
    challenge, work, mode: 'practice', patterns, timer: clock, onSave: save,
    onEdit: () => { if (work.left > 0) timer.start(); },
    onSubmit(verdict, points) {
      if (verdict.solved) { timer.stop(); work.left = timer.left; save(); }
      recordDebug({ id: challenge.id, meta, title: challenge.title, score: points / 100, solved: verdict.solved, labels: challenge.bugs.map((b) => patterns[b.pattern]), failure: failureOf(challenge, verdict) });
    },
  });
  const link = (c, label) => c && h('a', { class: 'btn', href: `#/${stage.id}/practice?id=${c.id}` }, label);
  append(root, [await guidePanel(), bench.el, h('div', { class: 'row' }, h('a', { class: 'btn', href: `#/${stage.id}` }, 'All challenges'), link(challenges[index - 1], 'Previous challenge'), link(challenges[index + 1], 'Next challenge'))]);
  return () => { bench.stop(); timer.stop(); if (sessions[key] || Object.keys(work.code).length) { work.left = timer.left; save(); } };
}

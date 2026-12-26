import { icon } from './icon.js';
import { h, formatClock } from '../core/dom.js';

/**
 * Countdown based on a wall-clock deadline, so it stays right in background tabs.
 * new Timer({ seconds: 90, onEnd }) or new Timer({ deadline: epochMs, seconds: total, onEnd })
 */
export class Timer {
  constructor({ seconds, deadline = null, onTick, onEnd }) {
    this.total = seconds;
    this.left = seconds;
    this.deadline = deadline;
    this.onEnd = onEnd;
    this.tickers = new Set(onTick ? [onTick] : []);
    this.handle = null;
  }
  get remaining() { return this.handle ? Math.max(0, (this.deadline - Date.now()) / 1000) : this.left; }
  get elapsed() { return this.total - this.remaining; }
  start() {
    if (this.handle) return this;
    this.deadline ??= Date.now() + this.left * 1000;
    this.handle = setInterval(() => this.tick(), 200);
    this.tick();
    return this;
  }
  tick() {
    const { remaining } = this;
    this.tickers.forEach((fn) => fn(remaining, this.total));
    if (remaining <= 0 && this.handle) { this.stop(); this.onEnd?.(); }
  }
  stop() {
    this.left = this.remaining;
    clearInterval(this.handle);
    this.handle = null;
    this.deadline = null;
    return this;
  }
}

/** Visible clock with a depleting bar. warnAt lists seconds at which a screen reader hears the time left. */
export function timerView(timer, { label, warnAt = [] }) {
  const clock = h('span', { class: 'timer-clock' }, formatClock(timer.remaining));
  const bar = h('span', {});
  const live = h('span', { class: 'sr-only', 'aria-live': 'polite' });
  const el = h('div', { class: 'timer', role: 'timer', 'aria-label': label },
    h('span', { class: 'timer-label' }, icon('timer'), label), clock, h('span', { class: 'timer-bar', 'aria-hidden': 'true' }, bar), live);
  const said = new Set(warnAt.filter((s) => timer.remaining < s));
  const draw = (remaining, total) => {
    clock.textContent = formatClock(remaining);
    bar.style.width = `${(remaining / total) * 100}%`;
    el.classList.toggle('is-low', remaining <= Math.max(10, total * 0.1));
    for (const s of warnAt) if (remaining <= s && !said.has(s)) { said.add(s); live.textContent = `${formatClock(s)} left`; }
  };
  timer.tickers.add(draw);
  draw(timer.remaining, timer.total);
  return el;
}

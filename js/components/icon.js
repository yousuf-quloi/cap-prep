import { svg } from './svg.js';

/** Line icons on a 24 × 24 grid, drawn after the Lucide set (ISC licence). Inline, so nothing is downloaded. */
const P = (d) => ['path', { d }];
const C = (cx, cy, r) => ['circle', { cx, cy, r }];
const R = (x, y, width, height, rx = 2) => ['rect', { x, y, width, height, rx }];
const ICONS = {
  dashboard: [R(3, 3, 7, 9, 1.5), R(14, 3, 7, 5, 1.5), R(14, 12, 7, 9, 1.5), R(3, 16, 7, 5, 1.5)],
  chat: [P('M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z')],
  cpu: [R(4, 4, 16, 16), R(9, 9, 6, 6, 1), P('M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2')],
  bug: [P('m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 1 1 6 0v1M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6M12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4')],
  code: [P('m16 18 6-6-6-6M8 6l-6 6 6 6')],
  shapes: [P('M12 3 7.5 10h9z'), R(3, 14, 7, 7, 1), C(17.5, 17.5, 3.5)],
  sun: [C(12, 12, 4), P('M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41')],
  moon: [P('M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z')],
  clock: [C(12, 12, 10), P('M12 6v6l4 2')],
  timer: [P('M10 2h4M12 14l3-3'), C(12, 14, 8)],
  calendar: [R(3, 4, 18, 18), P('M16 2v4M8 2v4M3 10h18')],
  play: [P('m6 3 14 9-14 9z')],
  reset: [P('M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5')],
  bookmark: [P('m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z')],
  right: [C(12, 12, 10), P('m9 12 2 2 4-4')],
  wrong: [C(12, 12, 10), P('m15 9-6 6M9 9l6 6')],
  chevron: [P('m9 18 6-6-6-6')],
  arrow: [P('M5 12h14M12 5l7 7-7 7')],
  book: [P('M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z')],
  headphones: [P('M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3')],
  mic: [P('M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3ZM19 10v2a7 7 0 0 1-14 0v-2M12 19v3')],
  mail: [R(2, 4, 20, 16), P('m22 7-10 6L2 7')],
  users: [P('M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75'), C(9, 7, 4)],
  person: [P('M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 11l2 2 4-4'), C(9, 7, 4)],
  pen: [P('M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z')],
  sparkles: [P('m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3Z')],
  layers: [P('M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5')],
  target: [C(12, 12, 10), C(12, 12, 6), C(12, 12, 2)],
  database: [['ellipse', { cx: 12, cy: 5, rx: 9, ry: 3 }], P('M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0')],
  box: [P('M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16ZM3.3 7l8.7 5 8.7-5M12 22V12')],
  server: [R(2, 2, 20, 8), R(2, 14, 20, 8), P('M6 6h.01M6 18h.01')],
  branch: [P('M6 3v12M18 9a9 9 0 0 1-9 9'), C(18, 6, 3), C(6, 18, 3)],
  terminal: [P('m4 17 6-6-6-6M12 19h8')],
  grid: [R(3, 3, 18, 18), P('M3 9h18M3 15h18M9 3v18M15 3v18')],
  move: [P('m5 9-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20')],
  bulb: [P('M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4')],
  search: [C(11, 11, 8), P('m21 21-4.3-4.3')],
  download: [P('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3')],
  print: [P('M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z')],
  alert: [P('M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01')],
  chart: [P('M3 3v18h18M8 17v-5M13 17V7M18 17v-8')],
  steps: [P('M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11')],
};

/** Decorative by default: the text beside it carries the meaning. */
export const icon = (name, className = '') => svg('svg', { viewBox: '0 0 24 24', class: `icon ${className}`, 'aria-hidden': 'true', focusable: 'false' }, ICONS[name].map(([tag, attrs]) => svg(tag, attrs)));

/** Which icon stands for which page or topic. The same thing always has the same icon. */
const PAGES = {
  dashboard: 'dashboard', stage1: 'chat', stage2: 'cpu', stage3: 'bug', stage4: 'code', stage5: 'shapes', full: 'timer', '': 'dashboard',
  notes: 'book', grammar: 'pen', reading: 'book', listening: 'headphones', speaking: 'mic', email: 'mail', situational: 'users',
  'ai-notes': 'sparkles', 'cs-notes': 'terminal', flashcards: 'layers', drill: 'target', ai: 'sparkles', pseudocode: 'terminal', dsa: 'branch', oop: 'box', dbms: 'database', systems: 'server',
  guide: 'bulb', prompts: 'pen', audits: 'search', coding: 'code', motion: 'move', grid: 'grid', logic: 'shapes', profile: 'person',
};
export const pageIcon = (id) => icon(PAGES[id] ?? 'target');
export const iconTile = (id) => { const tile = document.createElement('span'); tile.className = 'icon-tile'; tile.append(pageIcon(id)); return tile; };

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v);
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** Radar chart. axes: [{ label, value 0..100 }]. Pair it with a table: the picture alone is not enough to read values. */
export function radar(axes, { size = 380, target } = {}) {
  const centre = size / 2;
  const radius = size * 0.31;
  const point = (i, share) => { const a = (Math.PI * 2 * i) / axes.length - Math.PI / 2; return [centre + Math.cos(a) * radius * share, centre + Math.sin(a) * radius * share]; };
  const ring = (share) => axes.map((_, i) => point(i, share).map((n) => n.toFixed(1)).join()).join(' ');
  return svg('svg', { viewBox: `-60 24 ${size + 120} ${size - 40}`, class: 'radar', role: 'img', 'aria-label': `Radar chart. ${axes.map((a) => `${a.label} ${a.value}`).join(', ')}.` },
    [0.25, 0.5, 0.75, 1].map((r) => svg('polygon', { points: ring(r), class: 'radar-ring' })),
    axes.map((_, i) => { const [x, y] = point(i, 1); return svg('line', { x1: centre, y1: centre, x2: x, y2: y, class: 'radar-ring' }); }),
    target && svg('polygon', { points: ring(target / 100), class: 'radar-target' }),
    svg('polygon', { points: axes.map((a, i) => point(i, a.value / 100).join()).join(' '), class: 'radar-area' }),
    axes.map((a, i) => { const [x, y] = point(i, a.value / 100); return svg('circle', { cx: x, cy: y, r: 5, class: 'radar-dot' }, svg('title', {}, `${a.label}: ${a.value}`)); }),
    axes.map((a, i) => { const [x, y] = point(i, 1.17); return svg('text', { x, y, class: 'radar-label', 'text-anchor': Math.abs(x - centre) < 8 ? 'middle' : x > centre ? 'start' : 'end', 'dominant-baseline': 'middle' }, a.label, svg('tspan', { x, dy: '1.25em', class: 'radar-value' }, String(a.value))); }));
}

/** h('button', { class: 'btn', onclick: fn }, 'Label', childNode, [more]) */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key in node && !key.includes('-') && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  append(node, children);
  return node;
}

export function append(node, children) {
  for (const child of [children].flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child);
  }
  return node;
}

export function mount(node, ...children) {
  node.replaceChildren();
  return append(node, children);
}

/** Turns "text [[underlined]] text" into nodes. Content never goes through innerHTML. */
export function underlined(text) {
  return text.split(/(\[\[.*?\]\])/).filter(Boolean).map((part) =>
    part.startsWith('[[') ? h('u', { class: 'segment' }, part.slice(2, -2)) : part);
}

export const plain = (text) => text.replace(/\[\[|\]\]/g, '');

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

export const formatDate = (ts) =>
  new Date(ts).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function meter(value, label) {
  return h('div', { class: 'meter', role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(value) },
    h('span', { style: `width:${value}%` }));
}

/** Bring the current link of a sideways-scrolling nav into view without moving the page. */
export function revealCurrent(root) {
  root.querySelectorAll('nav [aria-current]').forEach((link) => {
    const nav = link.closest('nav');
    if (nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft += link.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - link.offsetWidth) / 2;
  });
}

export function segmented(label, options, current, onChange) {
  const group = h('div', { class: 'segmented', role: 'group', 'aria-label': label });
  for (const [value, text] of options) {
    group.append(h('button', {
      type: 'button', 'aria-pressed': String(value === current),
      onclick: (e) => {
        group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        onChange(value);
      },
    }, text));
  }
  return group;
}

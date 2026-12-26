import { h, percent, meter } from '../core/dom.js';

let open = null;
export function closeModal() { open?.close(); }

export function openModal({ title, body, actions = [], onClose }) {
  closeModal();
  const dialog = h('dialog', { class: 'modal', 'aria-labelledby': 'modal-title' },
    h('h2', { id: 'modal-title' }, title), h('div', { class: 'modal-body' }, body),
    h('div', { class: 'modal-actions' }, actions.map(({ label, primary, danger, onClick }) =>
      h('button', { type: 'button', class: `btn ${primary ? 'btn-primary' : ''} ${danger ? 'btn-danger' : ''}`,
        onclick: () => { dialog.close(); onClick?.(); } }, label))));
  dialog.addEventListener('close', () => { if (open === dialog) open = null; dialog.remove(); onClose?.(); });
  document.body.append(dialog);
  open = dialog;
  dialog.showModal();
  return dialog;
}

export const confirmModal = ({ title, message, confirm, danger, onConfirm }) => openModal({
  title, body: h('p', {}, message),
  actions: [{ label: 'Cancel' }, { label: confirm, primary: !danger, danger, onClick: onConfirm }],
});

/** Reusable by every stage. breakdown: [{ label, score, total, note? }] */
export function scoreSummary({ title, score, total, note, breakdown = [], actions }) {
  const value = percent(score, total);
  return openModal({
    title,
    body: [
      h('p', { class: 'summary-score' }, h('strong', {}, `${score} / ${total}`), h('span', {}, `${value}%`)),
      meter(value, 'Score'),
      note && h('p', { class: 'muted' }, note),
      breakdown.length > 0 && h('table', { class: 'summary-table' }, h('tbody', {}, breakdown.map((row) =>
        h('tr', {}, h('th', { scope: 'row' }, row.label), h('td', {}, row.note ?? `${row.score} / ${row.total}`))))),
    ],
    actions: actions ?? [{ label: 'Review answers', primary: true }],
  });
}

export function toast(message) {
  const region = document.getElementById('toasts');
  const el = h('p', { class: 'toast' }, message);
  region.append(el);
  setTimeout(() => el.remove(), 5000);
}

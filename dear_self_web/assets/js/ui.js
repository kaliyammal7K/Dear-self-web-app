/* ============================================================
   Dear Self — shared UI helpers (icons, modal, toast, bits)
   ============================================================ */
import * as S from './store.js';

export const I = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
  edit: '<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  dots: '<circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 5.5v15M8 7h7"/>',
  wallet: '<rect x="2.5" y="6" width="19" height="13" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  timeline: '<path d="M7 4v16M7 8h11M7 16h7"/><circle cx="7" cy="8" r="1.6" fill="currentColor"/><circle cx="7" cy="16" r="1.6" fill="currentColor"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4.5h12l-2.6 4 2.6 4H5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 20h16"/>',
  alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 9v4.5M12 17h.01"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  refresh: '<path d="M3 12a9 9 0 1 0 2.6-6.3L3 8"/><path d="M3 3v5h5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  flame: '<path d="M12 3s5 4.5 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 1.5.5 2.5 1.5 3C11 8.5 12 6 12 3z"/>',
  trend: '<path d="M3 17l6-6 4 4 7-7"/><path d="M14 8h6v6"/>',
  chart: '<path d="M4 20h16M7 16V9M12 16V5M17 16v-4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2m0 15v2M2.5 12h2m15 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
  moon: '<path d="M20 14.5A8.2 8.2 0 1 1 9.5 4 6.6 6.6 0 0 0 20 14.5z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3l2 2.5h8A2.5 2.5 0 0 1 21 10v7.5A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"/>',
  play: '<path d="M7 4.5v15l13-7.5z"/>',
  image: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.6" cy="10" r="1.6"/><path d="m4 17.5 4.6-4.6 3.4 3.4 3-3 5 5"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h7V3M8 21v-7h8v7"/>',
  droplet: '<path d="M12 3.5s6 6.2 6 10.2a6 6 0 0 1-12 0c0-4 6-10.2 6-10.2z"/>',
  pen: '<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="m13.5 6.5 4 4"/>',
  leaf: '<path d="M20 4c0 9-5.5 14-11 14a5 5 0 0 1-5-5C4 7.5 11 4 20 4z"/><path d="M4 20c3-5 7-8 12-10"/>',
  moon: '<path d="M20 14.5A8.2 8.2 0 1 1 9.5 4 6.6 6.6 0 0 0 20 14.5z"/>',
  music: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  heart: '<path d="M12 20s-8-4.9-8-10a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.1-8 10-8 10z"/>',
  coffee: '<path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 9h2.5a2.5 2.5 0 0 1 0 5H16M6 3v2M10 3v2"/>',
  code: '<path d="m8 8-5 4 5 4M16 8l5 4-5 4"/>',
  bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 5H5v2a3 3 0 0 0 3 3M16 5h3v2a3 3 0 0 1-3 3M12 13v4M9 20h6"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
  sun2: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.2m0 14v2.2M2.8 12h2.2m14 0h2.2M5.4 5.4l1.6 1.6m10 10 1.6 1.6M18.6 5.4l-1.6 1.6M7 17l-1.6 1.6"/>',
  star: '<path d="m12 3 2.6 5.6 6 .7-4.5 4.2 1.2 5.9L12 16.5 6.7 19.4l1.2-5.9L3.4 9.3l6-.7z"/>',
  lock: '<rect x="4.5" y="10" width="15" height="10.5" rx="2.6"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
};

export const icon = (name, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="${['dots'].includes(name) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${I[name] || I.grid}</svg>`;

/* ---------------- pastel tones ---------------- */
export const TONES = ['lavender', 'sage', 'peach', 'powder', 'butter', 'pink'];

export const toneFor = (seed = '') => {
  const n = [...String(seed)].reduce((a, c) => a + c.charCodeAt(0), 0);
  return TONES[n % TONES.length];
};

export const tagTone = (label) =>
  `<span class="tag tag-${toneFor(label)}">${esc(label)}</span>`;

const HABIT_ICON_MAP = [
  [/workout|gym|exercise|run|walk|move|stretch|yoga/i, 'bolt'],
  [/read|book|page/i, 'book'],
  [/water|drink|hydrat/i, 'droplet'],
  [/journal|write|gratitude|note/i, 'pen'],
  [/meditat|mindful|breath|calm/i, 'leaf'],
  [/sleep|rest|bed|night/i, 'moon'],
  [/study|learn|code|practice|course/i, 'spark'],
  [/music|sing|guitar|piano/i, 'music'],
  [/eat|cook|meal|food|protein/i, 'coffee'],
  [/skin|care|self|kind/i, 'heart'],
  [/deep work|focus/i, 'target'],
];

export const habitIcon = (name = '') => {
  const hit = HABIT_ICON_MAP.find(([re]) => re.test(name));
  if (hit) return hit[1];
  const fallback = ['leaf', 'droplet', 'sun2', 'heart'];
  return fallback[[...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % fallback.length];
};

export const initials = (name) =>
  String(name || 'You').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'Y';

export const esc = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Marks the single demo record in each module so it is easy to find and remove. */
export const sampleTag = (on) => (on ? '<span class="sample-tag" title="Sample entry — edit or delete it">Sample</span>' : '');

/* ---------------- toasts ---------------- */
export function toast(message, type = 'ok') {
  const host = document.getElementById('toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast${type === 'error' ? ' err' : ''}`;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity .25s';
  }, 2200);
  setTimeout(() => el.remove(), 2500);
}

/* ---------------- modal ---------------- */
let lastFocus = null;

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = '';
  document.body.style.overflow = '';
  if (lastFocus && lastFocus.focus) lastFocus.focus();
  lastFocus = null;
}

/**
 * openModal({ title, subtitle, body, submitLabel, wide, submit, onSubmit, footer })
 * `body` holds the form controls. onSubmit(form) may return false to keep it open.
 */
export function openModal(opts) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  lastFocus = document.activeElement;
  const { title, subtitle = '', body = '', submitLabel = 'Save', wide = false, submit = true, onSubmit, extraFoot = '' } = opts;
  root.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-head">
          <div><h2 id="modal-title">${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
          <button class="icon-btn" type="button" data-close-modal aria-label="Close">${icon('close')}</button>
        </div>
        <form class="modal-body" id="modal-form" novalidate>
          ${body}
          ${submit ? `<div class="form-foot">${extraFoot}<button type="button" class="btn" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">${esc(submitLabel)}</button></div>` : extraFoot}
        </form>
      </div>
    </div>`;
  document.body.style.overflow = 'hidden';
  const dialog = root.querySelector('.modal');
  const form = root.querySelector('#modal-form');
  root.querySelectorAll('[data-close-modal]').forEach((b) => (b.onclick = closeModal));
  root.querySelector('[data-modal-backdrop]').addEventListener('mousedown', (e) => {
    if (e.target.hasAttribute('data-modal-backdrop')) closeModal();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (onSubmit) {
      // Async handlers are awaited so encryption finishes before the modal closes.
      const result = await onSubmit(form);
      if (result === false) return;
    }
    closeModal();
  });
  const first = dialog.querySelector('input:not([type="hidden"]), select, textarea');
  if (first) setTimeout(() => first.focus(), 30);
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const root = document.getElementById('modal-root');
    if (root && root.innerHTML.trim()) closeModal();
  }
});

/* ---------------- form builders ---------------- */
export const field = (label, control, hint = '') =>
  `<div class="field">${label ? `<label>${label}</label>` : ''}${control}${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;

export const input = (name, value = '', attrs = '') =>
  `<input class="input" name="${name}" value="${esc(value)}" ${attrs}>`;

export const textarea = (name, value = '', attrs = 'placeholder=""') =>
  `<textarea class="input" name="${name}" ${attrs}>${esc(value)}</textarea>`;

export const select = (name, options, value, attrs = '') => {
  const opts = options.map((o) => {
    const val = typeof o === 'string' ? o : o.value;
    const label = typeof o === 'string' ? o : o.label;
    return `<option value="${esc(val)}"${String(val) === String(value) ? ' selected' : ''}>${esc(label)}</option>`;
  }).join('');
  return `<select class="select" name="${name}" ${attrs}>${opts}</select>`;
};

export const progress = (value, tone = '', thin = false) =>
  `<div class="progress ${tone} ${thin ? 'thin' : ''}"><i style="width:${Math.max(0, Math.min(100, value))}%"></i></div>`;

export const emptyState = (title, text = '', action = '', iconName = 'layers') => `
  <div class="empty">
    <span class="empty-mark">${icon(iconName)}</span>
    <b>${esc(title)}</b>
    ${text ? `<p>${esc(text)}</p>` : ''}
    ${action}
  </div>`;

export const pageHead = (title, subtitle, actions = '') => `
  <div class="page-head">
    <div><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
    ${actions ? `<div class="page-actions">${actions}</div>` : ''}
  </div>`;

export const statRow = (items) => `
  <div class="stat-row">
    ${items.map((s, i) => `<div class="stat">
      <div class="stat-top">
        ${s.icon ? `<span class="stat-ic tone-${s.tone || TONES[i % 4]}">${icon(s.icon)}</span>` : ''}
        <span class="label">${esc(s.label)}</span>
      </div>
      <b>${s.value}</b>
      ${s.meta ? `<span class="meta">${s.meta}</span>` : ''}
    </div>`).join('')}
  </div>`;

export function dueLabel(iso, status) {
  if (!iso) return 'No date';
  if (status === 'done') return `Completed`;
  const today = new Date();
  const t = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  if (iso === t) return 'Today';
  const d = new Date(`${iso}T00:00:00`);
  const diff = Math.round((d - new Date(`${t}T00:00:00`)) / 86400000);
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff < 0) return `${Math.abs(diff)} days late`;
  if (diff < 7) return `In ${diff} days`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const isOverdue = (iso, status) => {
  if (!iso || status === 'done') return false;
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return iso < today;
};

export const priorityChip = (p) =>
  `<span class="prio prio-${p}">${p === 'high' ? 'High' : p === 'medium' ? 'Medium' : 'Low'}</span>`;

export const statusChip = (status) => {
  const map = {
    todo: ['chip', 'To do'],
    progress: ['chip chip-blue', 'In progress'],
    review: ['chip chip-amber', 'In review'],
    done: ['chip chip-green', 'Completed'],
  };
  const [cls, label] = map[status] || map.todo;
  return `<span class="${cls}">${label}</span>`;
};

export const typeChip = (type) => {
  // Calendar types are user-managed categories, so the label is looked up live.
  const cat = S.catById('events', type);
  const tone = { meeting: 'chip chip-blue', focus: 'chip chip-purple', personal: 'chip chip-green' }[type] || 'chip';
  return `<span class="${tone}">${esc(cat ? cat.name : type === 'focus' ? 'Focus' : 'Event')}</span>`;
};

export function closeMenus() {
  document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open'));
  const sr = document.getElementById('search-results');
  if (sr) sr.classList.remove('open');
}

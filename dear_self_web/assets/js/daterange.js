/* ============================================================
   Dear Self — shared date-range filtering
   One compact picker, one persisted range per page.
   ============================================================ */
import * as S from './store.js';
import { icon, esc } from './ui.js';

const KEY = 'lifetracker.ranges.v1';

export const PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'week', label: 'This week' },
  { id: 'lastweek', label: 'Last week' },
  { id: 'month', label: 'This month' },
  { id: 'lastmonth', label: 'Last month' },
  { id: 'last30', label: 'Last 30 days' },
  { id: 'year', label: 'This year' },
  { id: 'custom', label: 'Custom range' },
  { id: 'all', label: 'All time' },
];

const DEFAULTS = {
  overview: 'last30',
  tasks: 'all',
  habits: 'today',
  learning: 'month',
  goals: 'all',
  finance: 'month',
  analytics: 'last30',
  period: 'all',
  notes: 'all',
};

let ranges = load();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(ranges));
  } catch (e) {}
}

function lastDayOfMonth(mk) {
  const y = Number(mk.slice(0, 4));
  const m = Number(mk.slice(5, 7));
  return S.iso(new Date(y, m, 0));
}

function presetBounds(preset, entry, today) {
  const ws = Number(S.db.profile.weekStart) || 1;
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const y = S.shift(today, -1);
      return { from: y, to: y };
    }
    case 'week': {
      const start = S.startOfWeek(today, ws);
      return { from: start, to: S.shift(start, 6) < today ? S.shift(start, 6) : today };
    }
    case 'lastweek': {
      const end = S.shift(S.startOfWeek(today, ws), -1);
      return { from: S.shift(end, -6), to: end };
    }
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'lastmonth': {
      const first = S.iso(new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1));
      return { from: first, to: lastDayOfMonth(first) };
    }
    case 'last30':
      return { from: S.shift(today, -29), to: today };
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case 'all':
      return { from: S.earliestDate(), to: today };
    case 'custom': {
      const from = entry.from && entry.from <= today ? entry.from : today;
      const to = entry.to && entry.to <= today ? entry.to : from;
      return from <= to ? { from, to } : { from: to, to: from };
    }
    default:
      return { from: S.shift(today, -29), to: today };
  }
}

export function labelFor(entry) {
  const preset = PRESETS.find((p) => p.id === entry.preset);
  if (!preset) return 'Last 30 days';
  if (preset.id !== 'custom') return preset.label;
  if (entry.from === entry.to) return S.fmtDate(entry.from, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${S.fmtDate(entry.from, { day: 'numeric', month: 'short' })} – ${S.fmtDate(entry.to, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/** Current resolved range for a page: { preset, from, to, label, single, days } */
export function range(page) {
  const entry = ranges[page] || { preset: DEFAULTS[page] || 'last30' };
  const preset = PRESETS.some((p) => p.id === entry.preset) ? entry.preset : DEFAULTS[page] || 'last30';
  const safe = { ...entry, preset };
  const today = S.todayISO();
  const bounds = presetBounds(preset, safe, today);
  return {
    preset,
    from: bounds.from,
    to: bounds.to,
    label: labelFor({ ...safe, from: bounds.from, to: bounds.to }),
    single: bounds.from === bounds.to,
    days: S.daysBetween(bounds.from, bounds.to),
    page,
  };
}

export function setPreset(page, preset, custom = {}) {
  ranges[page] = { preset, ...custom };
  persist();
}

export function setCustom(page, from, to) {
  const today = S.todayISO();
  const a = from || today;
  const b = to || a;
  ranges[page] = {
    preset: 'custom',
    from: a <= b ? a : b,
    to: a <= b ? b : a,
  };
  persist();
}

export function reset(page) {
  delete ranges[page];
  persist();
}

const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));

function closeAll() {
  document.querySelectorAll('.dr.open').forEach((el) => {
    el.classList.remove('open');
    const btn = el.querySelector('.dr-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  });
}

/** Compact selector for the right side of a page header. */
export function dateRange(page, opts = {}) {
  const r = range(page);
  const custom = ranges[page] || {};
  const from = r.preset === 'custom' ? r.from : S.shift(S.todayISO(), -29);
  const to = r.preset === 'custom' ? r.to : S.todayISO();
  return `<div class="dr" data-dr="${page}">
    <button type="button" class="dr-btn" data-act="dr-toggle" aria-haspopup="dialog" aria-expanded="false" title="Date range: ${esc(r.label)}">
      ${icon('calendar')}
      <span class="dr-label">${esc(opts.short ? r.label : r.label)}</span>
      <span class="dr-chev">${icon('down')}</span>
    </button>
    <div class="dr-pop" role="dialog" aria-label="Choose a date range">
      <div class="dr-head">Date range<span>${esc(r.days)} ${r.days === 1 ? 'day' : 'days'}</span></div>
      <div class="dr-presets" role="listbox" aria-label="Presets">
        ${PRESETS.map((p) => `<button type="button" class="dr-opt ${p.id === r.preset ? 'active' : ''}" data-act="dr-preset" data-page="${page}" data-preset="${p.id}" role="option" aria-selected="${p.id === r.preset}">${p.label}</button>`).join('')}
      </div>
      <div class="dr-custom">
        <div class="dr-dates">
          <label>From<input type="date" data-dr-from value="${esc(from)}" max="${esc(S.todayISO())}" aria-label="Range start"></label>
          <label>To<input type="date" data-dr-to value="${esc(to)}" max="${esc(S.todayISO())}" aria-label="Range end"></label>
        </div>
        <div class="dr-foot">
          <span>Same date for a single day</span>
          <button type="button" class="btn btn-sm btn-primary" data-act="dr-apply" data-page="${page}">Apply</button>
        </div>
      </div>
    </div>
  </div>`;
}

export const ACTIONS = {
  'dr-toggle': (el) => {
    const wrap = el.closest('.dr');
    if (!wrap) return;
    const isOpen = wrap.classList.contains('open');
    closeAll();
    if (isOpen) return;
    wrap.classList.add('open');
    el.setAttribute('aria-expanded', 'true');
    const pop = wrap.querySelector('.dr-pop');
    if (!pop) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(262, window.innerWidth - 24);
    const height = pop.offsetHeight;
    const left = Math.min(Math.max(12, rect.right - width), window.innerWidth - width - 12);
    const top = Math.max(12, Math.min(rect.bottom + 6, window.innerHeight - height - 12));
    pop.style.position = 'fixed';
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
    pop.style.right = 'auto';
    pop.style.width = `${Math.round(width)}px`;
  },
  'dr-preset': (el) => {
    const { page, preset } = el.dataset;
    if (!page || !preset) return;
    if (preset === 'custom') {
      const wrap = el.closest('.dr');
      const first = wrap && wrap.querySelector('[data-dr-from]');
      if (first) first.focus();
      return;
    }
    setPreset(page, preset);
    closeAll();
    rerender();
  },
  'dr-apply': (el) => {
    const page = el.dataset.page;
    const wrap = el.closest('.dr');
    if (!page || !wrap) return;
    const from = wrap.querySelector('[data-dr-from]')?.value;
    const to = wrap.querySelector('[data-dr-to]')?.value;
    if (!from) return;
    setCustom(page, from, to || from);
    closeAll();
    rerender();
  },
};

document.addEventListener('click', (e) => {
  if (!e.target.closest('.dr')) closeAll();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeAll();
});

/** Lifetime context chip used to separate filtered numbers from all-time ones. */
export const lifetimeNote = (text) => `<span class="range-note">${esc(text)}</span>`;

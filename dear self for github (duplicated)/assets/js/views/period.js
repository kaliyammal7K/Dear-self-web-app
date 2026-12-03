import * as S from '../store.js';
import {
  icon, esc, toast, pageHead, openModal, closeModal, field, input, sampleTag,
} from '../ui.js';
import * as DR from '../daterange.js';

/* ============================================================
   Period Tracker — Exact Match to Uploaded Reference UI
   ============================================================ */

const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));

let calKey = S.todayISO().slice(0, 7);
let selDate = S.todayISO();

const periods = () => (Array.isArray(S.db.periods) ? S.db.periods : []);
const days = () => (S.db.periodDays && typeof S.db.periodDays === 'object' ? S.db.periodDays : {});
const settings = () => S.db.periodSettings || S.PERIOD_DEFAULTS;
const realPeriods = () => periods().filter((p) => !p.sample);

const FLOWS = S.PERIOD_FLOWS;
const MOODS = S.PERIOD_MOODS;
const flowLabel = (id) => FLOWS.find((f) => f.id === id)?.label || '—';

/* ---------------- cycle calculations ---------------- */
function cycleStats() {
  const list = realPeriods().length ? realPeriods() : periods();
  const asc = [...list].sort((a, b) => (a.start < b.start ? -1 : 1));
  const starts = asc.map((p) => p.start);
  const gaps = [];
  for (let i = 1; i < starts.length; i += 1) {
    const gap = S.diffDays(starts[i - 1], starts[i]);
    if (gap >= 15 && gap <= 60) gaps.push(gap);
  }
  const cfg = settings();
  const avg = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : cfg.cycleLength;
  const durs = asc.map((p) => (p.end ? S.daysBetween(p.start, p.end) : 0)).filter(Boolean);
  const avgDur = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : cfg.periodLength;

  const last = asc[asc.length - 1] || null;
  let day = 0;
  let next = null;
  let late = false;

  if (last) {
    const since = S.diffDays(last.start, S.todayISO());
    day = since + 1;
    next = S.shift(last.start, avg);
    if (S.diffDays(next, S.todayISO()) > 0) late = true;
  } else {
    day = 0;
    next = S.shift(S.todayISO(), avg);
  }

  const fromData = gaps.length >= 2;
  const spread = gaps.length ? Math.max(...gaps) - Math.min(...gaps) : 0;
  const irregular = gaps.length >= 2 && spread > 7;

  return {
    last, day, next, late, avg, avgDur, fromData, gaps, asc, irregular, spread,
  };
}

function recordedDays() {
  const map = new Map();
  const list = realPeriods().length ? realPeriods() : periods();
  list.forEach((p) => {
    const end = p.end || S.todayISO();
    const span = Math.min(S.diffDays(p.start, end), 20);
    for (let i = 0; i <= span; i += 1) map.set(S.shift(p.start, i), p.flow || 'medium');
  });
  return map;
}

/* ---------------- calendar component ---------------- */
function calendar(st) {
  const [y, m] = calKey.split('-').map(Number);
  const first = `${calKey}-01`;
  const lead = (S.parseISO(first).getDay() + 6) % 7; // Mon=0..Sun=6
  const total = S.daysInMonth(y, m - 1);
  const recorded = recordedDays();
  const pred = new Set();
  if (st.next) {
    for (let i = 0; i < st.avgDur; i += 1) pred.add(S.shift(st.next, i));
  }
  const today = S.todayISO();

  const cells = [];
  for (let i = 0; i < lead; i += 1) cells.push('<div class="pt-cell is-empty"></div>');
  for (let d = 1; d <= total; d += 1) {
    const date = `${calKey}-${String(d).padStart(2, '0')}`;
    const flow = recorded.get(date);
    const isPred = !flow && pred.has(date);
    const isToday = date === today;
    const isSel = date === selDate;

    const prevDate = `${calKey}-${String(d - 1).padStart(2, '0')}`;
    const nextDate = `${calKey}-${String(d + 1).padStart(2, '0')}`;
    const hasPrev = recorded.has(prevDate);
    const hasNext = recorded.has(nextDate);

    const cls = [
      'pt-cell',
      flow ? 'is-recorded' : '',
      isPred ? 'is-pred' : '',
      hasPrev ? 'join-prev' : '',
      hasNext ? 'join-next' : '',
      isToday ? 'is-today' : '',
      isSel ? 'is-selected' : '',
    ].filter(Boolean).join(' ');

    cells.push(`
      <div class="${cls}">
        <button type="button" class="pt-cell-btn" data-act="pd-day" data-day="${date}">
          <span>${d}</span>
        </button>
      </div>
    `);
  }

  return `
  <section class="pt-card pt-cal-card">
    <div class="pt-cal-head">
      <div class="pt-cal-title-left">
        <h3>${S.monthLabel(calKey, true)}</h3>
      </div>
      <div class="pt-cal-controls">
        <div class="pt-cal-nav-group">
          <button type="button" class="pt-nav-chevron" data-act="pd-prev" aria-label="Previous">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <button type="button" class="pt-btn-today" data-act="pd-today">Today</button>
          <button type="button" class="pt-nav-chevron" data-act="pd-next" aria-label="Next">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>

        <div class="pt-cal-divider"></div>

        <div class="pt-pill-toggle">
          <button type="button" class="pt-toggle-btn is-active">Month</button>
          <button type="button" class="pt-toggle-btn">Year</button>
        </div>
      </div>
    </div>

    <div class="pt-week-header">
      <span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span><span>SAT</span><span>SUN</span>
    </div>

    <div class="pt-grid-month">${cells.join('')}</div>

    <div class="pt-legend-bar">
      <span><i class="pt-leg-dot is-rec"></i> Recorded period</span>
      <span><i class="pt-leg-dot is-est"></i> Estimated period</span>
      <span><i class="pt-leg-dot is-tod"></i> Today</span>
      <span><i class="pt-leg-dot is-sel"></i> Selected</span>
    </div>
  </section>`;
}

/* ---------------- daily log component ---------------- */
function dayLog(st) {
  const log = days()[selDate] || { flow: '', symptoms: [], mood: '', energy: 0, notes: '' };
  const sym = S.catNames('period');

  return `
  <section class="pt-card pt-log-card">
    <div class="pt-log-head">
      <h3>Daily log for ${S.fmtDate(selDate, { weekday: 'short', day: 'numeric', month: 'short' })}</h3>
      <button type="button" class="pt-btn-ghost-clear" data-act="pd-clear-day">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        Clear day
      </button>
    </div>

    <!-- Flow -->
    <div class="pt-log-row">
      <div class="pt-row-lbl">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M8 12h8"/></svg>
        <span>Flow</span>
      </div>
      <div class="pt-pills-row">
        ${FLOWS.map((f) => `
          <button type="button" class="pt-pill-opt${log.flow === f.id ? ' is-active' : ''}" data-act="pd-toggle-flow" data-value="${f.id}">
            <span class="pt-drop-svg is-${f.id}">💧</span>
            <span>${f.label}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <!-- Symptoms -->
    <div class="pt-log-row pt-row-symptoms">
      <div class="pt-row-lbl">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
        <span>Symptoms</span>
      </div>
      <div class="pt-pills-wrap">
        ${sym.map((s) => {
          const on = (log.symptoms || []).includes(s);
          return `<button type="button" class="pt-pill-opt${on ? ' is-active' : ''}" data-act="pd-toggle-symptom" data-value="${esc(s)}">
            ${on ? '✓ ' : ''}${esc(s)}
          </button>`;
        }).join('')}
      </div>
    </div>

    <!-- Mood -->
    <div class="pt-log-row">
      <div class="pt-row-lbl">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/></svg>
        <span>Mood</span>
      </div>
      <div class="pt-pills-row">
        ${MOODS.map((m) => `
          <button type="button" class="pt-pill-opt${log.mood === m.id ? ' is-active' : ''}" data-act="pd-toggle-mood" data-value="${m.id}">
            <span>${m.face}</span>
            <span>${m.label}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <!-- Energy -->
    <div class="pt-log-row">
      <div class="pt-row-lbl">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
        <span>Energy</span>
      </div>
      <div class="pt-energy-boxes">
        ${[1, 2, 3, 4, 5].map((n) => `
          <button type="button" class="pt-e-box${Number(log.energy) === n ? ' is-active' : ''}" data-act="pd-toggle-energy" data-value="${n}">
            ${n}
          </button>
        `).join('')}
      </div>
    </div>

    <!-- Health notes -->
    <div class="pt-log-row pt-row-notes">
      <div class="pt-row-lbl">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/></svg>
        <span>Health notes</span>
      </div>
      <textarea class="pt-notes-box" id="pd-day-notes" rows="2" placeholder="Anything worth remembering about today...">${esc(log.notes || '')}</textarea>
    </div>

    <!-- Bottom Save button -->
    <div class="pt-log-foot">
      <button type="button" class="pt-btn-save-day" data-act="pd-save-day">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
        <span>Save day</span>
      </button>
    </div>
  </section>`;
}

/* ---------------- bottom: cycle history ---------------- */
function cycleHistory() {
  const rows = [...periods()].sort((a, b) => (a.start < b.start ? 1 : -1));

  return `
    <!-- Cycle history -->
    <section class="pt-card pt-history-card">
      <div class="pt-card-header">
        <div class="pt-title-with-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <div>
            <h3>Cycle history</h3>
            <p>${rows.length} record · all dates</p>
          </div>
        </div>
        <button type="button" class="pt-link-btn" data-act="pd-view-all">View all &rarr;</button>
      </div>

      <div class="pt-table-wrap">
        <table class="pt-table">
          <thead>
            <tr><th>START</th><th>END</th><th>DURATION</th><th>FLOW</th><th>NOTES</th><th></th></tr>
          </thead>
          <tbody>
            ${rows.map((p) => {
              const dur = p.end ? S.daysBetween(p.start, p.end) : 0;
              return `<tr>
                <td><b>${S.fmtDate(p.start, { day: 'numeric', month: 'short', year: 'numeric' })}</b></td>
                <td>${p.end ? S.fmtDate(p.end, { day: 'numeric', month: 'short' }) : 'Ongoing'}</td>
                <td>${dur ? `${dur} days` : '—'}</td>
                <td><span class="pt-dot-flow is-${p.flow || 'medium'}">${flowLabel(p.flow)}</span></td>
                <td>${p.notes ? esc(p.notes) : '—'}</td>
                <td style="text-align:right">
                  <button type="button" class="icon-btn" data-act="pd-edit" data-id="${p.id}">${icon('edit')}</button>
                  <button type="button" class="icon-btn" data-act="pd-delete" data-id="${p.id}">${icon('trash')}</button>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </section>`;
}

/* ---------------- full page render ---------------- */
export function render() {
  const st = cycleStats();
  const cfg = settings();
  const list = realPeriods().length ? realPeriods() : periods();
  const asc = [...list].sort((a, b) => (a.start < b.start ? -1 : 1));
  const last = asc[asc.length - 1] || null;

  let lastRange = 'No records';
  let lastDur = 0;
  if (last) {
    const lastStart = S.fmtDate(last.start, { day: 'numeric', month: 'short' });
    if (last.end) {
      const sD = S.parseISO(last.start);
      const eD = S.parseISO(last.end);
      if (sD.getMonth() === eD.getMonth() && sD.getFullYear() === eD.getFullYear()) {
        lastRange = `${sD.getDate()} – ${S.fmtDate(last.end, { day: 'numeric', month: 'short' })}`;
      } else {
        lastRange = `${lastStart} – ${S.fmtDate(last.end, { day: 'numeric', month: 'short' })}`;
      }
      lastDur = S.daysBetween(last.start, last.end);
    } else {
      lastRange = `${lastStart} (Ongoing)`;
    }
  }

  const expectedDate = st.next ? S.fmtDate(st.next, { day: 'numeric', month: 'short' }) : '—';

  // Dynamic Period Status
  let statusVal = 'On track';
  let statusSub = `Cycle day ${st.day || 1}`;

  if (last && !last.end) {
    statusVal = 'Period active';
    statusSub = `Cycle day ${st.day || 1}`;
  } else if (st.late) {
    statusVal = 'Not yet logged';
    statusSub = 'Expected date passed';
  } else if (st.next) {
    const daysLeft = S.diffDays(S.todayISO(), st.next);
    if (daysLeft <= 0) {
      statusVal = 'Not yet logged';
      statusSub = 'Expected date passed';
    } else if (daysLeft > 0 && daysLeft <= 3) {
      statusVal = `Due in ${daysLeft}d`;
      statusSub = `Cycle day ${st.day || 1}`;
    } else {
      statusVal = 'On track';
      statusSub = `Cycle day ${st.day || 1}`;
    }
  } else {
    statusVal = 'No records';
    statusSub = 'Log first period';
  }

  return `
  <div class="pt-page-container">
    <!-- Header with Action Buttons -->
    <header class="pt-header-row">
      <div class="pt-header-title">
        <div>
          <h2>Period Tracker</h2>
          <p>Track your cycle, symptoms and well-being</p>
        </div>
      </div>

      <div class="pt-header-actions">
        <button type="button" class="pt-btn-filter" data-act="period-range">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
          <span>Last 3 cycles</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
        </button>

        <button type="button" class="pt-btn-settings" data-act="period-settings">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>
          <span>Settings</span>
        </button>

        <button type="button" class="pt-btn-log-period" data-act="new-period">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/><path d="M12 11v6M9 14h6"/></svg>
          <span>Log period</span>
        </button>
      </div>
    </header>

    <!-- Refined Summary Banner: Circle + 4 Borderless Horizontal Stats -->
    <section class="pt-card pt-hero-banner">
      <!-- 1. Expected Period inside Circle with Leaf Accent -->
      <div class="pt-hero-circle-wrap">
        <div class="pt-hero-circle">
          <svg class="pt-circle-svg" viewBox="0 0 124 124">
            <defs>
              <linearGradient id="pt-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#ec4899"/>
                <stop offset="100%" stop-color="#8b5cf6"/>
              </linearGradient>
            </defs>
            <circle cx="62" cy="62" r="57" fill="none" stroke="url(#pt-ring-grad)" stroke-width="2.2"/>
            <!-- Subtle floral leaves accent at bottom-left -->
            <path d="M20 89 C11 85 5 76 10 69 C16 72 20 82 20 89Z" fill="#d8b4e2" opacity="0.95"/>
            <path d="M20 89 C13 96 8 105 14 109 C20 107 21 97 20 89Z" fill="#f472b6" opacity="0.9"/>
            <path d="M20 89 C9 92 2 90 1 84 C7 82 15 85 20 89Z" fill="#c084fc" opacity="0.9"/>
          </svg>
          <div class="pt-circle-inner">
            <svg class="pt-circle-drop" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
            <span class="pt-circle-lbl">Expected period</span>
            <b class="pt-circle-date">${expectedDate}</b>
            <span class="pt-est-badge">Estimated</span>
          </div>
        </div>
      </div>

      <div class="pt-hero-v-divider"></div>

      <!-- 4 Horizontal Stats -->
      <div class="pt-hero-stats">
        <!-- 2. Last period -->
        <div class="pt-hero-stat-col">
          <div class="pt-hero-stat-badge tone-pink">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
          </div>
          <span class="pt-hero-stat-lbl">Last period</span>
          <b class="pt-hero-stat-val">${lastRange}</b>
          <small class="pt-hero-stat-sub">Last recorded</small>
        </div>

        <div class="pt-hero-v-divider"></div>

        <!-- 3. Cycle length -->
        <div class="pt-hero-stat-col">
          <div class="pt-hero-stat-badge tone-lavender">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
          </div>
          <span class="pt-hero-stat-lbl">Cycle length</span>
          <b class="pt-hero-stat-val">${cfg.cycleLength || st.avg} days</b>
          <small class="pt-hero-stat-sub">${st.fromData ? 'Calculated average' : 'Configured length'}</small>
        </div>

        <div class="pt-hero-v-divider"></div>

        <!-- 4. Period duration -->
        <div class="pt-hero-stat-col">
          <div class="pt-hero-stat-badge tone-peach">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
          </div>
          <span class="pt-hero-stat-lbl">Period duration</span>
          <b class="pt-hero-stat-val">${lastDur ? `${lastDur} days` : `${st.avgDur} days`}</b>
          <small class="pt-hero-stat-sub">${lastDur ? 'Recorded duration' : 'Configured duration'}</small>
        </div>

        <div class="pt-hero-v-divider"></div>

        <!-- 5. Period status -->
        <div class="pt-hero-stat-col">
          <div class="pt-hero-stat-badge tone-amber">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </div>
          <span class="pt-hero-stat-lbl">Period status</span>
          <b class="pt-hero-stat-val">${statusVal}</b>
          <small class="pt-hero-stat-sub">${statusSub}</small>
        </div>
      </div>
    </section>

    <!-- Main 2-column Split -->
    <div class="pt-middle-split">
      ${calendar(st)}
      ${dayLog(st)}
    </div>

    <!-- Bottom cycle history -->
    ${cycleHistory()}
  </div>
  `;
}

/* ---------------- modal handlers ---------------- */
function openPeriodModal(id) {
  const existing = id ? periods().find((p) => p.id === id) : null;
  const p = existing || {
    id: S.uid('period'),
    start: selDate || S.todayISO(),
    end: '',
    flow: 'medium',
    notes: '',
  };
  let flowPicked = p.flow || 'medium';

  const body = `
    <div class="row-2">
      ${field('First day', input('start', p.start, 'type="date"' + ` max="${S.todayISO()}"`))}
      ${field('Last day', input('end', p.end || '', 'type="date"' + ` max="${S.todayISO()}"`), 'Leave blank while ongoing')}
    </div>
    <div class="field">
      <label class="field-label">Flow</label>
      <div class="pd-chips pt-modal-chips">
        ${FLOWS.map((f) => `<button type="button" class="chip pd-chip${flowPicked === f.id ? ' is-on' : ''}" data-modal-flow="${f.id}">${f.label}</button>`).join('')}
      </div>
      <input type="hidden" name="flow" id="modal-flow-val" value="${flowPicked}">
    </div>
    ${field('Notes', `<textarea class="input" name="notes" rows="2" maxlength="400" placeholder="Optional notes...">${esc(p.notes || '')}</textarea>`)}
  `;

  openModal({
    title: existing ? 'Edit period' : 'Log a period',
    subtitle: 'Add the first and last day; you can edit it later.',
    body,
    submitLabel: existing ? 'Save period' : 'Add period',
    extraFoot: existing ? `<button type="button" class="btn btn-danger left" id="pd-modal-delete">${icon('trash')} Delete</button>` : '',
    onSubmit(form) {
      const start = form.elements.start.value;
      const end = form.elements.end.value;
      const flow = form.elements.flow.value || 'medium';
      const notes = form.elements.notes.value.trim();

      if (!start) {
        toast('Start date is required', 'error');
        return false;
      }
      if (end && end < start) {
        toast('End date cannot be before start date', 'error');
        return false;
      }

      if (existing) {
        Object.assign(existing, { start, end, flow, notes });
      } else {
        if (!Array.isArray(S.db.periods)) S.db.periods = [];
        S.db.periods.push({ id: p.id, start, end, flow, notes, createdAt: new Date().toISOString() });
      }
      S.save('period');
      rerender();
      toast(existing ? 'Period updated' : 'Period logged');
    },
  });

  const del = document.getElementById('pd-modal-delete');
  if (del && existing) {
    del.onclick = () => {
      if (!confirm('Delete this period record?')) return;
      S.db.periods = S.db.periods.filter((x) => x.id !== existing.id);
      S.save('period');
      closeModal();
      rerender();
      toast('Period record deleted');
    };
  }

  const chips = document.querySelectorAll('.pt-modal-chips button');
  chips.forEach((btn) => {
    btn.onclick = () => {
      chips.forEach((c) => c.classList.remove('is-on'));
      btn.classList.add('is-on');
      const valInput = document.getElementById('modal-flow-val');
      if (valInput) valInput.value = btn.dataset.modalFlow;
    };
  });
}

function openSettingsModal() {
  const cfg = settings();
  const body = `
    <div class="row-2">
      ${field('Average cycle length (days)', input('cycleLength', cfg.cycleLength, 'type="number" min="18" max="60" required'))}
      ${field('Average period duration (days)', input('periodLength', cfg.periodLength, 'type="number" min="1" max="14" required'))}
    </div>
    <div class="field">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-top:8px">
        <input type="checkbox" name="reminders" ${cfg.reminders ? 'checked' : ''}>
        <span>Show cycle estimation reminder alerts</span>
      </label>
    </div>
  `;
  openModal({
    title: 'Period tracker settings',
    subtitle: 'Configure your cycle estimation defaults',
    body,
    submitLabel: 'Save settings',
    onSubmit(form) {
      const cycleLength = Math.max(18, Math.min(60, Number(form.elements.cycleLength.value) || 28));
      const periodLength = Math.max(1, Math.min(14, Number(form.elements.periodLength.value) || 5));
      const reminders = form.elements.reminders.checked;

      S.db.periodSettings = {
        ...(S.db.periodSettings || {}),
        cycleLength,
        periodLength,
        reminders,
      };
      S.save('period');
      rerender();
      toast('Period settings saved');
    },
  });
}

/* ---------------- actions export ---------------- */
export const ACTIONS = {
  'new-period': () => openPeriodModal(),
  'period-settings': () => openSettingsModal(),
  'period-range': (el) => {
    DR.cycleRange ? DR.cycleRange('period') : DR.setPreset('period', 'all');
    rerender();
  },
  'pd-day': (el) => {
    if (el.dataset.day) {
      selDate = el.dataset.day;
      rerender();
    }
  },
  'pd-prev': () => {
    const [y, m] = calKey.split('-').map(Number);
    let ny = y;
    let nm = m - 1;
    if (nm < 1) {
      nm = 12;
      ny -= 1;
    }
    calKey = `${ny}-${String(nm).padStart(2, '0')}`;
    rerender();
  },
  'pd-next': () => {
    const [y, m] = calKey.split('-').map(Number);
    let ny = y;
    let nm = m + 1;
    if (nm > 12) {
      nm = 1;
      ny += 1;
    }
    calKey = `${ny}-${String(nm).padStart(2, '0')}`;
    rerender();
  },
  'pd-today': () => {
    calKey = S.todayISO().slice(0, 7);
    selDate = S.todayISO();
    rerender();
  },
  'pd-clear-day': () => {
    if (S.db.periodDays && S.db.periodDays[selDate]) {
      delete S.db.periodDays[selDate];
      S.save('period');
      rerender();
      toast('Daily log cleared');
    }
  },
  'pd-toggle-flow': (el) => {
    if (!S.db.periodDays) S.db.periodDays = {};
    const cur = S.db.periodDays[selDate] || { flow: '', symptoms: [], mood: '', energy: 0, notes: '' };
    cur.flow = cur.flow === el.dataset.value ? '' : el.dataset.value;
    S.db.periodDays[selDate] = cur;
    rerender();
  },
  'pd-toggle-symptom': (el) => {
    if (!S.db.periodDays) S.db.periodDays = {};
    const cur = S.db.periodDays[selDate] || { flow: '', symptoms: [], mood: '', energy: 0, notes: '' };
    const syms = Array.isArray(cur.symptoms) ? [...cur.symptoms] : [];
    const val = el.dataset.value;
    const idx = syms.indexOf(val);
    if (idx >= 0) syms.splice(idx, 1);
    else syms.push(val);
    cur.symptoms = syms;
    S.db.periodDays[selDate] = cur;
    rerender();
  },
  'pd-toggle-mood': (el) => {
    if (!S.db.periodDays) S.db.periodDays = {};
    const cur = S.db.periodDays[selDate] || { flow: '', symptoms: [], mood: '', energy: 0, notes: '' };
    cur.mood = cur.mood === el.dataset.value ? '' : el.dataset.value;
    S.db.periodDays[selDate] = cur;
    rerender();
  },
  'pd-toggle-energy': (el) => {
    if (!S.db.periodDays) S.db.periodDays = {};
    const cur = S.db.periodDays[selDate] || { flow: '', symptoms: [], mood: '', energy: 0, notes: '' };
    const val = Number(el.dataset.value);
    cur.energy = cur.energy === val ? 0 : val;
    S.db.periodDays[selDate] = cur;
    rerender();
  },
  'pd-save-day': () => {
    const noteEl = document.getElementById('pd-day-notes');
    const notes = noteEl ? noteEl.value.trim() : '';
    if (!S.db.periodDays) S.db.periodDays = {};
    const cur = S.db.periodDays[selDate] || { flow: '', symptoms: [], mood: '', energy: 0 };
    cur.notes = notes;
    S.db.periodDays[selDate] = cur;
    S.save('period');
    rerender();
    toast('Daily log saved');
  },
  'pd-edit': (el) => openPeriodModal(el.dataset.id),
  'pd-delete': (el) => {
    const p = periods().find((x) => x.id === el.dataset.id);
    if (!p) return;
    if (!confirm('Delete this period record?')) return;
    S.db.periods = S.db.periods.filter((x) => x.id !== p.id);
    S.save('period');
    rerender();
    toast('Period record deleted');
  },
  'pd-view-all': () => {
    DR.setPreset('period', 'all');
    rerender();
  },
};

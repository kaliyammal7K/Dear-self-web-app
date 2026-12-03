import * as S from '../store.js';
import {
  icon, esc, progress, emptyState, statRow, pageHead, openModal, closeModal, toast,
  field, input, textarea, select, habitIcon, toneFor, sampleTag,
} from '../ui.js';
import { lineChart } from '../charts.js';
import * as DR from '../daterange.js';
import * as C from '../cats.js';

const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));

const clampRange = (from, to) => (from <= to ? { from, to } : { from: to, to: from });

/* ---------------- consistency heatmap ---------------- */
function heatmap(r) {
  const total = S.db.habits.length || 1;
  const weekStart = Number(S.db.profile.weekStart) || 1;
  const today = S.todayISO();
  const shortRange = S.daysBetween(r.from, r.to) < 84;
  // Short ranges are shown inside a 12-week context window so the card stays readable.
  const windowFrom = shortRange ? S.startOfWeek(S.shift(r.to, -80), weekStart) : r.from;
  const windowTo = r.to;

  const first = S.startOfWeek(windowFrom, weekStart);
  const weeks = [];
  for (let w = first; w <= windowTo; w = S.shift(w, 7)) weeks.push(w);
  const cols = weeks.length;
  const cell = cols > 44 ? 5 : cols > 34 ? 6 : cols > 26 ? 8 : cols > 18 ? 10 : 13;
  const gap = cols > 34 ? 2 : 3;

  const months = [];
  weeks.forEach((w, i) => {
    const key = S.monthKey(S.shift(w, 3));
    if (!months.length || months[months.length - 1].key !== key) months.push({ key, i });
  });
  const monthLabels = months.map((m, idx) => {
    const end = idx + 1 < months.length ? months[idx + 1].i : cols;
    return `<span style="grid-column:${m.i + 1} / span ${Math.max(1, end - m.i)}">${S.fmtDate(`${m.key}-01`, { month: 'short' })}</span>`;
  }).join('');

  const cells = [];
  let doneTotal = 0;
  let tracked = 0;
  let perfect = 0;
  weeks.forEach((w) => {
    for (let row = 0; row < 7; row++) {
      const day = S.shift(w, row);
      const inSel = day >= r.from && day <= r.to;
      if (day > today || (day > windowTo) || (shortRange && day > r.to)) {
        cells.push(`<div class="heat-cell is-void" aria-hidden="true"></div>`);
        continue;
      }
      const done = S.habitsDoneOn(day);
      if (inSel) {
        doneTotal += done;
        tracked++;
        if (total && done === total) perfect++;
      }
      const ratio = done / total;
      const level = done === 0 ? 0 : ratio < 0.34 ? 1 : ratio < 0.67 ? 2 : ratio < 1 ? 3 : 4;
      const cls = ['heat-cell', `l${level}`, !inSel ? 'is-out' : '', shortRange && day === r.to && r.single ? 'is-sel' : ''].filter(Boolean).join(' ');
      cells.push(`<div class="${cls}" title="${S.fmtDate(day, { day: 'numeric', month: 'short' })} · ${done}/${total} habits"></div>`);
    }
  });

  const average = tracked ? Math.round((doneTotal / (tracked * total)) * 100) : 0;
  return `<div class="cons-body">
    <div class="heatmap" style="--cell:${cell}px;--cellgap:${gap}px">
      <div class="heat-days" aria-hidden="true"><span></span><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span></div>
      <div class="heat-main">
        <div class="heat-months" style="grid-template-columns:repeat(${cols},${cell}px);gap:${gap}px">${monthLabels}</div>
        <div class="heat-grid" style="grid-template-columns:repeat(${cols},${cell}px);gap:${gap}px">${cells.join('')}</div>
      </div>
    </div>
    <div class="cons-side">
      <div class="cons-metric"><b>${average}%</b><span>Completion</span></div>
      <div class="cons-metric"><b>${perfect}</b><span>Perfect days</span></div>
      <div class="cons-metric"><b>${doneTotal}</b><span>Check-ins</span></div>
    </div>
  </div>`;
}

function heatLegend() {
  return `<div class="heat-legend">
    <span>Less</span>
    <i style="background:var(--surface-3)"></i>
    <i style="background:color-mix(in srgb,var(--heat) 22%,var(--surface-3))"></i>
    <i style="background:color-mix(in srgb,var(--heat) 45%,var(--surface-3))"></i>
    <i style="background:color-mix(in srgb,var(--heat) 70%,var(--surface-3))"></i>
    <i style="background:var(--heat)"></i>
    <span>More</span>
  </div>`;
}

function rangeLabel(r) {
  if (r.single) return S.fmtDate(r.from, { weekday: 'short', day: 'numeric', month: 'short' });
  return `${S.fmtDate(r.from, { day: 'numeric', month: 'short' })} – ${S.fmtDate(r.to, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/* ---------------- day-by-day list (range view) ---------------- */
function dayRows(r) {
  const total = S.db.habits.length || 1;
  const days = S.eachDay(r.from, r.to);
  const shown = days.slice(-45).reverse();
  return `<div class="day-list">
    ${shown.map((d) => {
      const done = S.habitsDoneOn(d);
      const rate = Math.round((done / total) * 100);
      const all = done === total && total > 0;
      return `<button class="day-row ${all ? 'is-complete' : ''}" data-act="habit-single" data-day="${d}" title="Open ${S.fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}">
        <span class="day-date"><b>${S.fmtDate(d, { day: 'numeric' })}</b><small>${S.fmtDate(d, { weekday: 'short' })}</small></span>
        <span class="day-main">
          <span class="day-text">${done} of ${total} habits</span>
          ${progress(rate, all ? 'green' : '', true)}
        </span>
        <span class="day-pct">${rate}%</span>
      </button>`;
    }).join('')}
    ${days.length > shown.length ? `<p class="day-note">Showing the last 45 days of ${days.length}. Use a narrower range for more detail.</p>` : ''}
  </div>`;
}

/* ---------------- render ---------------- */
export function render() {
  const r = DR.range('habits');
  const habits = S.db.habits;
  const total = habits.length;
  const single = r.single;
  const focusDay = r.from;
  const completion = single
    ? (() => {
      const done = S.habitsDoneOn(focusDay);
      return { done, total, rate: S.pct(done, total), perfect: total > 0 && done === total ? 1 : 0, tracked: 1 };
    })()
    : S.habitCompletion(r.from, r.to);
  const streak = total ? Math.max(...habits.map((h) => S.habitStreak(h, single ? focusDay : S.todayISO()))) : 0;
  const lifetime = habits.reduce((a, h) => a + Object.values(h.log || {}).filter(Boolean).length, 0);
  const today = S.todayISO();
  const doneToday = S.habitsDoneOn(today);
  const allDone = total > 0 && doneToday === total;

  const chartFrom = r.days < 14 ? S.startOfWeek(S.shift(r.to, -48), Number(S.db.profile.weekStart) || 1) : r.from;
  const trend = S.habitTrendBetween(chartFrom, r.to);

  const dailyRows = habits.map((h) => {
    const stats = single
      ? { done: S.habitDone(h, focusDay) ? 1 : 0, total: 1, rate: S.habitDone(h, focusDay) ? 100 : 0 }
      : S.habitStats(h, r.from, r.to);
    const s = S.habitStreak(h, single ? focusDay : today);
    return `<div class="habit-row ${single && stats.done ? 'checked' : ''} ${single ? '' : 'is-range'}">
      ${single
        ? `<button class="check ${stats.done ? 'on' : ''}" data-act="toggle-habit" data-id="${h.id}" data-day="${focusDay}" aria-label="Check ${esc(h.name)} on ${S.fmtDate(focusDay)}">${icon('check')}</button>`
        : `<span class="range-mark ${stats.rate >= 100 ? 'full' : ''}" title="${stats.done} of ${stats.total} days">${stats.rate}%</span>`}
      <span class="h-icon tone-${toneFor(h.name)}">${icon(habitIcon(h.name))}</span>
      <div class="h-name">
        <b><button class="h-link" data-act="habit-history" data-id="${h.id}" title="View ${esc(h.name)} history" aria-label="View history for ${esc(h.name)}">${esc(h.name)}</button>${sampleTag(h.sample)}</b>
        <small>${single ? `Target ${h.target}× per week${h.note ? ` · ${esc(h.note)}` : ''}` : `${stats.done} of ${stats.total} days · target ${h.target}× per week`}</small>
      </div>
      ${single
        ? `<span class="habit-streak ${s ? '' : 'zero'}" title="Current streak">${icon('flame')}${s}d</span>`
        : `<span class="h-range">${progress(stats.rate, stats.rate >= 75 ? 'green' : stats.rate >= 40 ? '' : 'amber', true)}</span>`}
      <div class="row-actions" style="opacity:1">
        <button class="icon-btn" data-act="edit-habit" data-id="${h.id}" aria-label="Edit habit">${icon('edit')}</button>
        <button class="icon-btn" data-act="delete-habit" data-id="${h.id}" aria-label="Delete habit">${icon('trash')}</button>
      </div>
    </div>`;
  }).join('');

  return `
    ${pageHead('Habit tracker', `${total} habits · ${single ? `viewing ${S.fmtDate(focusDay, { weekday: 'long', day: 'numeric', month: 'long' })}` : `aggregated over ${r.days} days`}`, `${DR.dateRange('habits')}<button class="btn btn-primary" data-act="new-habit">${icon('plus')} New habit</button>`)}
    ${statRow([
      { icon: 'check', tone: 'sage', label: single ? 'Checked in' : 'Check-ins', value: `${completion.done}${single ? `/${total}` : ''}`, meta: `${r.label}${single ? ` · ${completion.rate}% of routine` : ` · ${completion.rate}% completion`}` },
      { icon: 'flame', tone: 'peach', label: 'Best streak', value: `${streak} ${streak === 1 ? 'day' : 'days'}`, meta: single && focusDay !== today ? `As of ${S.fmtDate(focusDay, { day: 'numeric', month: 'short' })}` : 'Longest active habit' },
      { icon: 'trend', tone: 'lavender', label: single ? 'Day completion' : 'Range completion', value: `${completion.rate}%`, meta: `${completion.done} of ${completion.total} possible check-ins` },
      { icon: 'target', tone: 'powder', label: 'Perfect days', value: completion.perfect, meta: `${completion.tracked} tracked ${completion.tracked === 1 ? 'day' : 'days'} in range` },
    ])}
    <div class="habits-page">
      <section class="panel habits-daily-panel">
        <div class="panel-head">
          <h2>Daily habits</h2>
          <span class="sub">${single ? `${S.fmtDate(focusDay, { weekday: 'long', day: 'numeric', month: 'short' })} · ${completion.done} of ${total} done` : `${r.days} days · tap a habit for its history`}</span>
          <div class="end"><span class="small faint">Lifetime ${lifetime} check-ins</span></div>
        </div>
        <div class="list${habits.length > 7 ? ' list-scroll' : ''}">
          ${habits.length ? dailyRows : emptyState('No habits yet', 'Habits are the smallest unit of progress. Add your first one.', `<button class="btn btn-sm" data-act="new-habit">${icon('plus')} New habit</button>`, 'refresh')}
        </div>
        ${habits.length ? `<div class="habit-card-note">${icon('spark')}<span>${single
          ? (completion.rate === 100 ? 'Everything checked in for this day. Small things, done daily.' : `${total - completion.done} left for ${S.fmtDate(focusDay, { day: 'numeric', month: 'short' })} — a two-minute check-in keeps the streak alive.`)
          : `Aggregated view — switch to a single date to check habits in. ${completion.perfect} perfect ${completion.perfect === 1 ? 'day' : 'days'} in this range.`}</span></div>` : ''}
      </section>

      <div class="habits-analytics-grid">
        <section class="panel">
          <div class="panel-head"><h2>Consistency insights</h2><span class="sub">${r.days < 14 ? `8 weeks to ${S.fmtDate(r.to, { day: 'numeric', month: 'short' })}` : `${r.days} days · ${r.label}`}</span></div>
          <div class="panel-body chart-panel">${lineChart(trend, { height: 150, format: (v) => `${v}%`, suffix: '%', label: 'Habit consistency over the selected range' })}</div>
          <div class="panel-sec">
            <div class="panel-sec-head"><span>Habit strength</span><span class="sub">${r.label}</span></div>
            ${habits.length ? habits.map((h) => {
              const stats = S.habitStats(h, r.from, r.to);
              return `<div class="strength-row">
                <div class="strength-top">
                  <span class="h-icon tone-${toneFor(h.name)}">${icon(habitIcon(h.name))}</span>
                  <span class="strength-name">${esc(h.name)}</span>
                  <span class="small faint tnum">${stats.rate}%</span>
                </div>
                ${progress(stats.rate, stats.rate >= 75 ? 'green' : stats.rate >= 40 ? '' : 'amber', true)}
                <div class="small faint" style="margin-top:3px">${stats.done} of ${stats.total} days · ${S.habitStreak(h, single ? focusDay : today)} day streak</div>
              </div>`;
            }).join('') : '<p class="small faint">No habits to show.</p>'}
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Consistency history</h2><span class="sub">${rangeLabel(r)}</span><div class="end">${heatLegend()}</div></div>
          <div class="panel-body cons-panel">${heatmap(r)}</div>
        </section>
      </div>

      ${!single ? `<section class="panel">
        <div class="panel-head">
          <h2>Day by day</h2>
          <span class="sub">${rangeLabel(r)}</span>
        </div>
        ${dayRows(r)}
      </section>` : ''}
    </div>`;
}

/* ---------------- habit history modal ---------------- */
function openHabitHistory(id) {
  const h = S.db.habits.find((x) => x.id === id);
  if (!h) return;
  const r = DR.range('habits');
  const end = r.single ? r.from : r.to;
  const weeks = 12;
  const first = S.startOfWeek(S.shift(end, -(weeks * 7 - 1)), Number(S.db.profile.weekStart) || 1);
  const stats = S.habitStats(h, r.from, r.to);
  const total = Object.values(h.log || {}).filter(Boolean).length;
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const d = S.shift(first, i);
    const on = S.habitDone(h, d);
    const future = d > end;
    const early = h.createdAt && d < h.createdAt;
    const inSel = d >= r.from && d <= r.to;
    return `<i class="hh-cell ${on ? 'on' : ''}${future ? ' is-future' : ''}${early ? ' is-early' : ''}${inSel ? '' : ' is-dim'}" title="${S.fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}${on ? ' · done' : ''}"></i>`;
  }).join('');
  openModal({
    title: `${h.name} · history`,
    subtitle: `Target ${h.target}× per week${h.createdAt ? ` · tracking since ${S.fmtDate(h.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}`,
    submit: false,
    extraFoot: `<div class="form-foot"><button type="button" class="btn" data-close-modal>Close</button></div>`,
    body: `
      <div class="hh-stats">
        <div><b>${stats.rate}%</b><span>${esc(r.label)}</span></div>
        <div><b>${S.habitStreak(h, end)}</b><span>Streak at range end</span></div>
        <div><b>${total}</b><span>Lifetime check-ins</span></div>
      </div>
      <div class="hh-weeks" role="group" aria-label="Last ${weeks} weeks">
        <div class="hh-head" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<span>${S.fmtDate(S.shift(first, i), { weekday: 'narrow' })}</span>`).join('')}</div>
        <div class="hh-grid">${cells}</div>
      </div>
      <p class="hh-hint">Each square is one day. Filled squares are check-ins; dimmed days sit outside the selected range.</p>`,
  });
}

export function openHabitModal(id) {
  const existing = id ? S.db.habits.find((h) => h.id === id) : null;
  const h = existing || { name: '', category: S.catNames('habits')[0] || 'Health', target: 7, color: S.HABIT_COLORS[S.db.habits.length % S.HABIT_COLORS.length], note: '' };
  const body = `
    ${field('Habit name', input('name', h.name, 'placeholder="e.g. Read 20 pages" required maxlength="80"'))}
    <div class="row-2">
      ${field('Category', C.catSelect('category', 'habits', h.category || 'Health'))}
      ${field('Target days / week', select('target', [1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: `${n} ${n === 1 ? 'day' : 'days'}` })), h.target))}
      ${field('Colour', select('color', S.HABIT_COLORS.map((c, i) => ({ value: c, label: ['Violet', 'Sage', 'Clay', 'Sky', 'Lilac', 'Teal', 'Rose'][i] })), h.color))}
    </div>
    ${field('Note', textarea('note', h.note || '', 'placeholder="A small reminder…" rows="2"'))}
    ${existing ? `<p class="inline-note">${icon('clock')} Tracking since ${S.fmtDate(existing.createdAt)} · ${Object.keys(existing.log || {}).length} check-ins recorded</p>` : ''}
  `;
  openModal({
    title: existing ? 'Edit habit' : 'New habit',
    subtitle: existing ? 'Changes apply immediately.' : 'Start small — consistency beats intensity.',
    body,
    submitLabel: existing ? 'Save habit' : 'Create habit',
    extraFoot: existing ? `<button type="button" class="btn btn-danger left" id="delete-habit">${icon('trash')} Delete</button>` : '',
    onSubmit(form) {
      const name = form.elements.name.value.trim();
      if (!name) {
        toast('Give the habit a name.', 'error');
        form.elements.name.focus();
        return false;
      }
      const payload = {
        name,
        category: form.elements.category.value,
        target: Number(form.elements.target.value) || 7,
        color: form.elements.color.value,
        note: form.elements.note.value.trim(),
      };
      if (existing) Object.assign(existing, payload);
      else S.db.habits.push({ id: S.uid('habit'), ...payload, log: {}, createdAt: S.todayISO() });
      S.save('habit');
      toast(existing ? 'Habit updated' : 'Habit created');
    },
  });

  const del = document.getElementById('delete-habit');
  if (del) del.onclick = () => {
    if (!confirm(`Delete “${existing.name}” and its history?`)) return;
    S.db.habits = S.db.habits.filter((x) => x.id !== existing.id);
    S.save('habit');
    closeModal();
    toast('Habit deleted');
  };
}

export const ACTIONS = {
  'new-habit': () => openHabitModal(),
  'habit-history': (el) => openHabitHistory(el.dataset.id),
  'edit-habit': (el) => openHabitModal(el.dataset.id),
  'toggle-habit': (el) => {
    const on = S.toggleHabit(el.dataset.id, el.dataset.day);
    if (on) {
      const h = S.db.habits.find((x) => x.id === el.dataset.id);
      const streak = h ? S.habitStreak(h, el.dataset.day) : 0;
      if (streak > 0 && streak % 7 === 0) toast(`${streak}-day streak on ${h.name} 🎉`);
      else if (h) toast(`${h.name} checked in · ${streak} day streak`);
    }
  },
  'delete-habit': (el) => {
    const h = S.db.habits.find((x) => x.id === el.dataset.id);
    if (!h) return;
    if (!confirm(`Delete “${h.name}” and its history?`)) return;
    S.db.habits = S.db.habits.filter((x) => x.id !== h.id);
    S.save('habit');
    toast('Habit deleted');
  },
  'habit-single': (el) => {
    if (!el.dataset.day) return;
    DR.setCustom('habits', el.dataset.day, el.dataset.day);
    rerender();
  },
};

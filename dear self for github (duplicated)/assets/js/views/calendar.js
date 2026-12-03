import * as S from '../store.js';
import {
  icon, esc, pageHead, openModal, closeModal, toast, field, input, select, textarea,
  dueLabel, isOverdue, typeChip, emptyState, sampleTag,
} from '../ui.js';
import * as C from '../cats.js';
import { EVENT_EMOJIS, suggestEventEmoji, resolveEventEmoji, resolveEventColor } from '../calemoji.js';

let month = S.monthKey(S.todayISO());
let selected = S.todayISO();
const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));

export function focusDate(isoDate) {
  if (!S.isISODate(isoDate)) return;
  selected = isoDate;
  month = S.monthKey(isoDate);
}

const TYPE_COLORS = { meeting: 'var(--c-powder)', focus: 'var(--c-lav)', personal: 'var(--c-sage)' };
const eventsOn = (day) => S.db.events.filter((e) => e.date === day).sort((a, b) => (a.start || '').localeCompare(b.start || ''));

function shiftMonth(mk, delta) {
  const d = new Date(Number(mk.slice(0, 4)), Number(mk.slice(5, 7)) - 1 + delta, 1);
  return S.monthKey(S.iso(d));
}

function monthGrid() {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const start = S.startOfWeek(S.iso(new Date(y, m - 1, 1)), Number(S.db.profile.weekStart) || 1);
  const days = Array.from({ length: 42 }, (_, i) => S.shift(start, i));
  const today = S.todayISO();
  const dowNames = Array.from({ length: 7 }, (_, i) => S.WEEKDAYS[(i + (Number(S.db.profile.weekStart) || 1)) % 7]);

  return `<div class="cal">
    <div class="cal-top">
      <h2>${S.monthLabel(month, true)}</h2>
      <div class="end">
        <button class="icon-btn" data-act="cal-prev" aria-label="Previous month">${icon('left')}</button>
        <button class="btn btn-sm" data-act="cal-today">Today</button>
        <button class="icon-btn" data-act="cal-next" aria-label="Next month">${icon('right')}</button>
      </div>
    </div>
    <div class="cal-dow">${dowNames.map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="cal-grid">
      ${days.map((d) => {
        const out = S.monthKey(d) !== month;
        const evs = eventsOn(d);
        const tasks = S.tasksOn(d);
        const openTasks = tasks.filter((t) => t.status !== 'done');
        const doneHabits = S.habitsDoneOn(d);
        return `<button class="cal-cell ${out ? 'out' : ''} ${d === today ? 'today' : ''} ${d === selected ? 'selected' : ''}" data-act="cal-select" data-day="${d}" aria-label="${S.fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}">
          <span class="cal-date">${S.fmtDate(d, { day: 'numeric' })}</span>
          ${evs.slice(0, 2).map((e) => {
            const em = resolveEventEmoji(e);
            const col = resolveEventColor(e);
            return `<span class="cal-ev" style="--ev-c:${esc(col)}" data-act="view-event" data-id="${e.id}" title="${esc(`${em ? `${em} ` : ''}${e.title}${e.start ? ` · ${e.start}` : ''}`)}"><span class="cal-ev-badge">${em || `<span class="dot" style="background:#fff"></span>`}</span><span class="cal-ev-title">${esc(e.title)}</span>${e.start ? `<span class="cal-ev-time">${esc(e.start)}</span>` : ''}</span>`;
          }).join('')}
          ${evs.length > 2 ? `<span class="cal-more">+${evs.length - 2} more</span>` : ''}
          <span class="cal-meta">
            ${openTasks.length ? `<span class="task-badge">${icon('list', 'width="10" height="10"')}${openTasks.length}</span>` : ''}
            ${tasks.length && tasks.every((t) => t.status === 'done') && !openTasks.length ? `<span class="task-badge" style="color:var(--green)">${icon('check', 'width="10" height="10"')}${tasks.length}</span>` : ''}
            ${doneHabits ? `<span style="margin-left:auto" title="${doneHabits} habits done">${'•'.repeat(Math.min(doneHabits, 5))}</span>` : ''}
          </span>
        </button>`;
      }).join('')}
    </div>
  </div>`;
}

function agenda() {
  const evs = eventsOn(selected);
  const tasks = S.tasksOn(selected);
  const doneHabits = S.db.habits.filter((h) => S.habitDone(h, selected));
  const isToday = selected === S.todayISO();
  return `<div>
    <section class="panel">
      <div class="panel-head">
        <div class="agenda-date">
          <span class="ad-tile">${S.fmtDate(selected, { day: 'numeric' })}</span>
          <span class="ad-text"><b>${S.fmtDate(selected, { weekday: 'long' })}</b><small>${S.fmtDate(selected, { month: 'long', year: 'numeric' })}${isToday ? ' · Today' : ''}</small></span>
        </div>
        <div class="end"><button class="icon-btn" data-act="new-event" data-date="${selected}" aria-label="Add event">${icon('plus')}</button></div>
      </div>
      <div class="panel-body">
        <div class="agenda-day">Schedule</div>
        ${evs.length ? evs.map((e) => {
          const em = resolveEventEmoji(e);
          const col = resolveEventColor(e);
          return `<div class="agenda-item">
          <span class="time">${esc(e.start || '—')}</span>
          <span class="agenda-ev-ico" style="--ev-c:${esc(col)}" title="${esc(e.type || 'Event')}">${em || `<span class="dot" style="background:${esc(col)}"></span>`}</span>
          <div class="agenda-main" data-act="edit-event" data-id="${e.id}" style="cursor:pointer">
            <b>${esc(e.title)}${sampleTag(e.sample)}</b>
            <small>${esc(e.start || '')}${e.end ? `–${esc(e.end)}` : ''} · ${esc(e.type || 'Event')}${e.notes ? ` · ${esc(e.notes)}` : ''}</small>
          </div>
          <div class="row-actions" style="opacity:1">
            <button class="icon-btn" data-act="edit-event" data-id="${e.id}" aria-label="Edit event">${icon('edit')}</button>
            <button class="icon-btn" data-act="delete-event" data-id="${e.id}" aria-label="Delete event">${icon('trash')}</button>
          </div>
        </div>`;
        }).join('') : `<p class="small faint" style="padding:4px 0 10px">No events scheduled.</p>`}
        <div class="agenda-actions">
          <button class="btn btn-sm" data-act="new-event" data-date="${selected}">${icon('plus')} Add event</button>
        </div>

        <div class="divider"></div>
        <div class="agenda-day">Tasks due${tasks.length ? ` · ${tasks.length}` : ''}</div>
        ${tasks.length ? tasks.map((t) => `<div class="agenda-item">
          <button class="check ${t.status === 'done' ? 'on' : ''}" data-act="toggle-task" data-id="${t.id}" aria-label="Toggle ${esc(t.title)}">${icon('check')}</button>
          <div class="agenda-main">
            <b style="${t.status === 'done' ? 'text-decoration:line-through;color:var(--mute)' : ''}">${esc(t.title)}</b>
            <small>${esc(t.project)} · ${dueLabel(t.due, t.status)}</small>
          </div>
          <button class="icon-btn" data-act="edit-task" data-id="${t.id}" aria-label="Edit task">${icon('edit')}</button>
        </div>`).join('') : `<p class="small faint" style="padding:4px 0 10px">No tasks due this day.</p>`}

        <div class="divider"></div>
        <div class="agenda-day">Habits · ${doneHabits.length}/${S.db.habits.length}</div>
        <div class="agenda-habits">
          ${S.db.habits.length ? S.db.habits.map((h) => `<button class="chip ${S.habitDone(h, selected) ? 'chip-green' : ''}" data-act="toggle-habit" data-id="${h.id}" data-day="${selected}" title="Toggle ${esc(h.name)}"><span class="dot" style="background:${S.habitDone(h, selected) ? 'var(--green)' : h.color}"></span>${esc(h.name)}</button>`).join('') : '<span class="small faint">No habits tracked.</span>'}
        </div>
        ${isToday ? '' : `<div style="margin-top:16px"><button class="btn btn-sm" data-act="cal-today">Jump to today</button></div>`}
      </div>
    </section>
  </div>`;
}

export function render() {
  const monthEvents = S.db.events.filter((e) => S.monthKey(e.date) === month).length;
  return `
    ${pageHead('Calendar & planning', `${S.monthLabel(month, true)} · ${monthEvents} events this month`, `<button class="btn btn-primary" data-act="new-event" data-date="${selected}">${icon('plus')} New event</button>`)}
    <div class="cal-layout">
      ${monthGrid()}
      ${agenda()}
    </div>`;
}

export function openEventModal(id, presetDate) {
  const existing = id ? S.db.events.find((e) => e.id === id) : null;
  const e = existing || { title: '', date: presetDate || selected, start: '09:00', end: '10:00', type: 'meeting', notes: '' };
  const initialEmoji = existing ? resolveEventEmoji(existing) : suggestEventEmoji(e.title, e.type);
  const body = `
    ${field('Event title', input('title', e.title, 'placeholder="e.g. Design review" required maxlength="120"'))}
    <div class="row-2">
      ${field('Date', `<input class="input" type="date" name="date" value="${esc(e.date)}" required>`)}
      ${field('Type', C.catSelect('type', 'events', e.type))}
    </div>
    <div class="field">
      <label class="label">Event icon / emoji</label>
      <div class="ev-emoji-bar">
        <input type="hidden" name="emoji" id="ev-emoji-val" value="${esc(initialEmoji)}">
        <span class="ev-emoji-preview" id="ev-emoji-preview">${initialEmoji || '—'}</span>
        <input class="input" type="search" id="ev-emoji-search" placeholder="Search emoji (e.g. date, work, travel…)" autocomplete="off">
        <button type="button" class="btn btn-sm" id="ev-emoji-suggest" title="Suggest from title">Auto</button>
        <button type="button" class="btn btn-sm" id="ev-emoji-clear" title="Remove emoji">Clear</button>
      </div>
      <div class="ev-emoji-grid" id="ev-emoji-grid" role="listbox" aria-label="Choose event emoji"></div>
    </div>
    <div class="row-2">
      ${field('Start', `<input class="input" type="time" name="start" value="${esc(e.start || '')}">`)}
      ${field('End', `<input class="input" type="time" name="end" value="${esc(e.end || '')}">`)}
    </div>
    ${field('Notes', textarea('notes', e.notes || '', 'placeholder="Agenda, links or people…" rows="3"'))}
  `;
  openModal({
    title: existing ? 'Edit event' : 'New event',
    subtitle: existing ? 'Update the plan for this day.' : 'Block time for what matters.',
    body,
    submitLabel: existing ? 'Save event' : 'Create event',
    extraFoot: existing ? `<button type="button" class="btn btn-danger left" id="delete-event">${icon('trash')} Delete</button>` : '',
    onSubmit(form) {
      const f = form.elements;
      const title = f.title.value.trim();
      if (!title) {
        toast('Give the event a title.', 'error');
        f.title.focus();
        return false;
      }
      if (f.end.value && f.start.value && f.end.value < f.start.value) {
        toast('End time must be after the start time.', 'error');
        return false;
      }
      const payload = { title, date: f.date.value, start: f.start.value, end: f.end.value, type: f.type.value, emoji: f.emoji.value, notes: f.notes.value.trim() };
      if (existing) Object.assign(existing, payload);
      else S.db.events.push({ id: S.uid('event'), ...payload });
      selected = payload.date;
      month = S.monthKey(payload.date);
      S.save('event');
      toast(existing ? 'Event updated' : 'Event added');
    },
  });
  const emojiVal = document.getElementById('ev-emoji-val');
  const emojiPreview = document.getElementById('ev-emoji-preview');
  const emojiSearch = document.getElementById('ev-emoji-search');
  const emojiGrid = document.getElementById('ev-emoji-grid');
  const titleInput = document.querySelector('.modal input[name="title"]');
  const typeSelect = document.querySelector('.modal select[name="type"]');
  let manualEmoji = !!existing;

  function renderEmojiGrid(q = '') {
    if (!emojiGrid) return;
    const term = q.trim().toLowerCase();
    const list = term
      ? EVENT_EMOJIS.filter((it) => `${it.label} ${it.keywords}`.toLowerCase().includes(term))
      : EVENT_EMOJIS;
    emojiGrid.innerHTML = list.length
      ? list.map((it) => `<button type="button" class="ev-emoji-btn ${emojiVal.value === it.emoji ? 'active' : ''}" data-emoji="${it.emoji}" title="${esc(it.label)}">${it.emoji}</button>`).join('')
      : '<span class="small faint" style="padding:4px 6px">No matching emojis</span>';
  }
  function setEmoji(val, isManual = true) {
    emojiVal.value = val;
    emojiPreview.textContent = val || '—';
    manualEmoji = isManual;
    renderEmojiGrid(emojiSearch?.value || '');
  }
  renderEmojiGrid();
  emojiGrid?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.ev-emoji-btn');
    if (btn) setEmoji(btn.dataset.emoji, true);
  });
  emojiSearch?.addEventListener('input', () => renderEmojiGrid(emojiSearch.value));
  document.getElementById('ev-emoji-clear')?.addEventListener('click', () => setEmoji('', true));
  document.getElementById('ev-emoji-suggest')?.addEventListener('click', () => {
    setEmoji(suggestEventEmoji(titleInput?.value || '', typeSelect?.value || ''), false);
  });
  const autoUpdate = () => {
    if (!manualEmoji) setEmoji(suggestEventEmoji(titleInput?.value || '', typeSelect?.value || ''), false);
  };
  titleInput?.addEventListener('input', autoUpdate);
  typeSelect?.addEventListener('change', autoUpdate);
  const del = document.getElementById('delete-event');
  if (del) del.onclick = () => {
    if (!confirm(`Delete “${existing.title}”?`)) return;
    S.db.events = S.db.events.filter((x) => x.id !== existing.id);
    S.save('event');
    closeModal();
    toast('Event deleted');
  };
}

export const ACTIONS = {
  'new-event': (el) => openEventModal(null, el.dataset.date),
  'view-event': (el) => openEventModal(el.dataset.id),
  'edit-event': (el) => openEventModal(el.dataset.id),
  'delete-event': (el) => {
    const e = S.db.events.find((x) => x.id === el.dataset.id);
    if (!e) return;
    if (!confirm(`Delete “${e.title}”?`)) return;
    S.db.events = S.db.events.filter((x) => x.id !== e.id);
    S.save('event');
    toast('Event deleted');
  },
  'cal-select': (el) => {
    selected = el.dataset.day;
    if (S.monthKey(selected) !== month) month = S.monthKey(selected);
    rerender();
  },
  'cal-prev': () => {
    month = shiftMonth(month, -1);
    selected = `${month}-01`;
    rerender();
  },
  'cal-next': () => {
    month = shiftMonth(month, 1);
    selected = `${month}-01`;
    rerender();
  },
  'cal-today': () => {
    month = S.monthKey(S.todayISO());
    selected = S.todayISO();
    rerender();
  },
};

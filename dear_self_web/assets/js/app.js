import * as S from './store.js';
import { icon, esc, toast, closeMenus, initials, closeModal } from './ui.js';
import * as dashboard from './views/dashboard.js';
import * as tasks from './views/tasks.js';
import * as habits from './views/habits.js';
import * as learning from './views/learning.js';
import * as calendar from './views/calendar.js';
import * as goals from './views/goals.js';
import * as finance from './views/finance.js';
import * as analytics from './views/analytics.js';
import * as settings from './views/settings.js';
import * as daterange from './daterange.js';
import * as period from './views/period.js';
import * as notes from './views/notes.js';
import { initMira } from './mira/index.js';

const ROUTES = {
  overview: { view: dashboard, title: 'Overview' },
  tasks: { view: tasks, title: 'Tasks' },
  habits: { view: habits, title: 'Habits' },
  learning: { view: learning, title: 'Learning' },
  calendar: { view: calendar, title: 'Calendar' },
  goals: { view: goals, title: 'Goals' },
  finance: { view: finance, title: 'Finance' },
  analytics: { view: analytics, title: 'Analytics' },
  settings: { view: settings, title: 'Settings' },
  period: { view: period, title: 'Period tracker' },
  notes: { view: notes, title: 'Notes' },
};

const viewEl = document.getElementById('view');
const sidebar = document.getElementById('sidebar');
const scrim = document.getElementById('sidebar-scrim');
const quickMenu = document.getElementById('quick-menu');
const searchInput = document.getElementById('global-search');
const searchResults = document.getElementById('search-results');

function parseRoute() {
  const raw = (location.hash || '#/overview').replace(/^#\/?/, '').split('?')[0];
  const [section, param] = raw.split('/');
  return { section: ROUTES[section] ? section : 'overview', param };
}

function syncChrome(section) {
  document.querySelectorAll('.nav-item[data-route]').forEach((a) => {
    const active = a.dataset.route === section;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const name = S.db.profile.name || 'Tamil';
  const av = initials(name);
  const sideAvatar = document.getElementById('side-avatar');
  const userAvatar = document.getElementById('user-avatar');
  const sideName = document.getElementById('side-name');
  const sideRole = document.querySelector('.side-user-text small');
  if (sideAvatar) sideAvatar.textContent = av;
  if (userAvatar) userAvatar.textContent = av;
  if (sideName) sideName.textContent = name;
  if (sideRole) {
    if (S.db.profile.role) {
      sideRole.textContent = S.db.profile.role;
      sideRole.style.display = '';
    } else {
      sideRole.textContent = '';
      sideRole.style.display = 'none';
    }
  }
  const count = document.getElementById('nav-task-count');
  const open = S.openTasks().length;
  if (count) count.textContent = open ? String(open) : '';
  renderSaveStatus(S.getSaveStatus());
}

function renderSaveStatus(st = S.getSaveStatus()) {
  let el = document.getElementById('lt-save-status');
  if (!el) {
    const host = document.querySelector('.side-foot') || document.querySelector('.topbar-right');
    if (!host) return;
    el = document.createElement('div');
    el.id = 'lt-save-status';
    el.style.cssText = 'font-size:11px;color:var(--faint);padding:4px 10px 2px;display:flex;align-items:center;gap:5px;white-space:nowrap;';
    host.prepend(el);
  }
  const timeStr = st.lastSavedAt
    ? new Date(st.lastSavedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    : '';
  if (st.state === 'saving') {
    el.style.color = 'var(--mute)';
    el.textContent = 'Saving…';
  } else if (st.state === 'error') {
    el.style.color = 'var(--red)';
    el.textContent = 'Save failed';
    el.title = st.error || 'Could not write to localStorage';
  } else {
    el.style.color = 'var(--faint)';
    el.textContent = timeStr ? `All changes saved locally · ${timeStr}` : 'All changes saved locally';
    el.title = st.lastSavedAt ? `Last saved ${new Date(st.lastSavedAt).toLocaleString('en-IN')}` : 'Saved locally';
  }
}
document.addEventListener('lt:save-status', (e) => renderSaveStatus(e.detail));

export function render() {
  if (!viewEl) return;
  const { section, param } = parseRoute();
  const route = ROUTES[section];
  const y = window.scrollY;
  try {
    viewEl.innerHTML = route.view.render(param);
  } catch (err) {
    console.error(err);
    viewEl.innerHTML = `<div class="panel"><div class="empty"><b>Something went wrong rendering this page</b><p>${esc(err.message)}</p><button class="btn btn-sm" onclick="location.reload()">Reload</button></div></div>`;
  }
  document.title = `${route.title} · Dear Self`;
  syncChrome(section);
  window.scrollTo(0, y);
}

/* ---------------- shared actions ---------------- */
const CORE = {
  'toggle-sidebar': () => {
    sidebar.classList.toggle('open');
    scrim.classList.toggle('open');
  },
  'toggle-quick': () => {
    const open = quickMenu.classList.contains('open');
    closeMenus();
    if (!open) quickMenu.classList.add('open');
  },
  'toggle-theme': () => {
    S.setTheme(S.db.profile.theme === 'dark' ? 'light' : 'dark');
    toast(S.db.profile.theme === 'dark' ? 'Dark theme on' : 'Light theme on');
  },
  'go-settings': () => { location.hash = '#/settings'; },
};

const VIEW_ACTIONS = [
  dashboard.ACTIONS, tasks.ACTIONS, habits.ACTIONS, learning.ACTIONS,
  calendar.ACTIONS, goals.ACTIONS, finance.ACTIONS, analytics.ACTIONS, settings.ACTIONS,
  daterange.ACTIONS,
  period.ACTIONS, notes.ACTIONS,
];
const ACTIONS = Object.assign({}, ...VIEW_ACTIONS, CORE);

document.addEventListener('click', (e) => {
  const actEl = e.target.closest('[data-act]');
  if (actEl) {
    const act = actEl.dataset.act;
    const fn = ACTIONS[act];
    if (fn) {
      e.preventDefault();
      try {
        fn(actEl, e);
      } catch (err) {
        console.error('Action failed:', act, err);
        toast('That action could not be completed.', 'error');
      }
      if (!['toggle-quick', 'toggle-sidebar', 'toggle-theme', 'print-report'].includes(act)) closeMenus();
      return;
    }
  }
  if (!e.target.closest('#search')) searchResults.classList.remove('open');
  if (!e.target.closest('.quick-wrap')) quickMenu.classList.remove('open');
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-inline]');
  if (!form) return;
  e.preventDefault();
  if (form.dataset.inline === 'quick-task') {
    tasks.handleInlineSubmit(form);
    render();
    return;
  }
  if (form.dataset.inline === 'curr-inline') {
    learning.ACTIONS['curr-inline-submit'](form);
    return;
  }
  settings.submitInline(form);
});

/* ---------------- routing ---------------- */
window.addEventListener('hashchange', () => {
  closeMenus();
  sidebar.classList.remove('open');
  scrim.classList.remove('open');
  render();
  window.scrollTo({ top: 0 });
});

document.addEventListener('lt:data', () => render());
document.addEventListener('lt:rerender', () => render());

/* ---------------- search ---------------- */
function buildIndex() {
  const items = [];
  S.db.tasks.forEach((t) => items.push({
    type: 'Task', title: t.title, meta: `${t.project || 'Personal'} · ${S.TASK_STATUSES.find((s) => s.id === t.status)?.label || 'To do'}`,
    icon: 'list', run: () => tasks.openTaskModal(t.id),
  }));
  S.db.habits.forEach((h) => items.push({
    type: 'Habit', title: h.name, meta: `${S.habitStreak(h)} day streak · ${S.habitRate(h, 30).rate}% in 30 days`,
    icon: 'refresh', run: () => { location.hash = '#/habits'; },
  }));
  S.db.courses.forEach((c) => items.push({
    type: 'Course', title: c.title, meta: `${c.done}/${c.total} lessons · ${c.provider || 'Self paced'}`,
    icon: 'book', run: () => learning.openCourseModal(c.id),
  }));
  S.db.goals.forEach((g) => items.push({
    type: 'Goal', title: g.title, meta: `${S.goalProgress(g)}% · ${g.category || 'Goal'}`,
    icon: 'target', run: () => goals.openGoalModal(g.id),
  }));
  S.db.transactions.forEach((t) => items.push({
    type: t.type === 'income' ? 'Income' : 'Expense', title: t.note || t.category, meta: `${t.category} · ${S.inr(t.amount)} · ${S.fmtDate(t.date)}`,
    icon: 'wallet', run: () => finance.openTransactionModal(t.id),
  }));
  S.db.events.forEach((e) => items.push({
    type: 'Event', title: e.title, meta: `${S.fmtDate(e.date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${e.start || ''}`,
    icon: 'calendar', run: () => calendar.openEventModal(e.id),
  }));
  // Period tracking stays out of global search: it holds health details and
  // personal notes that should only be visible on the tracker page itself.
  // Notes
  S.db.notes?.forEach((n) => {
    if (n.sample) return;
    items.push({
      type: 'Note', title: n.title || 'Untitled', meta: `${n.folder} · ${S.fmtDate(n.date)}`,
      icon: 'folder', run: () => { location.hash = '#/notes'; },
    });
  });
  return items;
}

function runSearch() {
  const q = searchInput.value.trim().toLowerCase();
  if (!q) {
    searchResults.classList.remove('open');
    searchResults.innerHTML = '';
    return;
  }
  const hits = buildIndex().filter((i) => `${i.title} ${i.meta} ${i.type}`.toLowerCase().includes(q)).slice(0, 8);
  searchResults.innerHTML = hits.length
    ? hits.map((h, i) => `<button data-result="${i}" role="option">
        <span class="sr-ic">${icon(h.icon)}</span>
        <span style="min-width:0"><b>${esc(h.title)}</b><small>${h.type} · ${esc(h.meta)}</small></span>
      </button>`).join('')
    : `<div class="sr-empty">No matches for “${esc(searchInput.value.trim())}”</div>`;
  searchResults._hits = hits;
  searchResults.classList.add('open');
}

searchInput.addEventListener('input', runSearch);
searchInput.addEventListener('focus', runSearch);
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const hit = searchResults._hits && searchResults._hits[0];
    if (hit) {
      e.preventDefault();
      searchResults.classList.remove('open');
      searchInput.value = '';
      searchInput.blur();
      hit.run();
    }
  }
  if (e.key === 'Escape') {
    searchResults.classList.remove('open');
    searchInput.blur();
  }
});
searchResults.addEventListener('mousedown', (e) => {
  const btn = e.target.closest('[data-result]');
  if (!btn) return;
  e.preventDefault();
  const hit = searchResults._hits[Number(btn.dataset.result)];
  searchResults.classList.remove('open');
  searchInput.value = '';
  searchInput.blur();
  if (hit) hit.run();
});

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
  if (e.key === 'Escape') {
    closeMenus();
    closeModal();
  }
});

/* ---------------- boot ---------------- */
S.load();
render();
initMira();
const recoveryMsg = S.takeRecoveryNotice();
if (recoveryMsg) {
  setTimeout(() => toast(recoveryMsg, 'info'), 450);
}
// The diary module is gone: tell the user if real entries were kept aside first.
const archivedDiary = S.takeDiaryArchiveNotice();
if (archivedDiary) {
  setTimeout(() => toast(`${archivedDiary} diary entr${archivedDiary === 1 ? 'y was' : 'ies were'} backed up to ${S.DIARY_ARCHIVE_KEY} before Diary was removed.`, 'info'), 600);
}
if (!location.hash) {
  try {
    history.replaceState(null, '', '#/overview');
  } catch (e) {}
}
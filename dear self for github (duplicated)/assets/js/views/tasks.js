import * as S from '../store.js';
import {
  icon, esc, progress, emptyState, dueLabel, isOverdue, priorityChip, statusChip, tagTone,
  pageHead, openModal, closeModal, toast, field, input, textarea, select, sampleTag,
} from '../ui.js';
import * as DR from '../daterange.js';
import * as C from '../cats.js';

let mode = 'board';
let tlStart = null;
const filters = { q: '', project: 'all', priority: 'all', status: 'all' };

const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));

function filtered() {
  const q = filters.q.trim().toLowerCase();
  const r = DR.range('tasks');
  return S.db.tasks.filter((t) => {
    if (r.preset !== 'all' && !(S.inRange(t.due, r) || S.inRange(t.completedAt, r) || S.inRange(t.createdAt, r))) return false;
    if (filters.project !== 'all' && t.project !== filters.project) return false;
    if (filters.priority !== 'all' && t.priority !== filters.priority) return false;
    if (filters.status !== 'all' && t.status !== filters.status) return false;
    if (q) {
      const hay = `${t.title} ${t.notes || ''} ${t.project || ''} ${(t.tags || []).join(' ')} ${(t.subtasks || []).map((s) => s.title).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/* ---------------- task card ---------------- */
function taskCard(t) {
  const overdue = isOverdue(t.due, t.status);
  const done = (t.subtasks || []).filter((s) => s.done).length;
  return `<article class="task-card ${t.status === 'done' ? 'done' : ''}" draggable="true" data-act="edit-task" data-id="${t.id}" tabindex="0" role="button" aria-label="Edit ${esc(t.title)}">
    <div class="tc-top">${priorityChip(t.priority)}${sampleTag(t.sample)}${tagTone(t.project)}</div>
    <h4>${esc(t.title)}</h4>
    ${t.subtasks && t.subtasks.length ? `<div class="tc-progress"><span>${done}/${t.subtasks.length}</span>${progress(S.taskProgress(t), t.status === 'done' ? 'green' : '', true)}</div>` : ''}
    <div class="tc-foot">
      <span class="due ${overdue ? 'late' : ''}">${icon('calendar')}${dueLabel(t.due, t.status)}</span>
      <span class="right">${(t.tags || []).slice(0, 1).map((x) => `<span class="tag">${esc(x)}</span>`).join('')}</span>
    </div>
  </article>`;
}

/* ---------------- views ---------------- */
function boardHtml() {
  const rows = filtered();
  return `<div class="board">
    ${S.TASK_STATUSES.map((st) => {
      const items = rows.filter((t) => t.status === st.id);
      return `<div class="col" data-status="${st.id}">
        <div class="col-head">
          <span class="dot" style="background:${st.color}"></span>
          <b>${st.label}</b><span class="count">${items.length}</span>
          <button class="icon-btn add" data-act="new-task" data-status="${st.id}" aria-label="Add task to ${st.label}">${icon('plus')}</button>
        </div>
        <div class="col-body">${items.map(taskCard).join('') || `<div class="col-empty">${icon(st.id === 'done' ? 'check' : 'layers')}<span>${st.id === 'done' ? 'Completed tasks land here' : 'Nothing here yet'}</span></div>`}</div>
        <button class="col-add" data-act="new-task" data-status="${st.id}">${icon('plus')} Add task</button>
      </div>`;
    }).join('')}
  </div>`;
}

function listHtml() {
  const rows = filtered().sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    if (a.status === 'done' && b.status !== 'done') return 1;
    if (b.status === 'done' && a.status !== 'done') return -1;
    return (a.due || '9999').localeCompare(b.due || '9999') || order[a.priority] - order[b.priority];
  });
  if (!rows.length) {
    return `<div class="panel">${emptyState('No tasks match', 'Try clearing the filters or create a new task.', `<button class="btn btn-sm" data-act="new-task">${icon('plus')} New task</button>`, 'list')}</div>`;
  }
  return `<div class="panel">
    <div class="table-scroll"><table class="table">
      <thead><tr><th style="width:36px"></th><th>Task</th><th>Project</th><th>Priority</th><th>Due</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map((t) => `
        <tr>
          <td><button class="check ${t.status === 'done' ? 'on' : ''}" data-act="toggle-task" data-id="${t.id}" aria-label="Toggle ${esc(t.title)}">${icon('check')}</button></td>
          <td><button style="text-align:left" data-act="edit-task" data-id="${t.id}">
            <span class="cell-title"><b style="${t.status === 'done' ? 'text-decoration:line-through;color:var(--mute)' : ''}">${esc(t.title)}</b>${sampleTag(t.sample)}</span>
            ${t.subtasks && t.subtasks.length ? `<span class="row-sub">${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length} subtasks</span>` : t.notes ? `<span class="row-sub">${esc(t.notes.slice(0, 60))}</span>` : ''}
          </button></td>
          <td>${tagTone(t.project)}</td>
          <td>${priorityChip(t.priority)}</td>
          <td class="${isOverdue(t.due, t.status) ? 'small' : 'small faint'}" style="${isOverdue(t.due, t.status) ? 'color:var(--red)' : ''}">${t.due ? dueLabel(t.due, t.status) : '—'}</td>
          <td>${statusChip(t.status)}</td>
          <td class="actions">
            <button class="icon-btn" data-act="edit-task" data-id="${t.id}" aria-label="Edit task">${icon('edit')}</button>
            <button class="icon-btn" data-act="delete-task" data-id="${t.id}" aria-label="Delete task">${icon('trash')}</button>
          </td>
        </tr>`).join('')}</tbody>
    </table></div>
  </div>`;
}

function timelineHtml() {
  const today = S.todayISO();
  const start = tlStart || S.shift(S.startOfWeek(today, 1), -7);
  const days = Array.from({ length: 21 }, (_, i) => S.shift(start, i));
  const end = days[20];
  const rows = filtered()
    .filter((t) => t.due && t.due >= start && (t.start || t.due) <= end)
    .sort((a, b) => (a.project || '').localeCompare(b.project || '') || (a.due || '').localeCompare(b.due || ''));
  const groups = [];
  rows.forEach((t) => {
    const last = groups[groups.length - 1];
    if (last && last.project === t.project) last.items.push(t);
    else groups.push({ project: t.project, items: [t] });
  });

  const head = `<div class="tl-head">
    <div class="tl-label">Timeline · 3 weeks</div>
    <div class="tl-days" style="grid-template-columns:repeat(21,1fr)">
      ${days.map((d) => `<div class="tl-day ${d === today ? 'today' : ''}">${S.fmtDate(d, { weekday: 'narrow' })}<br>${S.fmtDate(d, { day: 'numeric' })}</div>`).join('')}
    </div>
  </div>`;

  const body = groups.map((g) => `
    <div class="tl-group">${esc(g.project || 'No project')} · ${g.items.length}</div>
    ${g.items.map((t) => {
      let s = Math.max(0, S.diffDays(start, t.start || t.due));
      let e = Math.min(20, S.diffDays(start, t.due));
      if (e < s) e = s;
      const span = e - s + 1;
      return `<div class="tl-row">
        <div class="tl-name"><b>${esc(t.title)}</b><small>${t.status === 'done' ? 'Completed' : dueLabel(t.due, t.status)}</small></div>
        <div class="tl-track" style="grid-template-columns:repeat(21,1fr)">
          ${days.map((d, i) => `<div class="tl-cell ${d === today ? 'today' : ''}" style="grid-column:${i + 1};grid-row:1"></div>`).join('')}
          <button class="tl-bar p-${t.priority} ${t.status === 'done' ? 'done' : ''}" data-act="edit-task" data-id="${t.id}" style="grid-column:${s + 1} / span ${span};grid-row:1" title="${esc(t.title)}">${esc(t.title)}</button>
        </div>
      </div>`;
    }).join('')}`).join('');

  return `<div class="panel">
    <div class="panel-head">
      <h2>Schedule</h2><span class="sub">${S.fmtDate(start, { day: 'numeric', month: 'short' })} – ${S.fmtDate(end, { day: 'numeric', month: 'short' })}</span>
      <div class="end">
        <button class="icon-btn" data-act="tl-shift" data-n="-7" aria-label="Previous week">${icon('left')}</button>
        <button class="btn btn-sm" data-act="tl-today">Today</button>
        <button class="icon-btn" data-act="tl-shift" data-n="7" aria-label="Next week">${icon('right')}</button>
      </div>
    </div>
    <div class="panel-body" style="padding:0">
      ${rows.length ? `<div class="tl-wrap"><div class="tl">${head}${body}</div></div>` : emptyState('No tasks in this window', 'Move the timeline or adjust your filters.', `<button class="btn btn-sm" data-act="tl-today">Back to today</button>`, 'timeline')}
    </div>
  </div>`;
}

function resultsHtml() {
  if (mode === 'list') return listHtml();
  if (mode === 'timeline') return timelineHtml();
  return boardHtml();
}

function toolbar() {
  const projects = S.projectOptions();
  const active = filtered().length;
  return `<div class="toolbar">
    <div class="search" style="max-width:240px;margin:0;flex:1">
      ${icon('search')}
      <input id="task-filter-q" data-tf="q" type="text" placeholder="Filter tasks…" value="${esc(filters.q)}" aria-label="Filter tasks">
    </div>
    <select class="select" data-tf="project" aria-label="Filter by project">
      <option value="all">All projects</option>
      ${projects.map((p) => `<option value="${esc(p)}"${filters.project === p ? ' selected' : ''}>${esc(p)}</option>`).join('')}
    </select>
    <select class="select" data-tf="priority" aria-label="Filter by priority">
      <option value="all">All priorities</option>
      ${S.PRIORITIES.map((p) => `<option value="${p.id}"${filters.priority === p.id ? ' selected' : ''}>${p.label}</option>`).join('')}
    </select>
    <select class="select" data-tf="status" aria-label="Filter by status">
      <option value="all">All statuses</option>
      ${S.TASK_STATUSES.map((s) => `<option value="${s.id}"${filters.status === s.id ? ' selected' : ''}>${s.label}</option>`).join('')}
    </select>
    <span class="small faint" id="task-count" style="margin-left:2px">${active} shown</span>
    <div class="spacer"></div>
    <div class="seg">
      <a href="#/tasks/board" class="${mode === 'board' ? 'active' : ''}">${icon('grid')}Board</a>
      <a href="#/tasks/list" class="${mode === 'list' ? 'active' : ''}">${icon('list')}List</a>
      <a href="#/tasks/timeline" class="${mode === 'timeline' ? 'active' : ''}">${icon('timeline')}Timeline</a>
    </div>
  </div>`;
}

export function render(routeMode) {
  if (routeMode && ['board', 'list', 'timeline'].includes(routeMode)) mode = routeMode;
  else if ((location.hash || '').replace(/^#\/?/, '') === 'tasks') mode = 'board';
  const open = S.openTasks().length;
  const r = DR.range('tasks');
  return `
    ${pageHead('Task management', `${S.db.tasks.length} tasks lifetime · ${r.preset === 'all' ? 'all dates' : `${r.label}: ${S.tasksInRange(r).length} tasks`} · ${open} open · ${S.overdueTasks().length} overdue`, `${DR.dateRange('tasks')}<button class="btn btn-primary" data-act="new-task">${icon('plus')} New task</button>`)}
    ${toolbar()}
    <div id="task-results">${resultsHtml()}</div>`;
}

function updateResults() {
  const host = document.getElementById('task-results');
  if (!host) return;
  host.innerHTML = resultsHtml();
  const count = document.getElementById('task-count');
  if (count) count.textContent = `${filtered().length} shown`;
}

/* ---------------- modal ---------------- */
export function openTaskModal(id, preset = {}) {
  const existing = id ? S.db.tasks.find((t) => t.id === id) : null;
  const t = existing || {
    title: '', notes: '', status: preset.status || 'todo', priority: 'medium',
    project: preset.project || 'Personal', due: preset.due || S.todayISO(), tags: [], subtasks: [],
  };
  const body = `
    ${field('Task title', input('title', t.title, 'placeholder="What needs to happen?" required maxlength="140"'))}
    ${field('Notes', textarea('notes', t.notes || '', 'placeholder="Context, links or acceptance criteria…" rows="3"'))}
    <div class="row-2">
      ${field('Status', select('status', S.TASK_STATUSES.map((s) => ({ value: s.id, label: s.label })), t.status))}
      ${field('Priority', select('priority', S.PRIORITIES.map((p) => ({ value: p.id, label: p.label })), t.priority))}
    </div>
    <div class="row-2">
      ${field('Project', C.catSelect('project', 'tasks', t.project))}
      ${field('Due date', `<input class="input" type="date" name="due" value="${esc(t.due || '')}">`)}
    </div>
    ${field('Tags', input('tags', (t.tags || []).join(', '), 'placeholder="design, dashboard"'), 'Comma separated')}
    ${field('Subtasks', `<div id="subtask-list">${(t.subtasks || []).map((s) => `
      <div class="subtask-row" data-sub="${s.id}">
        <input type="checkbox" ${s.done ? 'checked' : ''} aria-label="Subtask complete">
        <input class="input" value="${esc(s.title)}" placeholder="Subtask">
        <button type="button" class="icon-btn" data-remove-sub aria-label="Remove subtask">${icon('close')}</button>
      </div>`).join('')}</div>
      <button type="button" class="btn btn-sm" id="add-subtask" style="align-self:flex-start;margin-top:6px">${icon('plus')} Add subtask</button>`)}
  `;

  openModal({
    title: existing ? 'Edit task' : 'New task',
    subtitle: existing ? `${existing.project} · created ${S.fmtDate(existing.createdAt)}` : 'Keep it small and specific.',
    body,
    wide: true,
    submitLabel: existing ? 'Save changes' : 'Create task',
    extraFoot: existing ? `<button type="button" class="btn btn-danger left" id="delete-task">${icon('trash')} Delete</button>` : '',
    onSubmit(form) {
      const f = form.elements;
      const title = f.title.value.trim();
      if (!title) {
        toast('Give the task a title.', 'error');
        f.title.focus();
        return false;
      }
      const subtasks = [...form.querySelectorAll('#subtask-list .subtask-row')].map((row) => ({
        id: row.dataset.sub || S.uid('sub'),
        title: row.querySelector('.input').value.trim(),
        done: row.querySelector('input[type=checkbox]').checked,
      })).filter((s) => s.title);
      const payload = {
        title,
        notes: f.notes.value.trim(),
        status: f.status.value,
        priority: f.priority.value,
        project: f.project.value,
        due: f.due.value || null,
        tags: f.tags.value.split(',').map((s) => s.trim()).filter(Boolean),
        subtasks,
      };
      if (existing) {
        Object.assign(existing, payload);
        existing.completedAt = payload.status === 'done' ? (existing.completedAt || S.todayISO()) : null;
      } else {
        S.db.tasks.unshift({
          id: S.uid('task'), ...payload,
          start: payload.due ? S.shift(payload.due, -3) : null,
          createdAt: S.todayISO(),
          completedAt: payload.status === 'done' ? S.todayISO() : null,
        });
      }
      S.save('task');
      toast(existing ? 'Task updated' : 'Task created');
    },
  });

  const list = document.getElementById('subtask-list');
  const addBtn = document.getElementById('add-subtask');
  const addRow = (title = '', done = false) => {
    const div = document.createElement('div');
    div.className = 'subtask-row';
    div.dataset.sub = S.uid('sub');
    div.innerHTML = `<input type="checkbox" ${done ? 'checked' : ''} aria-label="Subtask complete"><input class="input" placeholder="Subtask"><button type="button" class="icon-btn" data-remove-sub aria-label="Remove subtask">${icon('close')}</button>`;
    div.querySelector('.input').value = title;
    list.appendChild(div);
    div.querySelector('.input').focus();
  };
  if (addBtn) addBtn.onclick = () => addRow('');
  if (list) list.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove-sub]');
    if (rm) rm.closest('.subtask-row').remove();
  });
  if (list) list.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('input')) {
      e.preventDefault();
      addRow('');
    }
  });

  const del = document.getElementById('delete-task');
  if (del) del.onclick = () => {
    if (!confirm(`Delete “${existing.title}”? This cannot be undone.`)) return;
    S.db.tasks = S.db.tasks.filter((x) => x.id !== existing.id);
    S.save('task');
    closeModal();
    toast('Task deleted');
  };
}

function quickAdd(title) {
  const clean = String(title || '').trim();
  if (!clean) return;
  S.db.tasks.unshift({
    id: S.uid('task'), title: clean, notes: '', status: 'todo', priority: 'medium',
    project: 'Personal', due: S.todayISO(), start: S.shift(S.todayISO(), -3), tags: [], subtasks: [],
    createdAt: S.todayISO(), completedAt: null,
  });
  S.save('task');
  toast('Task added for today');
}

/* ---------------- drag & drop ---------------- */
let dragId = null;
document.addEventListener('dragstart', (e) => {
  const card = e.target.closest('.task-card');
  if (!card) return;
  dragId = card.dataset.id;
  card.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  try { e.dataTransfer.setData('text/plain', dragId); } catch (err) {}
});
document.addEventListener('dragover', (e) => {
  const col = e.target.closest('.col');
  if (!col) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('.col.drag-over').forEach((c) => c.classList.remove('drag-over'));
  col.classList.add('drag-over');
});
document.addEventListener('dragleave', (e) => {
  const col = e.target.closest('.col');
  if (col && !col.contains(e.relatedTarget)) col.classList.remove('drag-over');
});
document.addEventListener('drop', (e) => {
  const col = e.target.closest('.col');
  if (!col || !dragId) return;
  e.preventDefault();
  S.setTaskStatus(dragId, col.dataset.status);
  dragId = null;
  document.querySelectorAll('.col.drag-over').forEach((c) => c.classList.remove('drag-over'));
});
document.addEventListener('dragend', () => {
  dragId = null;
  document.querySelectorAll('.task-card.dragging').forEach((c) => c.classList.remove('dragging'));
  document.querySelectorAll('.col.drag-over').forEach((c) => c.classList.remove('drag-over'));
});

document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('task-card')) {
    e.preventDefault();
    openTaskModal(e.target.dataset.id);
  }
});

/* ---------------- filters ---------------- */
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-tf="q"]');
  if (!el) return;
  filters.q = el.value;
  updateResults();
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('select[data-tf]');
  if (!el) return;
  filters[el.dataset.tf] = el.value;
  updateResults();
});

/* ---------------- actions ---------------- */
export const ACTIONS = {
  'new-task': (el) => {
    const status = el.dataset.status || undefined;
    const due = el.dataset.due || undefined;
    openTaskModal(null, { status, due });
  },
  'edit-task': (el) => openTaskModal(el.dataset.id),
  'toggle-task': (el) => {
    const t = S.db.tasks.find((x) => x.id === el.dataset.id);
    if (!t) return;
    const next = t.status === 'done' ? 'todo' : 'done';
    S.setTaskStatus(t.id, next);
    if (next === 'done') toast('Task completed');
  },
  'delete-task': (el) => {
    const t = S.db.tasks.find((x) => x.id === el.dataset.id);
    if (!t) return;
    if (!confirm(`Delete “${t.title}”?`)) return;
    S.db.tasks = S.db.tasks.filter((x) => x.id !== t.id);
    S.save('task');
    toast('Task deleted');
  },
  'tl-shift': (el) => {
    const base = tlStart || S.shift(S.startOfWeek(S.todayISO(), 1), -7);
    tlStart = S.shift(base, Number(el.dataset.n) || 7);
    rerender();
  },
  'tl-today': () => {
    tlStart = null;
    rerender();
  },
};

export function handleInlineSubmit(form) {
  if (form.dataset.inline === 'quick-task') {
    quickAdd(form.elements.title.value);
    form.reset();
    return true;
  }
  return false;
}

export const handleInput = (e) => {
  if (e.target.matches('[data-tf="q"]')) {
    filters.q = e.target.value;
    updateResults();
  }
};

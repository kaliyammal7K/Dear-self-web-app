import * as S from '../store.js';
import {
  icon, esc, progress, emptyState, statRow, pageHead, openModal, closeModal, toast,
  field, input, select, textarea, sampleTag,
} from '../ui.js';
import * as DR from '../daterange.js';
import * as C from '../cats.js';

let filter = 'active';
const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));

const GOAL_TONE = { Finance: 'sage', Product: 'lavender', Personal: 'powder', Health: 'sage', Learning: 'butter', Career: 'peach' };
const goalTone = (c) => GOAL_TONE[c] || 'lavender';
const goalIcon = (c) => C.iconOf('goals', c, 'target');
const categoryChip = (c) => `<span class="tag tag-${goalTone(c)}">${esc(c || 'General')}</span>`;

function deadlineMeta(g) {
  if (!g.deadline) return { text: 'No deadline', late: false };
  const days = S.diffDays(S.todayISO(), g.deadline);
  if (S.goalDone(g)) return { text: `Completed · target ${S.fmtDate(g.deadline)}`, late: false };
  if (days < 0) return { text: `${Math.abs(days)} days past deadline`, late: true };
  if (days === 0) return { text: 'Due today', late: true };
  return { text: `${days} days left · ${S.fmtDate(g.deadline, { day: 'numeric', month: 'short' })}`, late: days <= 14 };
}

function valueText(g) {
  const cur = Number(g.current) || 0;
  const target = Number(g.target) || 0;
  if (g.unit === '₹') return { current: S.compactINR(cur), target: S.inr(target) };
  return { current: `${cur}${g.unit ? ` ${g.unit}` : ''}`, target: `${target}${g.unit ? ` ${g.unit}` : ''}` };
}

export function render() {
  const goals = S.db.goals;
  const r = DR.range('goals');
  const ranged = r.preset === 'all' ? goals : goals.filter((g) => S.inRange(g.deadline, r) || S.inRange(g.completedAt, r) || S.inRange(g.createdAt, r));
  const lifetimeDone = goals.filter(S.goalDone).length;
  const done = ranged.filter(S.goalDone).length;
  const active = ranged.filter((g) => !S.goalDone(g));
  const atRisk = active.filter((g) => g.deadline && S.diffDays(S.todayISO(), g.deadline) <= 14).length;
  const avg = ranged.length ? Math.round(ranged.reduce((a, g) => a + S.goalProgress(g), 0) / ranged.length) : 0;
  const lifetimeAvg = S.goalAverage();
  const visible = ranged.filter((g) => filter === 'all' || (filter === 'active' ? !S.goalDone(g) : S.goalDone(g)));

  return `
    ${pageHead('Goals', `${goals.length} goals · ${lifetimeDone} completed lifetime · average ${lifetimeAvg}%`, `${DR.dateRange('goals')}<button class="btn btn-primary" data-act="new-goal">${icon('plus')} New goal</button>`)}
    ${statRow([
      { icon: 'target', label: 'Goals in range', value: ranged.length, meta: `${active.length} active · ${esc(r.label)}` },
      { icon: 'trend', label: 'Average progress', value: `${avg}%`, meta: `In range · ${lifetimeAvg}% lifetime` },
      { icon: 'check', label: 'Completed', value: done, meta: ranged.length ? `${S.pct(done, ranged.length)}% of goals in range` : 'No goals in this range' },
      { icon: 'flag', label: 'Milestones done', value: `${ranged.reduce((a, g) => a + g.milestones.filter((m) => m.done).length, 0)}/${ranged.reduce((a, g) => a + g.milestones.length, 0)}`, meta: `${atRisk} need attention this fortnight` },
    ])}
    <div class="toolbar">
      <div class="seg">
        ${[['active', 'Active'], ['complete', 'Completed'], ['all', 'All goals']].map(([f, label]) => `<button class="${filter === f ? 'active' : ''}" data-act="goal-filter" data-f="${f}">${label}</button>`).join('')}
      </div>
      <div class="spacer"></div>
      <span class="small faint">${visible.length} shown · ${esc(r.label)}</span>
    </div>

    <div class="goal-grid">
      ${visible.length ? visible.map((g) => {
        const p = S.goalProgress(g);
        const complete = S.goalDone(g);
        const meta = deadlineMeta(g);
        const v = valueText(g);
        return `<article class="goal-card ${complete ? 'complete' : ''}">
          ${complete ? `<span class="goal-spark">${icon('spark')}</span>` : ''}
          <div class="goal-top">
            <span class="goal-ic tone-${goalTone(g.category)}">${icon(goalIcon(g.category))}</span>
            <div class="goal-head">
              <h4>${esc(g.title)}</h4>
              <div class="goal-meta">${categoryChip(g.category)}${sampleTag(g.sample)}<span style="display:flex;align-items:center;gap:4px;${meta.late && !complete ? 'color:var(--amber)' : ''}">${icon('calendar', 'width="12" height="12"')}${esc(meta.text)}</span></div>
            </div>
            <div class="goal-actions">
              <button class="icon-btn" data-act="goal-update" data-id="${g.id}" aria-label="Update progress" title="Update progress">${icon('plus')}</button>
              <button class="icon-btn" data-act="edit-goal" data-id="${g.id}" aria-label="Edit goal">${icon('edit')}</button>
              <button class="icon-btn" data-act="delete-goal" data-id="${g.id}" aria-label="Delete goal">${icon('trash')}</button>
            </div>
          </div>
          <div class="goal-values">
            <b>${v.current} <span class="faint" style="font-size:12px;font-weight:400">of ${v.target}</span></b>
            <span>${p}%</span>
          </div>
          ${progress(p, complete ? 'green' : p < 30 ? 'amber' : '')}
          ${g.description ? `<p class="small muted" style="margin-top:10px">${esc(g.description)}</p>` : ''}
          ${g.milestones.length ? `<div class="milestones">
            ${g.milestones.map((m) => `<button class="ms ${m.done ? 'done' : ''}" data-act="toggle-milestone" data-id="${g.id}" data-mid="${m.id}">
              <span class="check ${m.done ? 'on' : ''}" style="pointer-events:none">${icon('check')}</span>${esc(m.title)}
            </button>`).join('')}
          </div>` : ''}
          <div class="goal-foot">
            ${complete
              ? `<div class="goal-reward" style="margin-top:0">${icon('trophy')}Achieved — nicely done</div>`
              : `<button class="btn btn-sm" data-act="goal-update" data-id="${g.id}">${icon('plus')} Update progress</button><span class="small faint">${g.milestones.filter((m) => m.done).length}/${g.milestones.length || 0} milestones</span>`}
          </div>
        </article>`;
      }).join('') : `<div class="panel" style="grid-column:1/-1">${emptyState(
        ranged.length ? (filter === 'complete' ? 'No completed goals in this range' : 'No goals here') : `No goals in ${r.label}`,
        ranged.length ? 'Try another filter or pick a wider date range.' : 'Pick a wider range or create a goal with a target date inside it.',
        `<button class="btn btn-sm" data-act="new-goal">${icon('plus')} New goal</button>`, 'target'
      )}</div>`}
    </div>`;
}

export function openGoalModal(id) {
  const existing = id ? S.db.goals.find((g) => g.id === id) : null;
  const g = existing || { title: '', category: 'Personal', unit: '%', target: 100, current: 0, deadline: S.shift(S.todayISO(), 30), description: '', milestones: [] };
  const body = `
    ${field('Goal title', input('title', g.title, 'placeholder="e.g. Save ₹1.5L emergency fund" required maxlength="120"'))}
    <div class="row-2">
      ${field('Category', C.catSelect('category', 'goals', g.category))}
      ${field('Unit', select('unit', [{ value: '₹', label: '₹ rupees' }, { value: '%', label: '% percent' }, { value: 'books', label: 'books' }, { value: 'km', label: 'km' }, { value: 'sessions', label: 'sessions' }, { value: 'items', label: 'items' }], g.unit || '%'))}
    </div>
    <div class="row-2">
      ${field('Current value', `<input class="input" type="number" name="current" min="0" step="any" value="${Number(g.current) || 0}">`)}
      ${field('Target value', `<input class="input" type="number" name="target" min="1" step="any" value="${Number(g.target) || 100}">`)}
    </div>
    <div class="row-2">
      ${field('Deadline', `<input class="input" type="date" name="deadline" value="${esc(g.deadline || '')}">`)}
      ${field('Starting point', `<input class="input" type="number" name="startValue" min="0" step="any" value="${Number(g.startValue) || 0}">`, 'Used to show momentum')}
    </div>
    ${field('Why it matters', textarea('description', g.description || '', 'placeholder="A sentence on why this goal matters…" rows="2"'))}
    ${field('Milestones', textarea('milestones', (g.milestones || []).map((m) => m.title).join('\n'), 'placeholder="One milestone per line" rows="3"'), 'One per line')}
  `;
  openModal({
    title: existing ? 'Edit goal' : 'New goal',
    subtitle: existing ? 'Keep the target measurable.' : 'A goal without a number is a wish.',
    body,
    wide: true,
    submitLabel: existing ? 'Save goal' : 'Create goal',
    extraFoot: existing ? `<button type="button" class="btn btn-danger left" id="delete-goal">${icon('trash')} Delete</button>` : '',
    onSubmit(form) {
      const f = form.elements;
      const title = f.title.value.trim();
      const target = Number(f.target.value);
      if (!title) {
        toast('Give the goal a title.', 'error');
        f.title.focus();
        return false;
      }
      if (!target || target <= 0) {
        toast('Target must be greater than zero.', 'error');
        f.target.focus();
        return false;
      }
      const lines = f.milestones.value.split('\n').map((s) => s.trim()).filter(Boolean);
      const old = existing ? existing.milestones || [] : [];
      const milestones = lines.map((line, i) => {
        const match = old.find((m) => m.title === line);
        return match ? { ...match, title: line } : { id: S.uid('ms'), title: line, done: false };
      });
      const payload = {
        title,
        category: f.category.value,
        unit: f.unit.value,
        current: Math.max(0, Number(f.current.value) || 0),
        target,
        startValue: Math.max(0, Number(f.startValue.value) || 0),
        deadline: f.deadline.value || null,
        description: f.description.value.trim(),
        milestones,
      };
      if (existing) Object.assign(existing, payload);
      else S.db.goals.unshift({ id: S.uid('goal'), ...payload, createdAt: S.todayISO() });
      S.save('goal');
      toast(existing ? 'Goal updated' : 'Goal created');
    },
  });
  const del = document.getElementById('delete-goal');
  if (del) del.onclick = () => {
    if (!confirm(`Delete “${existing.title}”?`)) return;
    S.db.goals = S.db.goals.filter((x) => x.id !== existing.id);
    S.save('goal');
    closeModal();
    toast('Goal deleted');
  };
}

function openUpdateModal(id) {
  const g = S.db.goals.find((x) => x.id === id);
  if (!g) return;
  const p = S.goalProgress(g);
  openModal({
    title: 'Update progress',
    subtitle: g.title,
    body: `
      <div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:12px">
        <span class="small muted">${S.goalDone(g) ? 'Target reached' : `${p}% complete`}</span>
        <span class="small faint">${g.unit === '₹' ? `${S.inr(g.current)} / ${S.inr(g.target)}` : `${g.current} / ${g.target} ${esc(g.unit || '')}`}</span>
      </div>
      ${progress(p, S.goalDone(g) ? 'green' : '')}
      <div style="height:14px"></div>
      ${field(`New value${g.unit ? ` (${esc(g.unit)})` : ''}`, `<input class="input" type="number" name="current" min="0" step="any" value="${g.current}" required>`)}
      ${field('Quick add', `<div style="display:flex;gap:6px">
        ${[1, 5, 10].map((n) => `<button type="button" class="btn btn-sm" data-quick="${n}">+${n}</button>`).join('')}
        ${g.unit === '₹' ? [500, 1000, 5000].map((n) => `<button type="button" class="btn btn-sm" data-quick="${n}">+${S.compactINR(n)}</button>`).join('') : ''}
      </div>`)}
    `,
    submitLabel: 'Save progress',
    onSubmit(form) {
      const next = Math.max(0, Number(form.elements.current.value) || 0);
      g.current = next;
      if (S.goalDone(g)) g.completedAt = S.todayISO();
      S.save('goal');
      toast(next >= g.target ? 'Goal complete — well done' : 'Progress updated');
    },
  });
  const inputEl = document.querySelector('#modal-form [name="current"]');
  document.querySelectorAll('#modal-form [data-quick]').forEach((b) => {
    b.onclick = () => { inputEl.value = Number(inputEl.value || 0) + Number(b.dataset.quick); };
  });
}

export const ACTIONS = {
  'new-goal': () => openGoalModal(),
  'edit-goal': (el) => openGoalModal(el.dataset.id),
  'goal-update': (el) => openUpdateModal(el.dataset.id),
  'goal-filter': (el) => { filter = el.dataset.f; rerender(); },
  'delete-goal': (el) => {
    const g = S.db.goals.find((x) => x.id === el.dataset.id);
    if (!g) return;
    if (!confirm(`Delete “${g.title}”?`)) return;
    S.db.goals = S.db.goals.filter((x) => x.id !== g.id);
    S.save('goal');
    toast('Goal deleted');
  },
  'toggle-milestone': (el) => {
    const g = S.db.goals.find((x) => x.id === el.dataset.id);
    if (!g) return;
    const m = g.milestones.find((x) => x.id === el.dataset.mid);
    if (!m) return;
    m.done = !m.done;
    S.save('goal');
  },
};

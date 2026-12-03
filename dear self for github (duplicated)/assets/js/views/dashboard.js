import * as S from '../store.js';
import { icon, esc, progress, emptyState, dueLabel, priorityChip, statRow, habitIcon, sampleTag } from '../ui.js';
import { barChart, donutChart } from '../charts.js';
import * as DR from '../daterange.js';

const HERO_ART = `
  <svg viewBox="0 0 112 88" fill="none" aria-hidden="true">
    <circle cx="86" cy="22" r="16" fill="var(--butter)" opacity=".55"/>
    <circle cx="86" cy="22" r="9" fill="var(--butter)"/>
    <path d="M20 70h64" stroke="var(--line-strong)" stroke-width="2" stroke-linecap="round"/>
    <path d="M42 64h26l-3.5 16H45.5z" fill="var(--peach)"/>
    <rect x="38" y="60" width="34" height="7" rx="3.5" fill="var(--peach)" opacity=".8"/>
    <path d="M55 60V34" stroke="var(--sage-ink)" stroke-width="2.2" stroke-linecap="round" opacity=".55"/>
    <path d="M55 48c-10 0-15-5-16-12 9-1 14 4 16 12z" fill="var(--sage)" stroke="var(--sage-ink)" stroke-width="1.4" stroke-opacity=".35"/>
    <path d="M55 41c9 0 14-4 15-11-8-1-13 4-15 11z" fill="var(--sage)" stroke="var(--sage-ink)" stroke-width="1.4" stroke-opacity=".35"/>
    <path d="M24 28l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="var(--lav)"/>
    <path d="M78 48l1.4 3.4L83 53l-3.6 1.4L78 58l-1.4-3.6L73 53l3.6-1.6z" fill="var(--powder)"/>
  </svg>`;

export function render() {
  const today = S.todayISO();
  const r = DR.range('overview');
  const weekStart = S.startOfWeek(today, Number(S.db.profile.weekStart) || 1);
  const weekEnd = S.shift(weekStart, 6);
  const todayTasks = S.db.tasks
    .filter((t) => t.due === today || (t.status !== 'done' && t.due && t.due < today))
    .sort((a, b) => (a.due || '').localeCompare(b.due || ''));
  const completedToday = S.db.tasks.filter((t) => t.completedAt === today);
  const focusList = [...todayTasks.filter((t) => t.status !== 'done'), ...completedToday].slice(0, 6);
  const remainingFocus = focusList.filter((t) => t.status !== 'done').length;
  const habits = S.db.habits;
  const habitsDone = S.habitsDoneOn(today);
  const habitPct = S.pct(habitsDone, habits.length);
  const bestStreak = habits.length ? Math.max(...habits.map(S.habitStreak)) : 0;
  const rangeHabits = S.habitCompletion(r.from, r.to);
  const consistency = rangeHabits.rate;
  const lifetimeCheckins = habits.reduce((a, h) => a + Object.values(h.log || {}).filter(Boolean).length, 0);
  const study = S.studyMinutes(r.from, r.to);
  const completedWeek = S.completedBetween(weekStart, weekEnd);
  const completedRange = S.completedBetween(r.from, r.to);
  const fin = S.financeRange(r.from, r.to);
  const upcoming = S.db.events
    .filter((e) => e.date >= today)
    .sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')))
    .slice(0, 4);
  const goals = [...S.db.goals]
    .filter((g) => !S.goalDone(g))
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'))
    .slice(0, 3);
  const totalTasks = S.db.tasks.length;
  const doneTasks = S.db.tasks.filter((t) => t.status === 'done').length;
  const nextHabit = habits.find((h) => !S.habitDone(h, today));
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const dateLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const firstName = (S.db.profile.name || 'Friend').split(' ')[0];
  const budget = S.monthBudget();
  const budgetPct = S.pct(fin.expense, budget);
  const budgetMode = r.preset === 'month' || r.preset === 'lastmonth';
  const daysInMonth = S.daysInMonth(new Date().getFullYear(), new Date().getMonth());
  const daysLeft = Math.max(0, daysInMonth - new Date().getDate());
  const topCats = fin.categories.slice(0, 3);
  const studyLabel = study >= 60 ? `${Math.floor(study / 60)}h ${study % 60 ? `${study % 60}m` : ''}`.trim() : `${study}m`;

  return `
  <section class="dash-hero">
    <div class="dash-hero-top">
      <div class="dash-hero-date"><span class="hero-date-dot"></span>${esc(dateLabel)} · ${esc(r.label)}</div>
      <div class="dash-hero-actions">
        ${DR.dateRange('overview')}
      </div>
    </div>
    <div class="dash-hero-content">
      <div class="dash-hero-left">
        <div class="dash-hero-greet-row">
          <img src="assets/img/hero-sun-icon.png" alt="Greeting icon" class="dash-hero-sun-icon sun-icon-light" />
          <img src="assets/img/hero-sun-icon-dark.png" alt="Greeting icon" class="dash-hero-sun-icon sun-icon-dark" />
          <div class="dash-hero-greet-text">
            <h2>${greeting}, ${esc(firstName)}</h2>
            <p>${remainingFocus} ${remainingFocus === 1 ? 'task' : 'tasks'} on today's list · ${Math.max(0, habits.length - habitsDone)} habits left${upcoming[0] ? ` · next up ${esc(upcoming[0].title)} at ${esc(upcoming[0].start || '')}` : ''}.</p>
          </div>
        </div>
        <div class="dash-hero-cta">
          <button class="btn btn-primary btn-sm" data-act="new-task">${icon('plus')} Add task</button>
          <button class="btn btn-sm" data-act="new-event">${icon('calendar')} Plan event</button>
          ${nextHabit ? `<button class="btn btn-ghost btn-sm" data-act="toggle-habit" data-id="${nextHabit.id}" data-day="${today}">${icon(habitIcon(nextHabit.name))} Check in ${esc(nextHabit.name)}</button>` : ''}
        </div>
      </div>

      <div class="dash-hero-right">
        <div class="dash-hero-v-divider"></div>
        <div class="dash-hero-cards">
          <div class="dash-indicator-card">
            <div class="indicator-icon-badge indicator-habit-badge">
              ${icon('check')}
            </div>
            <div class="indicator-info">
              <b>${habitsDone}/${habits.length}</b>
              <small>Habits today</small>
              ${bestStreak ? `<em>${bestStreak}-day streak</em>` : ''}
            </div>
          </div>
          <div class="dash-indicator-card">
            <div class="indicator-icon-badge indicator-task-badge">
              ${icon('list')}
            </div>
            <div class="indicator-info">
              <b>${doneTasks}/${totalTasks}</b>
              <small>Tasks done</small>
              <em>${completedWeek} this week</em>
            </div>
          </div>
        </div>
        <div class="dash-hero-plant">
          <img src="assets/img/hero-plant-sun.png" alt="Plant and Sun" class="dash-hero-plant-img plant-img-light" />
          <img src="assets/img/hero-plant-sun-dark.png" alt="Plant and Sun" class="dash-hero-plant-img plant-img-dark" />
        </div>
      </div>
    </div>
  </section>

  ${statRow([
    { icon: 'list', tone: 'powder', label: 'Open tasks', value: S.openTasks().length, meta: `<span class="${S.overdueTasks().length ? 'down' : ''}">${S.tasksDueOn(today).length} due today · ${S.overdueTasks().length} overdue</span>` },
    { icon: 'refresh', tone: 'sage', label: 'Habit consistency', value: `${consistency}%`, meta: `${esc(r.label)} · ${lifetimeCheckins} lifetime check-ins` },
    { icon: 'book', tone: 'lavender', label: 'Focus in range', value: studyLabel, meta: `${completedRange} tasks completed · ${esc(r.label)}` },
    { icon: 'wallet', tone: 'peach', label: 'Net in range', value: S.inr(fin.net), meta: `${fin.savingsRate}% savings rate · ${fin.count} transactions` },
  ])}

  <div class="grid g-dash">
    <div>
      <section class="panel">
        <div class="panel-head">
          <h2>Today's focus</h2>
          <span class="sub">${focusList.filter((t) => t.status !== 'done').length} remaining</span>
          <div class="end"><a class="link" href="#/tasks">Open tasks</a></div>
        </div>
        <div class="panel-body tight today-list">
          ${focusList.length ? focusList.map((t) => `
            <div class="list-row ${t.status === 'done' ? 'done' : ''}">
              <button class="check ${t.status === 'done' ? 'on' : ''}" data-act="toggle-task" data-id="${t.id}" aria-label="Toggle ${esc(t.title)}">${icon('check')}</button>
              <div class="row-main">
                <div class="row-title">${esc(t.title)}${sampleTag(t.sample)}</div>
                <div class="row-sub">${esc(t.project)} · ${dueLabel(t.due, t.status)}</div>
              </div>
              <div class="row-end">${priorityChip(t.priority)}</div>
            </div>`).join('') : emptyState('Nothing due today', 'Your list is clear. Add something small to keep momentum.', `<button class="btn btn-sm" data-act="new-task">${icon('plus')} Add task</button>`, 'check')}
        </div>
        <form class="quick-add" data-inline="quick-task">
          ${icon('plus', 'width="14" height="14" style="color:var(--faint)"')}
          <input name="title" placeholder="Add a task for today…" autocomplete="off" aria-label="Quick add task">
          <button type="submit" class="btn btn-sm">Add</button>
        </form>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2>Habit check-in</h2>
          <span class="sub">${esc(new Date().toLocaleDateString('en-IN', { weekday: 'long' }))}</span>
          <div class="end"><a class="link" href="#/habits">Manage habits</a></div>
        </div>
        <div class="list">
          ${habits.length ? habits.map((h) => {
            const done = S.habitDone(h, today);
            const streak = S.habitStreak(h);
            return `<div class="habit-row ${done ? 'checked' : ''}">
              <button class="check ${done ? 'on' : ''}" data-act="toggle-habit" data-id="${h.id}" data-day="${today}" aria-label="Check ${esc(h.name)}">${icon('check')}</button>
              <span class="h-icon tone-${done ? 'sage' : 'lavender'}">${icon(habitIcon(h.name))}</span>
              <div class="h-name">
                <b><span>${esc(h.name)}</span>${sampleTag(h.sample)}</b>
                <small>${S.habitWeekCount(h)} of ${h.target} this week${done ? ' · done today' : ''}</small>
              </div>
              <span class="habit-streak ${streak ? '' : 'zero'}">${icon('flame')}${streak}d</span>
            </div>`;
          }).join('') : emptyState('No habits yet', 'Add a habit to start a streak.', `<button class="btn btn-sm" data-act="new-habit">${icon('plus')} New habit</button>`, 'refresh')}
        </div>
        ${nextHabit ? `<div class="panel-foot">Next up: <b style="color:var(--ink-2);font-weight:500">${esc(nextHabit.name)}</b><span style="margin-left:auto">${nextHabit.target}× a week</span></div>` : habits.length ? `<div class="panel-foot" style="color:var(--sage-ink)">${icon('check', 'width="13" height="13"')} All habits done for today — enjoy the evening.</div>` : ''}
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2>Productivity</h2>
          <span class="sub">Tasks completed · ${esc(r.label)}</span>
          <div class="end"><a class="link" href="#/analytics">Analytics</a></div>
        </div>
        <div class="panel-body">
          ${barChart(S.completionBuckets(r.from, r.to), { height: 152, format: (v) => (v === 0 ? '' : v), label: 'Tasks completed in the selected range' })}
        </div>
      </section>
    </div>

    <div>
      <section class="panel">
        <div class="panel-head"><h2>Upcoming</h2><span class="sub">Next 7 days</span><div class="end"><a class="link" href="#/calendar">Calendar</a></div></div>
        <div class="panel-body">
          ${upcoming.length ? upcoming.map((e) => `<div class="schedule-item">
            <span class="time">${esc(e.start || '—')}</span>
            <span class="bar" style="background:${e.type === 'meeting' ? 'var(--c-powder)' : e.type === 'focus' ? 'var(--c-lav)' : 'var(--c-sage)'}"></span>
            <div class="schedule-main">
              <b>${esc(e.title)}</b>
              <small>${S.fmtDate(e.date, { weekday: 'short', day: 'numeric', month: 'short' })}${e.end ? ` · ${esc(e.start)}–${esc(e.end)}` : ''}</small>
            </div>
          </div>`).join('') : emptyState('No upcoming events', 'Your calendar is clear.', `<button class="btn btn-sm" data-act="new-event">${icon('plus')} New event</button>`, 'calendar')}
        </div>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Goals</h2><div class="end"><a class="link" href="#/goals">All goals</a></div></div>
        <div class="panel-body">
          ${goals.length ? goals.map((g) => `<div class="goal-mini" style="padding:9px 0;border-bottom:1px solid var(--line)">
            <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:6px">
              <b style="font-size:12.5px;font-weight:500;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(g.title)}</b>
              <span class="small faint tnum">${S.goalProgress(g)}%</span>
            </div>
            ${progress(S.goalProgress(g))}
            <div class="small faint" style="margin-top:4px">${g.unit === '₹' ? `${S.compactINR(g.current)} of ${S.compactINR(g.target)}` : g.unit === '%' ? `${g.current}% of ${g.target}%` : `${g.current} of ${g.target} ${esc(g.unit || '')}`.trim()}${g.deadline ? ` · ${S.fmtDate(g.deadline, { day: 'numeric', month: 'short' })}` : ''}</div>
          </div>`).join('') : emptyState('No active goals', 'Set a target and track it here.', `<button class="btn btn-sm" data-act="new-goal">${icon('plus')} New goal</button>`, 'target')}
        </div>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Spending</h2><span class="sub">${esc(r.label)}</span><div class="end"><a class="link" href="#/finance">Finance</a></div></div>
        <div class="panel-body">
          <div class="budget-figure"><b>${S.inr(fin.expense)}</b><small>${budgetMode ? `of ${S.inr(budget)} budget` : `${fin.count} transactions`}</small></div>
          ${budgetMode ? `${progress(budgetPct, budgetPct > 90 ? 'red' : budgetPct > 75 ? 'amber' : 'green')}
          <div class="small faint" style="margin-top:6px">${S.inr(Math.max(0, budget - fin.expense))} left · ${daysLeft} days to go</div>` : ''}
          ${topCats.length ? `<div style="margin-top:12px">${topCats.map((c) => `<div class="budget-row"><span class="label"><span class="dot" style="background:${S.catColor('fin-expense', c.name, S.catColor('fin-income', c.name, 'var(--mute)'))};margin-right:7px"></span>${esc(c.name)}</span><span class="value">${S.inr(c.value)}</span></div>`).join('')}</div>` : ''}
          <div style="margin-top:12px" class="small faint">Net ${S.inr(fin.net)} · lifetime budget target ${S.inr(budget)}/month</div>
        </div>
      </section>
    </div>
  </div>`;
}

export const ACTIONS = {
  'go-settings': () => { location.hash = '#/settings'; },
};

import * as S from '../store.js';
import { icon, esc, progress, statRow, pageHead, TONES, sampleTag } from '../ui.js';
import { barChart, lineChart, groupedBars, donutChart } from '../charts.js';
import * as DR from '../daterange.js';

export function render() {
  const r = DR.range('analytics');
  const today = S.todayISO();
  const weekStart = S.startOfWeek(today, Number(S.db.profile.weekStart) || 1);
  const weekEnd = S.shift(weekStart, 6);

  const tasks = S.tasksInRange(r);
  const totalTasks = S.db.tasks.length;
  const doneTasks = tasks.filter((t) => t.status === 'done').length;
  const completionRate = S.pct(doneTasks, tasks.length);
  const lifetimeRate = S.pct(S.db.tasks.filter((t) => t.status === 'done').length, totalTasks);
  const overdue = S.db.tasks.filter((t) => t.status !== 'done' && t.due && t.due < today && (!r || r.preset === 'all' || S.inRange(t.due, r))).length;

  const habitTrend = S.habitTrendBetween(r.from, r.to);
  const habitStats = S.habitCompletion(r.from, r.to);
  const habitConsistency = habitStats.rate;
  const leaderboard = S.habitLeaderboard(r.from, r.to);

  const study = S.studyMinutes(r.from, r.to);
  const studyWeeks = S.studyBuckets(r.from, r.to);
  const studyTotal = S.studyMinutes(weekStart, weekEnd);

  const finance = S.financeRange(r.from, r.to);
  const months = S.financeRangeMonths(r.from, r.to);
  const savings = finance.savingsRate;

  const weekday = S.weekdayProductivity(r.from, r.to);
  const bestDay = [...weekday].sort((a, b) => b.value - a.value)[0];
  const goals = r.preset === 'all'
    ? S.db.goals
    : S.db.goals.filter((g) => S.inRange(g.deadline, r) || S.inRange(g.completedAt, r));
  const goalsDone = goals.filter(S.goalDone).length;
  const goalAvg = goals.length ? Math.round(goals.reduce((a, g) => a + S.goalProgress(g), 0) / goals.length) : 0;

  const statusSlices = S.TASK_STATUSES.map((st, i) => ({
    name: st.label,
    value: tasks.filter((t) => t.status === st.id).length,
    color: ['var(--c-slate)', 'var(--c-powder)', 'var(--c-butter)', 'var(--c-sage)'][i],
  }));
  const statusTotal = statusSlices.reduce((a, s) => a + s.value, 0);

  const topCategory = finance.categories[0];
  const insights = [
    bestDay && bestDay.value > 0
      ? `Most of your finished work lands on ${bestDay.label}s in this range — protect that day for focused tasks.`
      : `No completed tasks in ${r.label} yet — pick a wider range or finish one today.`,
    overdue > 0
      ? `${overdue} task${overdue === 1 ? ' is' : 's are'} past due. Reschedule or close them to keep the list honest.`
      : 'No overdue tasks — your commitments are current.',
    leaderboard[0]
      ? `${leaderboard[0].name} is your strongest habit at ${leaderboard[0].rate.rate}% in ${r.label.toLowerCase()}.`
      : 'Add a habit to start measuring consistency.',
    topCategory
      ? `${topCategory.name} is your largest expense at ${S.inr(topCategory.value)} (${Math.round((topCategory.value / (finance.expense || 1)) * 100)}% of spending in range).`
      : `No expenses recorded in ${r.label.toLowerCase()}.`,
    `You logged ${study} minutes of learning in ${r.label.toLowerCase()} — roughly ${(study / 60).toFixed(1)} hours.`,
    goalAvg >= 50
      ? `Goals in range are ${goalAvg}% complete on average; ${goalsDone} already reached target.`
      : `Goals in range sit at ${goalAvg}% on average. Pick one and move it this week.`,
  ];

  return `
    ${pageHead('Analytics & insights', `${esc(r.label)} · lifetime ${totalTasks} tasks, ${S.db.goals.length} goals`, `${DR.dateRange('analytics')}<button class="btn" data-act="print-report">${icon('download')} Export summary</button>`)}
    ${statRow([
      { icon: 'check', tone: 'sage', label: 'Task completion', value: `${completionRate}%`, meta: `${doneTasks} of ${tasks.length} in range · ${lifetimeRate}% lifetime` },
      { icon: 'refresh', tone: 'lavender', label: 'Habit consistency', value: `${habitConsistency}%`, meta: `${habitStats.done} check-ins · ${esc(r.label)}` },
      { icon: 'book', tone: 'powder', label: 'Study in range', value: study >= 60 ? `${Math.floor(study / 60)}h ${study % 60}m` : `${study}m`, meta: `${studyTotal} min this week` },
      { icon: 'wallet', tone: 'peach', label: 'Savings rate', value: `${savings}%`, meta: `${S.inr(finance.net)} net in range` },
    ])}

    <div class="analytics-grid">
      <div class="analytics-col">
        <section class="panel">
          <div class="panel-head"><h2>Task throughput</h2><span class="sub">Completed · ${esc(r.label)}</span></div>
          <div class="panel-body">${barChart(S.completionBuckets(r.from, r.to), { height: 186, format: (v) => (v === 0 ? '' : v), label: 'Tasks completed in the selected range' })}</div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Income vs expenses</h2><span class="sub">${months.length === 1 ? S.monthLabel(months[0].key, true) : `${months.length} months to ${S.fmtDate(r.to, { month: 'short', year: 'numeric' })}`}</span>
            <div class="end"><span class="legend"><span><i style="background:var(--c-sage)"></i>Income</span><span><i style="background:var(--c-lav)"></i>Expenses</span></span></div>
          </div>
          <div class="panel-body">${groupedBars(months, [{ key: 'income', name: 'Income', color: 'var(--c-sage)' }, { key: 'expense', name: 'Expenses', color: 'var(--c-lav)' }], { height: 186, format: (v) => S.compactINR(v), label: 'Income and expenses by month' })}</div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Task mix</h2><span class="sub">${tasks.length} in range · ${totalTasks} lifetime</span></div>
          <div class="panel-body">
            ${statusTotal ? `<div class="donut-wrap">
              ${donutChart(statusSlices, { size: 176, thickness: 18, centerTop: `${completionRate}%`, centerSub: 'complete', label: 'Tasks by status' })}
              <div class="donut-legend">
                ${statusSlices.map((s) => `<div class="dl"><i style="background:${s.color}"></i><span>${esc(s.name)}</span><b>${s.value}</b></div>`).join('')}
              </div>
            </div>` : `<p class="small faint">No tasks in ${esc(r.label)}.</p>`}
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Habit leaderboard</h2><span class="sub">${esc(r.label)}</span></div>
          <div class="panel-body">
            ${leaderboard.length ? leaderboard.map((h) => `
              <div style="padding:8px 0;border-bottom:1px solid var(--line)">
                <div style="display:flex;align-items:center;gap:7px;margin-bottom:4px">
                  <span class="dot" style="background:${h.color}"></span>
                  <span style="font-size:12.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.name)}</span>${sampleTag(h.sample)}
                  <span class="small faint tnum">${h.rate.rate}%</span>
                </div>
                ${progress(h.rate.rate, h.rate.rate >= 70 ? 'green' : h.rate.rate >= 40 ? '' : 'amber', true)}
              </div>`).join('') : '<p class="small faint">No habits tracked yet.</p>'}
          </div>
        </section>
      </div>

      <div class="analytics-col">
        <section class="panel">
          <div class="panel-head"><h2>Habit consistency</h2><span class="sub">Percent complete · ${esc(r.label)}</span></div>
          <div class="panel-body">${lineChart(habitTrend, { height: 186, format: (v) => `${v}%`, suffix: '%', label: 'Habit consistency in the selected range' })}</div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Learning time</h2><span class="sub">Minutes · ${esc(r.label)}</span></div>
          <div class="panel-body">${lineChart(studyWeeks, { height: 186, format: (v) => `${v}m`, suffix: ' min', label: 'Study minutes in the selected range' })}</div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Most productive days</h2><span class="sub">Tasks completed · ${esc(r.label)}</span></div>
          <div class="panel-body">${barChart(weekday, { height: 186, format: (v) => (v === 0 ? '' : v), label: 'Tasks completed by weekday' })}</div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Goals</h2><span class="sub">${goalsDone}/${goals.length} achieved · ${esc(r.label)}</span></div>
          <div class="panel-body">
            ${goals.length ? goals.map((g) => {
              const p = S.goalProgress(g);
              return `<div style="padding:8px 0;border-bottom:1px solid var(--line)">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
                  <span style="font-size:12.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(g.title)}</span>${sampleTag(g.sample)}
                  <span class="small faint tnum">${p}%</span>
                </div>
                ${progress(p, S.goalDone(g) ? 'green' : '', true)}
              </div>`;
            }).join('') : `<p class="small faint">${S.db.goals.length ? `No goals with target dates in ${esc(r.label)}.` : 'No goals yet — add one in the Goals module.'}</p>`}
          </div>
        </section>
      </div>

      <section class="panel span-2">
        <div class="panel-head"><h2>What the numbers say</h2><span class="sub">Generated from ${esc(r.label)}</span></div>
        <div class="panel-body">
          <div class="insights">
            ${insights.map((text, i) => `<div class="insight"><span class="insight-ic tone-${TONES[i % TONES.length]}">${icon('spark')}</span><span>${esc(text)}</span></div>`).join('')}
          </div>
        </div>
      </section>
    </div>`;
}

export const ACTIONS = {
  'print-report': () => window.print(),
};

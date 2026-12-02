import * as S from '../store.js';
import {
  icon, esc, progress, emptyState, statRow, pageHead, openModal, closeModal, toast,
  field, input, select, sampleTag,
} from '../ui.js';
import { donutChart, groupedBars } from '../charts.js';
import * as DR from '../daterange.js';
import * as C from '../cats.js';

const filters = { type: 'all', category: 'all' };
const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));

const catColor = (name) => S.catColor('fin-expense', name, S.catColor('fin-income', name, '#94a3b8'));

export function render() {
  const r = DR.range('finance');
  const summary = S.financeRange(r.from, r.to);
  const lifetime = S.financeRange();
  const budget = S.monthBudget();
  const budgetKey = S.monthKey(r.to);
  const budgetSummary = S.financeSummary(budgetKey);
  const spentPct = S.pct(budgetSummary.expense, budget);
  const now = new Date();
  const isCurrent = budgetKey === S.monthKey(S.todayISO());
  const daysInMonth = S.daysInMonth(Number(budgetKey.slice(0, 4)), Number(budgetKey.slice(5, 7)));
  const dayOfMonth = isCurrent ? now.getDate() : daysInMonth;
  const daysLeft = Math.max(0, daysInMonth - dayOfMonth);
  const dailyLeft = daysLeft ? Math.round(Math.max(0, budget - budgetSummary.expense) / (daysLeft + 1)) : Math.max(0, budget - budgetSummary.expense);
  const rows = S.db.transactions
    .filter((t) => S.inRange(t.date, r))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .filter((t) => {
      if (filters.type !== 'all' && t.type !== filters.type) return false;
      if (filters.category !== 'all' && t.category !== filters.category) return false;
      return true;
    });
  const months = S.financeRangeMonths(r.from, r.to);
  const savingsGoal = S.db.goals.find((g) => g.category === 'Finance' && !S.goalDone(g)) || S.db.goals.find((g) => g.category === 'Finance');
  const catOptions = filters.type === 'income' ? S.catNames('fin-income') : filters.type === 'expense' ? S.catNames('fin-expense') : [...new Set([...S.catNames('fin-income'), ...S.catNames('fin-expense')])];
  const slices = summary.categories.slice(0, 5).map((c) => ({ name: c.name, value: c.value, color: catColor(c.name) }));
  const rest = summary.categories.slice(5).reduce((a, c) => a + c.value, 0);
  if (rest > 0) slices.push({ name: 'Other', value: rest, color: '#94a3b8' });
  const expenseTotal = summary.categories.reduce((a, c) => a + c.value, 0);

  return `
    ${pageHead('Finance', `${S.inr(lifetime.net)} lifetime net · ${lifetime.count} transactions`, `${DR.dateRange('finance')}<button class="btn btn-primary" data-act="new-transaction">${icon('plus')} Add transaction</button>`)}
    ${statRow([
      { icon: 'trend', label: 'Income', value: S.inr(summary.income), meta: `${rows.filter((t) => t.type === 'income').length} credits · ${esc(r.label)}` },
      { icon: 'wallet', label: 'Expenses', value: S.inr(summary.expense), meta: `${summary.count} transactions in range` },
      { icon: 'chart', label: 'Net cash flow', value: S.inr(summary.net), meta: `<span class="${summary.net >= 0 ? 'up' : 'down'}">${summary.net >= 0 ? 'Positive' : 'Negative'} in range</span> · ${S.inr(lifetime.net)} lifetime` },
      { icon: 'target', label: 'Savings rate', value: summary.income > 0 ? `${summary.savingsRate}%` : '—', meta: summary.income > 0 ? `of ${S.inr(summary.income)} income` : 'No income in range' },
    ])}
    <div class="fin-grid">
      <div class="fin-col">
        <section class="panel fin-tx">
          <div class="panel-head">
            <div class="panel-title-group">
              <h2>Transactions</h2>
              <span class="sub">${rows.length} of ${summary.count} · ${esc(r.label)}</span>
            </div>
            <div class="end fin-filters">
              <select class="select" data-fin="type" aria-label="Filter transaction type">
                <option value="all">All types</option>
                <option value="income"${filters.type === 'income' ? ' selected' : ''}>Income</option>
                <option value="expense"${filters.type === 'expense' ? ' selected' : ''}>Expenses</option>
              </select>
              <select class="select" data-fin="category" aria-label="Filter category">
                <option value="all">All categories</option>
                ${catOptions.map((c) => `<option value="${esc(c)}"${filters.category === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}
              </select>
            </div>
          </div>
        ${rows.length ? `<div class="list tx-list-scroll">
          ${rows.map((t) => `<div class="list-row tx-row">
            <span class="item-icon" style="background:${catColor(t.category)}1a;color:${catColor(t.category)}">${icon(t.type === 'income' ? 'trend' : 'wallet')}</span>
            <div class="row-main">
              <div class="row-title" title="${esc(t.note || t.category)}">${esc(t.note || t.category)}${sampleTag(t.sample)}</div>
              <div class="row-sub">${esc(t.category)} · ${S.fmtDate(t.date, { day: 'numeric', month: 'short' })}${t.method ? ` · ${esc(t.method)}` : ''}</div>
            </div>
            <div class="row-end">
              <span class="tx-amount ${t.type}">${t.type === 'income' ? '+' : '−'}${S.inr(t.amount)}</span>
              <span class="row-actions">
                <button class="icon-btn" data-act="edit-transaction" data-id="${t.id}" aria-label="Edit transaction">${icon('edit')}</button>
                <button class="icon-btn" data-act="delete-transaction" data-id="${t.id}" aria-label="Delete transaction">${icon('trash')}</button>
              </span>
            </div>
          </div>`).join('')}
        </div>` : emptyState(`No transactions in ${r.label}`, 'Add income or an expense, or widen the date range.', `<button class="btn btn-sm" data-act="new-transaction">${icon('plus')} Add transaction</button>`, 'wallet')}
          ${rows.length ? `<div class="fin-tx-foot">
            <div class="fin-foot-item"><i class="foot-dot" style="background:var(--c-sage)"></i><span>Income <b>${S.inr(summary.income)}</b></span></div>
            <div class="fin-foot-item"><i class="foot-dot" style="background:var(--c-lav)"></i><span>Expenses <b>${S.inr(summary.expense)}</b></span></div>
            <div class="fin-foot-item fin-foot-net"><span class="${summary.net >= 0 ? 'up' : 'down'}">Net <b>${S.inr(summary.net)}</b></span></div>
          </div>` : ''}
        </section>

        <section class="panel fin-spending">
          <div class="panel-head"><h2>Where it goes</h2><span class="sub">${esc(r.label)}</span></div>
          <div class="panel-body">
            ${slices.length ? `<div class="donut-wrap">
              ${donutChart(slices, { size: 128, thickness: 16, centerTop: S.compactINR(expenseTotal), centerSub: 'spent', label: 'Expenses by category' })}
              <div class="donut-legend">
                ${slices.map((s) => `<div class="dl"><i style="background:${s.color}"></i><span title="${esc(s.name)}">${esc(s.name)}</span><b>${expenseTotal > 0 ? Math.round((s.value / expenseTotal) * 100) : 0}%</b></div>`).join('')}
              </div>
            </div>` : `<p class="small faint">No expenses recorded in this range.</p>`}
          </div>
        </section>
      </div>

      <div class="fin-col">
        <section class="panel fin-budget">
          <div class="panel-head"><h2>Monthly budget</h2><span class="sub">${S.monthLabel(budgetKey)}</span>
            <div class="end"><button class="btn btn-sm" data-act="edit-budget">Edit</button></div>
          </div>
          <div class="panel-body">
            <div class="budget-figure"><b>${S.inr(budgetSummary.expense)}</b><small>${budget ? `spent of ${S.inr(budget)}` : 'spent · no budget set'}</small></div>
            ${budget ? `${progress(spentPct, spentPct > 90 ? 'red' : spentPct > 75 ? 'amber' : 'green')}
            <div style="display:flex;justify-content:space-between;margin-top:6px" class="small faint">
              <span>${spentPct}% used</span><span>${S.inr(Math.max(0, budget - budgetSummary.expense))} left</span>
            </div>` : `<p class="small faint" style="margin-top:8px">No monthly budget set yet — add one to track spending against a target.</p>`}
            <div class="divider"></div>
            <div class="fin-budget-grid">
              <div class="budget-row"><span class="label">Days remaining</span><span class="value">${daysLeft}</span></div>
              <div class="budget-row"><span class="label">Safe daily spend</span><span class="value">${S.inr(dailyLeft)}</span></div>
              <div class="budget-row"><span class="label">Top category</span><span class="value">${summary.categories[0] ? esc(summary.categories[0].name) : '—'}</span></div>
              ${savingsGoal ? `<div class="budget-row"><span class="label">Savings goal</span><span class="value">${savingsGoal.unit === '₹' ? `${S.compactINR(savingsGoal.current)} of ${S.compactINR(savingsGoal.target)}` : `${savingsGoal.current} / ${savingsGoal.target}`}</span></div>` : ''}
            </div>
            <div class="savings-meter ${summary.income > 0 && summary.savingsRate < 20 ? 'low' : ''}">
              <span class="stat-ic tone-sage" style="background:var(--surface);width:30px;height:30px;border-radius:9px">${icon('target')}</span>
              <span class="sm-text">
                ${summary.income > 0 ? `<b>${summary.savingsRate}% savings rate</b><small>${summary.savingsRate >= 20 ? 'On track — keep the buffer growing.' : 'Aim for 20% to build a cushion.'}</small>` : `<b>No income in range</b><small>Record income to calculate savings rate.</small>`}
              </span>
            </div>
          </div>
        </section>

        <section class="panel fin-cashflow">
          <div class="panel-head"><h2>Cash flow</h2><span class="sub">${months.length === 1 ? S.monthLabel(months[0].key, true) : `${months.length} months to ${S.fmtDate(r.to, { month: 'short', year: 'numeric' })}`}</span></div>
          <div class="panel-body">
            ${groupedBars(months, [{ key: 'income', name: 'Income', color: 'var(--c-sage)' }, { key: 'expense', name: 'Expenses', color: 'var(--c-lav)' }], { height: 176, format: (v) => S.compactINR(v), label: 'Income and expenses by month' })}
            <div class="legend" style="margin-top:10px"><span><i style="background:var(--c-sage)"></i>Income</span><span><i style="background:var(--c-lav)"></i>Expenses</span></div>
          </div>
        </section>
      </div>
    </div>`;
}

export function openTransactionModal(id) {
  const existing = id ? S.db.transactions.find((t) => t.id === id) : null;
  const t = existing || { type: 'expense', amount: '', category: 'Groceries', date: DR.range('finance').to, note: '', method: 'UPI' };
  const body = `
    <div class="row-2">
      ${field('Type', select('type', [{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }], t.type, 'id="tx-type"'))}
      ${field('Amount (₹)', `<input class="input" type="number" name="amount" min="0.01" step="0.01" value="${t.amount}" placeholder="0" required>`)}
    </div>
    <div class="row-2">
      ${field('Category', C.catSelect('category', t.type === 'income' ? 'fin-income' : 'fin-expense', t.category, 'id="tx-category"'))}
      ${field('Date', `<input class="input" type="date" name="date" value="${esc(t.date)}" required>`)}
    </div>
    ${field('Note', input('note', t.note || '', 'placeholder="What was it for?" maxlength="120"'))}
    ${field('Payment method', select('method', ['UPI', 'Card', 'Bank transfer', 'Cash'], t.method || 'UPI'))}
  `;
  openModal({
    title: existing ? 'Edit transaction' : 'Add transaction',
    subtitle: `Amounts are recorded in INR (₹).`,
    body,
    submitLabel: existing ? 'Save transaction' : 'Add transaction',
    extraFoot: existing ? `<button type="button" class="btn btn-danger left" id="delete-tx">${icon('trash')} Delete</button>` : '',
    onSubmit(form) {
      const f = form.elements;
      const amount = Number(f.amount.value);
      if (!amount || amount <= 0) {
        toast('Enter an amount greater than zero.', 'error');
        f.amount.focus();
        return false;
      }
      if (!f.date.value) {
        toast('Pick a date.', 'error');
        return false;
      }
      const payload = {
        type: f.type.value,
        amount: Math.round(amount * 100) / 100,
        category: f.category.value,
        date: f.date.value,
        note: f.note.value.trim(),
        method: f.method.value,
      };
      if (existing) Object.assign(existing, payload);
      else S.db.transactions.push({ id: S.uid('tx'), ...payload });
      S.save('transaction');
      toast(existing ? 'Transaction updated' : 'Transaction added');
    },
  });

  const typeSel = document.getElementById('tx-type');
  const catSel = document.getElementById('tx-category');
  if (typeSel && catSel) {
    typeSel.onchange = () => {
      const mod = typeSel.value === 'income' ? 'fin-income' : 'fin-expense';
      catSel.dataset.catAdd = mod;
      catSel.innerHTML = `${C.optionsHtml(mod, C.names(mod)[0])}<option value="__add__">+ Add category</option>`;
    };
  }
  const del = document.getElementById('delete-tx');
  if (del) del.onclick = () => {
    if (!confirm('Delete this transaction?')) return;
    S.db.transactions = S.db.transactions.filter((x) => x.id !== existing.id);
    S.save('transaction');
    closeModal();
    toast('Transaction deleted');
  };
}

function openBudgetModal() {
  openModal({
    title: 'Monthly budget',
    subtitle: 'Applied to every month as a spending target.',
    body: field('Budget amount (₹)', `<input class="input" type="number" name="budget" min="0" step="100" value="${S.monthBudget()}" required>`, 'Set 0 for no target'),
    submitLabel: 'Save budget',
    onSubmit(form) {
      const v = Number(form.elements.budget.value);
      if (!v || v < 0) {
        toast('Enter a valid budget.', 'error');
        return false;
      }
      S.db.profile.monthlyBudget = v;
      S.save('settings');
      toast('Budget updated');
    },
  });
}

document.addEventListener('change', (e) => {
  const el = e.target.closest('select[data-fin]');
  if (!el) return;
  filters[el.dataset.fin] = el.value;
  if (el.dataset.fin === 'type' && filters.category !== 'all') {
    const allowed = filters.type === 'income' ? S.catNames('fin-income') : filters.type === 'expense' ? S.catNames('fin-expense') : null;
    if (allowed && !allowed.includes(filters.category)) filters.category = 'all';
  }
  rerender();
});

export const ACTIONS = {
  'new-transaction': () => openTransactionModal(),
  'edit-transaction': (el) => openTransactionModal(el.dataset.id),
  'delete-transaction': (el) => {
    const t = S.db.transactions.find((x) => x.id === el.dataset.id);
    if (!t) return;
    if (!confirm(`Delete ${t.type === 'income' ? 'income' : 'expense'} of ${S.inr(t.amount)}?`)) return;
    S.db.transactions = S.db.transactions.filter((x) => x.id !== t.id);
    S.save('transaction');
    toast('Transaction deleted');
  },
  'edit-budget': () => openBudgetModal(),
};

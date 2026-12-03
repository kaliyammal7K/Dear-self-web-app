/* ============================================================
   Mira — action handlers
   ------------------------------------------------------------
   Every handler writes through the existing Dear Self store
   (S.db + S.save). Nothing is simulated: a confirmation is only
   produced after the record has actually been saved.
   Undo is a per-action restore of the exact records touched.
   ============================================================ */
import * as S from '../store.js';
import { suggestEventEmoji } from '../calemoji.js';
import { getMiraFocus, setMiraFocus } from './records.js';
import { applyBulkImport, countCurriculumItems } from './curriculum.js';
import { openCourseDetail } from '../views/learning.js';

/* ---------------- language-aware replies ---------------- */
const say = (lang, en, ta, tg) => (lang === 'ta-IN' ? ta || en : lang === 'tanglish' ? tg || en : en);

const money = (n) => S.inr(Number(n) || 0);

/* ---------------- text + matching helpers ---------------- */
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF ]+/g, ' ').replace(/\s+/g, ' ').trim();

function score(target, query) {
  const t = norm(target);
  const q = norm(query);
  if (!t || !q) return 0;
  if (t === q) return 4;
  if (t.includes(q) || q.includes(t)) return 2.5;
  const words = q.split(' ').filter((w) => w.length > 2);
  if (!words.length) return 0;
  const hits = words.filter((w) => t.includes(w)).length;
  return hits ? 1 + hits / words.length : 0;
}

function best(list, query, key = 'title') {
  let winner = null;
  let top = 0;
  list.forEach((item) => {
    const s = score(item[key], query);
    if (s > top) { top = s; winner = item; }
  });
  return top >= 1 ? winner : null;
}

function buildCurriculumLessons(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (typeof item === 'string') {
      const t = item.trim();
      return t ? { id: S.uid('lesson'), title: t, done: false, collapsed: false, topics: [] } : null;
    }
    if (!item || typeof item !== 'object') return null;
    const title = String(item.title || item.name || '').trim();
    if (!title) return null;
    const topics = Array.isArray(item.topics) ? item.topics.map((tp) => {
      if (typeof tp === 'string') {
        const tt = tp.trim();
        return tt ? { id: S.uid('topic'), title: tt, done: false, collapsed: false, subtopics: [] } : null;
      }
      if (!tp || typeof tp !== 'object') return null;
      const tt = String(tp.title || tp.name || '').trim();
      if (!tt) return null;
      const subtopics = Array.isArray(tp.subtopics)
        ? tp.subtopics.map((sb) => {
            const st = typeof sb === 'string' ? sb.trim() : String(sb?.title || sb?.name || '').trim();
            return st ? { id: S.uid('sub'), title: st, done: false } : null;
          }).filter(Boolean)
        : [];
      return { id: S.uid('topic'), title: tt, done: false, collapsed: false, subtopics };
    }).filter(Boolean) : [];
    return { id: S.uid('lesson'), title, done: false, collapsed: false, topics };
  }).filter(Boolean);
}

function buildChecklistHtml(items) {
  if (!Array.isArray(items)) return '';
  return items
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .map((item) => `<div class="note-check" data-check="1" data-done="0"><input type="checkbox" contenteditable="false"><span>${S.escapeHtml(item)}</span></div>`)
    .join('');
}

function preserveNoteImagesHtml(html) {
  return [...String(html || '').matchAll(/<(?:div|figure|p)[^>]*>[\s\S]*?data-img="[^"]+"[\s\S]*?<\/(?:div|figure|p)>|<img[^>]*data-img="[^"]+"[^>]*>/gi)]
    .map((m) => m[0])
    .join('');
}

function resolveCurriculumNode(course, query) {
  const q = String(query || '').trim();
  const lessons = course?.lessons || [];
  const ordMatch = q.match(/\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th)\s+(lesson|topic|subtopic)\b/i);
  const ordMap = { first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2, fourth: 3, '4th': 3, fifth: 4, '5th': 4 };
  if (ordMatch) {
    const idx = ordMap[ordMatch[1].toLowerCase()];
    const kind = ordMatch[2].toLowerCase();
    if (kind === 'lesson' && lessons[idx]) return { kind: 'lesson', lesson: lessons[idx] };
    const focus = getMiraFocus();
    const fl = (focus.lessonId && lessons.find((l) => l.id === focus.lessonId)) || lessons[0];
    if (kind === 'topic' && fl?.topics?.[idx]) return { kind: 'topic', lesson: fl, topic: fl.topics[idx] };
    const ft = (focus.topicId && fl?.topics?.find((t) => t.id === focus.topicId)) || fl?.topics?.[0];
    if (kind === 'subtopic' && ft?.subtopics?.[idx]) return { kind: 'subtopic', lesson: fl, topic: ft, subtopic: ft.subtopics[idx] };
  }
  const nq = norm(q);
  for (const l of lessons) {
    for (const t of (l.topics || [])) {
      for (const sub of (t.subtopics || [])) {
        if (norm(sub.title).includes(nq) || nq.includes(norm(sub.title))) return { kind: 'subtopic', lesson: l, topic: t, subtopic: sub };
      }
      if (norm(t.title).includes(nq) || nq.includes(norm(t.title))) return { kind: 'topic', lesson: l, topic: t };
    }
    if (norm(l.title).includes(nq) || nq.includes(norm(l.title))) return { kind: 'lesson', lesson: l };
  }
  return null;
}

/* ---------------- categories ---------------- */
const EXPENSE_SYNONYMS = {
  food: 'Dining', lunch: 'Dining', dinner: 'Dining', breakfast: 'Dining', restaurant: 'Dining',
  coffee: 'Dining', snack: 'Dining', tea: 'Dining', swiggy: 'Dining', zomato: 'Dining',
  grocery: 'Groceries', groceries: 'Groceries', vegetables: 'Groceries', milk: 'Groceries',
  supermarket: 'Groceries', vegetables: 'Groceries',
  petrol: 'Transport', fuel: 'Transport', diesel: 'Transport', cab: 'Transport', auto: 'Transport',
  bus: 'Transport', train: 'Transport', travel: 'Transport', uber: 'Transport', ola: 'Transport',
  rent: 'Housing', house: 'Housing', maintenance: 'Housing',
  electricity: 'Utilities', current: 'Utilities', water: 'Utilities', internet: 'Utilities',
  wifi: 'Utilities', recharge: 'Utilities', mobile: 'Utilities', gas: 'Utilities',
  netflix: 'Subscriptions', spotify: 'Subscriptions', subscription: 'Subscriptions', app: 'Subscriptions',
  doctor: 'Health', medicine: 'Health', pharmacy: 'Health', hospital: 'Health', gym: 'Health',
  clothes: 'Shopping', dress: 'Shopping', shoes: 'Shopping', amazon: 'Shopping', flipkart: 'Shopping',
  book: 'Education', course: 'Education', class: 'Education', fees: 'Education',
};
const INCOME_SYNONYMS = {
  salary: 'Salary', pay: 'Salary', freelance: 'Freelance', client: 'Freelance', project: 'Freelance',
  interest: 'Interest', bank: 'Interest', bonus: 'Other income', gift: 'Other income',
};

function resolveCategory(moduleId, text, synonyms = {}, fallback = 'Other') {
  const names = S.catNames(moduleId);
  if (!names.length) return fallback;
  const q = norm(text);
  if (!q) return names.includes(fallback) ? fallback : names[0];
  const exact = names.find((n) => norm(n) === q);
  if (exact) return exact;
  for (const [word, cat] of Object.entries(synonyms)) {
    if (new RegExp(`\\b${word}\\b`).test(q) && names.includes(cat)) return cat;
  }
  const partial = names.find((n) => q.includes(norm(n)) || norm(n).includes(q));
  if (partial) return partial;
  const fuzzy = best(names.map((n) => ({ title: n })), q);
  return fuzzy ? fuzzy.title : names.includes(fallback) ? fallback : names[0];
}

/* ---------------- undo ---------------- */
let undoEntry = null;

function setUndo(label, restore) {
  undoEntry = { label, restore };
}

export function undoLast() {
  if (!undoEntry) return { ok: false, message: 'Nothing to undo yet.' };
  const entry = undoEntry;
  undoEntry = null;
  try {
    entry.restore();
    S.save('mira-undo');
    return { ok: true, message: `Undid: ${entry.label}.` };
  } catch (err) {
    return { ok: false, message: 'That action could not be undone.' };
  }
}

const clone = (v) => JSON.parse(JSON.stringify(v));

/* ---------------- duplicate guard (this session) ---------------- */
const recent = new Map();
function duplicate(key, seconds = 20) {
  const seen = recent.get(key);
  const now = Date.now();
  if (seen && now - seen < seconds * 1000) return true;
  recent.set(key, now);
  return false;
}

/* ---------------- record helpers ---------------- */
function findTask(query) {
  return best(S.db.tasks.filter((t) => t.status !== 'done'), query);
}
function findHabit(query) {
  return best(S.db.habits, query, 'name');
}
function findNote(query) {
  if (!query) return null;
  return best(S.db.notes.filter((n) => !n.archived), query) ||
    S.db.notes.find((n) => (n.tags || []).some((t) => score(t, query) >= 1)) ||
    S.db.notes.find((n) => norm(S.stripHtml(n.body)).includes(norm(query))) || null;
}
function findCourse(query) {
  return best(S.db.courses, query);
}
function findEvent(query) {
  return best(S.db.events, query);
}
function findGoal(query) {
  return best(S.db.goals, query);
}

const plain = (html) => S.stripHtml(html);

/* ---------------- previews ---------------- */
function preview(title, lines) {
  return { title, lines };
}

/* ---------------- handler ---------------- */
/**
 * handle(parsed) → one of
 *   { status:'done', message, undoable? }         saved already
 *   { status:'confirm', preview, apply() }         sensitive change, not saved yet
 *   { status:'ask', question, slot }               essential info missing
 *   { status:'error', message }
 */
export async function handle(p) {
  const lang = p.lang;
  const s = p.slots || {};
  const intent = p.intent;

  switch (intent) {
    /* ---------------- finance ---------------- */
    case 'finance.add':
    case 'finance.income': {
      if (!s.amount || !(s.amount > 0)) {
        return { status: 'ask', slot: 'amount', question: say(lang, 'How much was it?', 'எவ்வளவு?', 'Evlo?') };
      }
      const type = intent === 'finance.income' ? 'income' : 'expense';
      const moduleId = type === 'income' ? 'fin-income' : 'fin-expense';
      const category = resolveCategory(moduleId, `${s.description || ''} ${s.text || ''}`, type === 'income' ? INCOME_SYNONYMS : EXPENSE_SYNONYMS, type === 'income' ? 'Other income' : 'Other');
      const note = (s.description || '').replace(/\b(for|on|of|the|a)\b/g, ' ').replace(/\s+/g, ' ').trim() || category;
      const date = s.date || S.todayISO();
      const key = `tx:${type}:${s.amount}:${category}:${date}:${norm(note)}`;
      const apply = () => {
        if (duplicate(key)) {
          return { ok: true, message: say(lang, 'That looks like a duplicate, so I did not add it again.', 'இது ஏற்கனவே உள்ளது, மீண்டும் சேர்க்கவில்லை.', 'Idhu already irukku, again add pannala.') };
        }
        const tx = { id: S.uid('tx'), type, amount: Number(s.amount), category, note, date, method: 'Mira' };
        S.db.transactions.unshift(tx);
        S.save('mira-transaction');
        setUndo(`${type === 'income' ? 'income' : 'expense'} ${money(tx.amount)}`, () => {
          S.db.transactions = S.db.transactions.filter((t) => t.id !== tx.id);
        });
        const when = date === S.todayISO() ? 'today' : S.fmtDate(date);
        return {
          ok: true,
          undoable: true,
          message: type === 'income'
            ? say(lang, `Added income of ${money(tx.amount)} under ${category}.`, `${money(tx.amount)} வருமானம் ${category} பிரிவில் சேர்க்கப்பட்டது.`, `${money(tx.amount)} income ${category} la add panniten.`)
            : say(lang, `Done! Added ${money(tx.amount)} to ${category} for ${when}.`, `${money(tx.amount)} ${category} செலவு ${when === 'today' ? 'இன்று' : when} சேர்க்கப்பட்டது.`, `${money(tx.amount)} ${category} ku ${when === 'today' ? 'inniku' : when} add panniten.`),
          record: { kind: 'transaction', id: tx.id },
        };
      };
      if (S.db.profile?.mira?.confirmSensitive === false) return { status: 'done', ...apply() };
      return {
        status: 'confirm',
        preview: preview(type === 'income' ? 'Income preview' : 'Expense preview', [
          ['Amount', money(s.amount)],
          ['Category', category],
          ['Note', note],
          ['Date', S.fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })],
        ]),
        apply,
      };
    }

    case 'finance.update': {
      const q = (s.target || s.description || '').trim();
      const tx = (s.id && S.db.transactions.find((t) => t.id === s.id))
        || S.db.transactions.find((t) => norm(t.note).includes(norm(q)) || norm(t.category).includes(norm(q)));
      if (!tx) return { status: 'error', message: say(lang, 'I could not find that transaction.', 'அந்த பரிவர்த்தனை கிடைக்கவில்லை.', 'Andha transaction kandupidikkala.') };
      const before = { ...tx };
      if (s.amount !== undefined && Number(s.amount) > 0) tx.amount = Number(s.amount);
      if (s.newDescription || s.description) tx.note = String(s.newDescription || s.description).trim();
      if (s.category) tx.category = s.category;
      if (s.date) tx.date = s.date;
      if (s.type === 'income' || s.type === 'expense') tx.type = s.type;
      S.save('mira-transaction');
      setUndo(`edit transaction “${tx.note}”`, () => Object.assign(tx, before));
      return { status: 'done', undoable: true, message: say(lang, `Updated transaction “${tx.note}” (${money(tx.amount)}).`, `பரிவர்த்தனை புதுப்பிக்கப்பட்டது.`, `Transaction update pannitten.`), navigate: '#/finance' };
    }

    case 'finance.delete': {
      const q = (s.target || s.description || '').trim();
      const tx = (s.id && S.db.transactions.find((t) => t.id === s.id))
        || S.db.transactions.find((t) => norm(t.note).includes(norm(q)) || norm(t.category).includes(norm(q)));
      if (!tx) return { status: 'error', message: say(lang, 'I could not find that transaction.', 'அந்த பரிவர்த்தனை கிடைக்கவில்லை.', 'Andha transaction kandupidikkala.') };
      const idx = S.db.transactions.indexOf(tx);
      S.db.transactions = S.db.transactions.filter((t) => t.id !== tx.id);
      S.save('mira-transaction');
      setUndo(`delete transaction “${tx.note}”`, () => { S.db.transactions.splice(Math.max(0, idx), 0, tx); });
      return { status: 'done', undoable: true, message: say(lang, `Deleted transaction “${tx.note}” (${money(tx.amount)}).`, `பரிவர்த்தனை நீக்கப்பட்டது.`, `Transaction delete pannitten.`), navigate: '#/finance' };
    }

    case 'finance.budget.set': {
      const amount = Math.max(0, Number(s.amount ?? s.budget) || 0);
      if (!amount) return { status: 'ask', slot: 'amount', question: say(lang, 'What monthly budget should I set?', 'மாதாந்திர பட்ஜெட் எவ்வளவு?', 'Monthly budget evlo set pannanum?') };
      const prev = S.db.profile.monthlyBudget;
      S.db.profile.monthlyBudget = amount;
      S.save('mira-budget');
      setUndo('monthly budget', () => { S.db.profile.monthlyBudget = prev; });
      return { status: 'done', undoable: true, message: say(lang, `Set monthly budget to ${money(amount)}.`, `மாதாந்திர பட்ஜெட் ${money(amount)} ஆக அமைக்கப்பட்டது.`, `Monthly budget ${money(amount)} set pannitten.`), navigate: '#/finance' };
    }

    case 'finance.summary': {
      let from = '';
      let to = S.todayISO();
      let label = 'this month';
      if (s.range === 'today') { from = S.todayISO(); label = 'today'; }
      else if (s.range === 'week') { from = S.shift(S.todayISO(), -6); label = 'the last 7 days'; }
      else if (s.range === 'last-week') { to = S.shift(S.todayISO(), -7); from = S.shift(to, -6); label = 'last week'; }
      else if (s.range === 'last-month') {
        const d = S.parseISO(S.todayISO());
        const first = new Date(d.getFullYear(), d.getMonth() - 1, 1);
        const last = new Date(d.getFullYear(), d.getMonth(), 0);
        from = S.iso(first); to = S.iso(last); label = 'last month';
      } else {
        from = `${S.todayISO().slice(0, 7)}-01`;
      }
      const sum = S.financeRange(from, to);
      const top = sum.categories[0];
      const text = sum.expense
        ? say(lang,
          `You spent ${money(sum.expense)} ${label}${top ? `, mostly on ${top.name} (${money(top.value)})` : ''}. Income was ${money(sum.income)}.`,
          `${label === 'this month' ? 'இந்த மாதம்' : label} ${money(sum.expense)} செலவு செய்துள்ளீர்கள்${top ? `, அதிகம் ${top.name}` : ''}.`,
          `${label === 'this month' ? 'Intha month' : label} ${money(sum.expense)} spend pannirukeenga${top ? `, mostly ${top.name}` : ''}.`)
        : say(lang, `No expenses recorded ${label}.`, `${label} எந்த செலவும் இல்லை.`, `${label} expense onnum illa.`);
      return { status: 'done', message: text, navigate: '#/finance' };
    }

    /* ---------------- tasks ---------------- */
    case 'task.create': {
      const title = (s.title || '').trim();
      if (!title) return { status: 'ask', slot: 'title', question: say(lang, 'What should I remind you about?', 'எதை நினைவூட்ட வேண்டும்?', 'Enna remind pannanum?') };
      if (!s.forceCreate) {
        const existing = S.openTasks().find((t) => norm(t.title) === norm(title));
        if (existing) {
          return { status: 'done', message: say(lang, `“${existing.title}” is already on your list.`, `“${existing.title}” ஏற்கனவே உள்ளது.`, `“${existing.title}” already irukku.`), navigate: '#/tasks' };
        }
      }
      const task = {
        id: S.uid('task'),
        title,
        notes: '',
        status: 'todo',
        priority: s.priority || 'medium',
        project: s.project || (S.catNames('tasks').includes('Personal') ? 'Personal' : S.catNames('tasks')[0] || 'Personal'),
        due: s.due || S.todayISO(),
        start: S.todayISO(),
        tags: ['mira'],
        subtasks: [],
        createdAt: S.todayISO(),
        completedAt: null,
      };
      S.db.tasks.unshift(task);
      S.save('mira-task');
      setUndo(`task “${title}”`, () => { S.db.tasks = S.db.tasks.filter((t) => t.id !== task.id); });
      const whenLabel = s.dateLabel || (task.due === S.todayISO() ? 'today' : S.fmtDate(task.due));
      return {
        status: 'done',
        undoable: true,
        message: say(lang, `Added “${title}” for ${whenLabel}.`, `“${title}” ${whenLabel === 'today' ? 'இன்று' : whenLabel} சேர்க்கப்பட்டது.`, `“${title}” ${whenLabel === 'today' ? 'inniku' : whenLabel} add panniten.`),
        record: { kind: 'task', id: task.id },
        navigate: '#/tasks',
      };
    }

    case 'complete': {
      const target = s.target || '';
      const habit = findHabit(target);
      const task = findTask(target);
      const habitScore = habit ? score(habit.name, target) : 0;
      const taskScore = task ? score(task.title, target) : 0;
      if (!habit && !task) {
        return { status: 'error', message: say(lang, `I couldn't find “${target}” in your tasks or habits.`, `“${target}” கிடைக்கவில்லை.`, `“${target}” kandupidikkala.`) };
      }
      if (habit && habitScore >= taskScore) {
        const day = s.date || S.todayISO();
        const prev = { ...(habit.log || {}) };
        habit.log = habit.log || {};
        habit.log[day] = true;
        S.save('mira-habit');
        setUndo(`habit “${habit.name}”`, () => { habit.log = prev; });
        const streak = S.habitStreak(habit);
        return {
          status: 'done', undoable: true,
          message: say(lang, `Marked “${habit.name}” complete — ${streak} day streak.`, `“${habit.name}” முடிந்தது — ${streak} நாள் தொடர்.`, `“${habit.name}” done — ${streak} day streak!`),
          record: { kind: 'habit', id: habit.id }, navigate: '#/habits',
        };
      }
      const prev = { status: task.status, completedAt: task.completedAt };
      S.setTaskStatus(task.id, 'done');
      setUndo(`task “${task.title}”`, () => { task.status = prev.status; task.completedAt = prev.completedAt; });
      return {
        status: 'done', undoable: true,
        message: say(lang, `Completed “${task.title}”.`, `“${task.title}” முடிந்தது.`, `“${task.title}” complete pannitten.`),
        record: { kind: 'task', id: task.id }, navigate: '#/tasks',
      };
    }

    case 'task.update': {
      const target = s.target || s.title;
      const task = (s.id && S.db.tasks.find((t) => t.id === s.id))
        || (target ? findTask(target) : S.db.tasks.find((t) => t.id === getMiraFocus().taskId));
      if (!task) return { status: 'error', message: say(lang, `I couldn't find a task called “${target || ''}”.`, `“${target || ''}” பணி கிடைக்கவில்லை.`, `“${target || ''}” task kandupidikkala.`) };
      const before = clone(task);
      if (s.newTitle) task.title = String(s.newTitle).trim();
      if (s.priority) task.priority = s.priority;
      if (s.due) task.due = s.due;
      if (s.project || s.category) task.project = s.project || s.category;
      if (s.notes !== undefined) task.notes = String(s.notes);
      if (Array.isArray(s.addSubtasks) && s.addSubtasks.length) {
        task.subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
        for (const st of s.addSubtasks) {
          const title = String(st || '').trim();
          if (title && !task.subtasks.some((x) => norm(x.title) === norm(title))) {
            task.subtasks.push({ id: S.uid('sub'), title, done: false });
          }
        }
      }
      if (s.toggleSubtask) {
        const sub = (task.subtasks || []).find((x) => norm(x.title).includes(norm(s.toggleSubtask)));
        if (sub) sub.done = s.subtaskDone !== undefined ? Boolean(s.subtaskDone) : !sub.done;
      }
      if (s.status) {
        task.status = s.status;
        task.completedAt = s.status === 'done' ? S.todayISO() : null;
      }
      S.save('mira-task');
      setMiraFocus({ taskId: task.id, taskTitle: task.title });
      setUndo(`task “${task.title}”`, () => { Object.assign(task, before); });
      return {
        status: 'done', undoable: true,
        message: say(lang,
          `Updated “${task.title}”${s.priority ? ` to ${s.priority} priority` : ''}${s.due ? `, due ${S.fmtDate(task.due)}` : ''}${s.status ? ` (${s.status})` : ''}.`,
          `“${task.title}” புதுப்பிக்கப்பட்டது.`, `“${task.title}” update pannitten.`),
        record: { kind: 'task', id: task.id },
        navigate: '#/tasks',
      };
    }

    case 'task.reopen': {
      const target = s.target || s.title || '';
      const task = best(S.db.tasks.filter((t) => t.status === 'done'), target) || findTask(target);
      if (!task) return { status: 'error', message: say(lang, `I couldn't find a task called “${target}”.`, `“${target}” பணி கிடைக்கவில்லை.`, `“${target}” task kandupidikkala.`) };
      const before = { status: task.status, completedAt: task.completedAt };
      task.status = 'todo';
      task.completedAt = null;
      S.save('mira-task');
      setUndo(`reopen “${task.title}”`, () => { task.status = before.status; task.completedAt = before.completedAt; });
      return {
        status: 'done', undoable: true,
        message: say(lang, `Marked “${task.title}” as open again.`, `“${task.title}” மீண்டும் திறக்கப்பட்டது.`, `“${task.title}” reopen pannitten.`),
        navigate: '#/tasks',
      };
    }

    case 'task.delete': {
      const target = s.target || s.title || '';
      const task = findTask(target);
      if (!task) return { status: 'error', message: say(lang, `I couldn't find a task called “${target}”.`, `“${target}” பணி கிடைக்கவில்லை.`, `“${target}” task kandupidikkala.`) };
      const idx = S.db.tasks.indexOf(task);
      S.db.tasks = S.db.tasks.filter((t) => t.id !== task.id);
      S.save('mira-task');
      setUndo(`delete task “${task.title}”`, () => { S.db.tasks.splice(Math.max(0, idx), 0, task); });
      return {
        status: 'done', undoable: true,
        message: say(lang, `Deleted task “${task.title}”.`, `“${task.title}” பணி நீக்கப்பட்டது.`, `“${task.title}” task delete pannitten.`),
        navigate: '#/tasks',
      };
    }

    /* ---------------- habits ---------------- */
    case 'habit.create': {
      const name = (s.name || '').trim();
      if (!name) return { status: 'ask', slot: 'name', question: say(lang, 'Which habit should I track?', 'எந்த பழக்கத்தை கண்காணிக்க வேண்டும்?', 'Enna habit track pannanum?') };
      if (S.db.habits.some((h) => norm(h.name) === norm(name))) {
        return { status: 'done', message: say(lang, `“${name}” is already tracked.`, `“${name}” ஏற்கனவே உள்ளது.`, `“${name}” already track pandrom.`), navigate: '#/habits' };
      }
      const target = Math.min(7, Math.max(1, Number(s.target) || 7));
      const habit = { id: S.uid('habit'), name, target, color: s.color || '#7864b0', category: s.category || 'Health', log: {}, createdAt: S.todayISO() };
      S.db.habits.unshift(habit);
      S.save('mira-habit');
      setUndo(`habit “${name}”`, () => { S.db.habits = S.db.habits.filter((h) => h.id !== habit.id); });
      return { status: 'done', undoable: true, message: say(lang, `Started tracking “${name}”.`, `“${name}” பழக்கம் தொடங்கியது.`, `“${name}” habit start pannitten.`), navigate: '#/habits' };
    }

    case 'habit.done': {
      const habit = findHabit(s.name || s.target || '');
      if (!habit) return { status: 'error', message: say(lang, `I couldn't find a habit called “${s.name || s.target}”.`, `“${s.name || s.target}” பழக்கம் கிடைக்கவில்லை.`, `“${s.name || s.target}” habit kandupidikkala.`) };
      const day = s.date || S.todayISO();
      const prev = { ...(habit.log || {}) };
      habit.log = habit.log || {};
      habit.log[day] = true;
      S.save('mira-habit');
      setUndo(`habit “${habit.name}”`, () => { habit.log = prev; });
      const streak = S.habitStreak(habit);
      return {
        status: 'done', undoable: true,
        message: say(lang, `Marked “${habit.name}” as completed — ${streak} day streak.`, `“${habit.name}” முடிந்தது — ${streak} நாள் தொடர்.`, `“${habit.name}” done — ${streak} day streak!`),
        record: { kind: 'habit', id: habit.id }, navigate: '#/habits',
      };
    }

    case 'habit.undone': {
      const habit = findHabit(s.name || s.target || '');
      if (!habit) return { status: 'error', message: say(lang, `I couldn't find a habit called “${s.name || s.target}”.`, `“${s.name || s.target}” பழக்கம் கிடைக்கவில்லை.`, `“${s.name || s.target}” habit kandupidikkala.`) };
      const day = s.date || S.todayISO();
      const prev = { ...(habit.log || {}) };
      habit.log = habit.log || {};
      delete habit.log[day];
      S.save('mira-habit');
      setUndo(`undo check-in for “${habit.name}”`, () => { habit.log = prev; });
      const when = day === S.todayISO() ? 'today' : S.fmtDate(day);
      return {
        status: 'done', undoable: true,
        message: say(lang, `Marked “${habit.name}” as incomplete for ${when}.`, `“${habit.name}” ${when === 'today' ? 'இன்று' : when} முடிக்கப்படாததாக மாற்றப்பட்டது.`, `“${habit.name}” ${when === 'today' ? 'inniku' : when} incomplete aakitten.`),
        record: { kind: 'habit', id: habit.id }, navigate: '#/habits',
      };
    }

    case 'habit.edit': {
      const habit = findHabit(s.name || s.target || '');
      if (!habit) return { status: 'error', message: say(lang, `I couldn't find a habit called “${s.name || s.target}”.`, `“${s.name || s.target}” பழக்கம் கிடைக்கவில்லை.`, `“${s.name || s.target}” habit kandupidikkala.`) };
      const before = { name: habit.name, target: habit.target, category: habit.category, color: habit.color };
      if (s.newName) habit.name = String(s.newName).trim();
      if (s.target) habit.target = Math.min(7, Math.max(1, Number(s.target) || habit.target));
      if (s.category) habit.category = s.category;
      if (s.color) habit.color = s.color;
      S.save('mira-habit');
      setUndo(`edit habit “${habit.name}”`, () => { habit.name = before.name; habit.target = before.target; habit.category = before.category; habit.color = before.color; });
      return {
        status: 'done', undoable: true,
        message: say(lang, `Updated habit “${habit.name}”.`, `“${habit.name}” புதுப்பிக்கப்பட்டது.`, `“${habit.name}” habit update pannitten.`),
        navigate: '#/habits',
      };
    }

    case 'habit.delete': {
      const habit = findHabit(s.name || s.target || '');
      if (!habit) return { status: 'error', message: say(lang, `I couldn't find a habit called “${s.name || s.target}”.`, `“${s.name || s.target}” பழக்கம் கிடைக்கவில்லை.`, `“${s.name || s.target}” habit kandupidikkala.`) };
      const idx = S.db.habits.indexOf(habit);
      S.db.habits = S.db.habits.filter((h) => h.id !== habit.id);
      S.save('mira-habit');
      setUndo(`delete habit “${habit.name}”`, () => { S.db.habits.splice(Math.max(0, idx), 0, habit); });
      return {
        status: 'done', undoable: true,
        message: say(lang, `Deleted habit “${habit.name}”.`, `“${habit.name}” பழக்கம் நீக்கப்பட்டது.`, `“${habit.name}” habit delete pannitten.`),
        navigate: '#/habits',
      };
    }

    case 'habit.progress': {
      if (!S.db.habits.length) return { status: 'done', message: say(lang, 'You have no habits yet.', 'இன்னும் பழக்கங்கள் இல்லை.', 'Habits onnum illa.') };
      const rows = S.db.habits.slice(0, 3).map((h) => {
        const r = S.habitRate(h, 30);
        return `${h.name} ${r.rate}% (${r.done}/${r.total})`;
      });
      return {
        status: 'done',
        message: say(lang, `Last 30 days: ${rows.join('; ')}.`, `கடந்த 30 நாட்கள்: ${rows.join('; ')}.`, `Last 30 days: ${rows.join('; ')}.`),
        navigate: '#/habits',
      };
    }

    /* ---------------- notes ---------------- */
    case 'note.create': {
      const title = (s.title || '').trim() || 'Mira note';
      const folder = S.catNames('notes').includes(s.folder) ? s.folder : (S.catNames('notes')[0] || 'Personal');
      const contentHtml = s.content ? `<p>${S.escapeHtml(String(s.content).trim())}</p>` : '';
      const checklistHtml = buildChecklistHtml(s.checklist || s.items);
      const tags = Array.isArray(s.tags) && s.tags.length ? s.tags.map((t) => String(t).trim()).filter(Boolean) : ['mira', ...(checklistHtml ? ['checklist'] : [])];
      const validColors = ['none', 'lavender', 'sage', 'peach', 'powder', 'butter', 'pink'];
      const color = validColors.includes(s.color) ? s.color : (checklistHtml ? 'pink' : 'lavender');
      const note = {
        id: S.uid('note'), title, body: `${contentHtml}${checklistHtml}`,
        folder, tags, color, pinned: Boolean(s.pinned), archived: false,
        date: S.todayISO(), updatedAt: S.todayISO(),
      };
      S.db.notes.unshift(note);
      S.save('mira-note');
      setMiraFocus({ noteId: note.id, noteTitle: note.title });
      setUndo(`note “${title}”`, () => { S.db.notes = S.db.notes.filter((n) => n.id !== note.id); });
      return { status: 'done', undoable: true, message: say(lang, `Sure, created the note “${title}”.`, `“${title}” குறிப்பு உருவாக்கப்பட்டது.`, `“${title}” note create pannitten.`), record: { kind: 'note', id: note.id }, navigate: '#/notes' };
    }

    case 'note.append': {
      const content = (s.content || '').trim();
      if (!content) return { status: 'ask', slot: 'content', question: say(lang, 'What should I add to the note?', 'குறிப்பில் என்ன சேர்க்க வேண்டும்?', 'Note la enna add pannanum?') };
      const note = (s.id && S.db.notes.find((n) => n.id === s.id))
        || findNote(s.title)
        || findNote(s.noteHint)
        || (getMiraFocus().noteId && S.db.notes.find((n) => n.id === getMiraFocus().noteId))
        || S.db.notes.find((n) => !n.archived);
      if (!note) return { status: 'error', message: say(lang, 'I could not find that note. Try saying the note title.', 'அந்த குறிப்பு கிடைக்கவில்லை.', 'Andha note kandupidikkala.') };
      const before = note.body;
      note.body = `${note.body || ''}<p>${S.escapeHtml(content)}</p>`;
      note.updatedAt = S.todayISO();
      S.save('mira-note');
      setMiraFocus({ noteId: note.id, noteTitle: note.title });
      setUndo(`note “${note.title}”`, () => { note.body = before; note.updatedAt = S.todayISO(); });
      return { status: 'done', undoable: true, message: say(lang, `Added that to “${note.title}”.`, `“${note.title}” குறிப்பில் சேர்க்கப்பட்டது.`, `“${note.title}” note la add pannitten.`), record: { kind: 'note', id: note.id }, navigate: '#/notes' };
    }

    case 'note.update': {
      const note = (s.id && S.db.notes.find((n) => n.id === s.id))
        || (s.title && findNote(s.title))
        || (s.noteHint && findNote(s.noteHint))
        || (getMiraFocus().noteId && S.db.notes.find((n) => n.id === getMiraFocus().noteId));
      if (!note) return { status: 'error', message: say(lang, 'I could not find that note.', 'அந்த குறிப்பு கிடைக்கவில்லை.', 'Andha note kandupidikkala.') };
      const before = clone(note);
      if (s.newTitle) note.title = String(s.newTitle).trim();
      if (s.content !== undefined) {
        const imgs = preserveNoteImagesHtml(note.body);
        const textHtml = String(s.content).trim() ? `<p>${S.escapeHtml(String(s.content).trim())}</p>` : '';
        note.body = `${textHtml}${imgs}`;
      }
      if (s.append) note.body = `${note.body || ''}<p>${S.escapeHtml(String(s.append).trim())}</p>`;
      const validColors = ['none', 'lavender', 'sage', 'peach', 'powder', 'butter', 'pink'];
      if (s.color && validColors.includes(s.color)) note.color = s.color;
      if (s.folder) note.folder = String(s.folder).trim();
      if (Array.isArray(s.tags)) note.tags = s.tags.map((t) => String(t).trim()).filter(Boolean);
      if (Array.isArray(s.addTags)) note.tags = [...new Set([...(note.tags || []), ...s.addTags.map((t) => String(t).trim()).filter(Boolean)])];
      if (s.pinned !== undefined) note.pinned = Boolean(s.pinned);
      if (s.archived !== undefined) note.archived = Boolean(s.archived);
      note.updatedAt = S.todayISO();
      S.save('mira-note');
      setMiraFocus({ noteId: note.id, noteTitle: note.title });
      setUndo(`update note “${note.title}”`, () => Object.assign(note, before));
      return { status: 'done', undoable: true, message: say(lang, `Updated note “${note.title}”.`, `“${note.title}” குறிப்பு புதுப்பிக்கப்பட்டது.`, `“${note.title}” note update pannitten.`), record: { kind: 'note', id: note.id }, navigate: '#/notes' };
    }

    case 'note.check': {
      const itemsList = Array.isArray(s.items) && s.items.length
        ? s.items.map((x) => String(x || '').trim()).filter(Boolean)
        : [(s.item || '').trim()].filter(Boolean);
      if (!itemsList.length) return { status: 'ask', slot: 'item', question: say(lang, 'What should I add to the checklist?', 'பட்டியலில் என்ன சேர்க்க வேண்டும்?', 'Checklist la enna add pannanum?') };
      let note = (s.id && S.db.notes.find((n) => n.id === s.id))
        || findNote(s.noteHint)
        || (!s.noteHint && getMiraFocus().noteId ? S.db.notes.find((n) => n.id === getMiraFocus().noteId) : null);
      let created = false;
      if (!note) {
        const hint = (s.noteHint || '').replace(/\b(note|checklist|list)\b/gi, ' ').replace(/\s+/g, ' ').trim();
        const title = hint ? hint.replace(/^\w/, (c) => c.toUpperCase()) : 'Shopping';
        const existing = findNote(title);
        if (existing) note = existing;
        else {
          note = {
            id: S.uid('note'), title, body: '',
            folder: S.catNames('notes').includes('Personal') ? 'Personal' : S.catNames('notes')[0] || 'Personal',
            tags: ['mira', 'checklist'], color: 'pink', pinned: false, archived: false,
            date: S.todayISO(), updatedAt: S.todayISO(),
          };
          S.db.notes.unshift(note);
          created = true;
        }
      }
      const before = note.body;
      note.body = `${note.body || ''}${buildChecklistHtml(itemsList)}`;
      note.updatedAt = S.todayISO();
      S.save('mira-note');
      setMiraFocus({ noteId: note.id, noteTitle: note.title });
      setUndo(`checklist item in “${note.title}”`, () => {
        if (created) S.db.notes = S.db.notes.filter((n) => n.id !== note.id);
        else note.body = before;
      });
      const label = itemsList.length === 1 ? `“${itemsList[0]}”` : `${itemsList.length} items`;
      return {
        status: 'done', undoable: true,
        message: created
          ? say(lang, `Created “${note.title}” and added ${label}.`, `“${note.title}” உருவாக்கி ${label} சேர்க்கப்பட்டது.`, `“${note.title}” create panni ${label} add pannitten.`)
          : say(lang, `Sure, added ${label} to “${note.title}”.`, `“${note.title}” பட்டியலில் ${label} சேர்க்கப்பட்டது.`, `“${note.title}” list la ${label} add pannitten.`),
        record: { kind: 'note', id: note.id },
        navigate: '#/notes',
      };
    }

    case 'note.checkDone': {
      const item = (s.item || '').trim();
      if (!item) return { status: 'ask', slot: 'item', question: say(lang, 'Which checklist item should I update?', 'எந்த பட்டியல் உருப்படியை மாற்ற வேண்டும்?', 'Endha checklist item update pannanum?') };
      const nextDone = s.done !== false;
      const note = (s.id && S.db.notes.find((n) => n.id === s.id))
        || findNote(s.noteHint)
        || (getMiraFocus().noteId && S.db.notes.find((n) => n.id === getMiraFocus().noteId && norm(plain(n.body)).includes(norm(item))))
        || S.db.notes.find((n) => norm(plain(n.body)).includes(norm(item)));
      if (!note) return { status: 'error', message: say(lang, 'I could not find that checklist item.', 'அந்த உருப்படி கிடைக்கவில்லை.', 'Andha item kandupidikkala.') };
      const before = note.body;
      let changed = false;
      note.body = String(note.body || '').replace(/<div class="note-check[^"]*"[^>]*>[\s\S]*?<\/div>/gi, (rowHtml) => {
        if (changed || !norm(plain(rowHtml)).includes(norm(item))) return rowHtml;
        changed = true;
        if (nextDone) {
          return rowHtml
            .replace(/data-done="[01]"/, 'data-done="1"')
            .replace(/class="note-check(?:\s+done)?"/, 'class="note-check done"')
            .replace(/<input(?![^>]*checked)/, '<input checked');
        }
        return rowHtml
          .replace(/data-done="[01]"/, 'data-done="0"')
          .replace(/class="note-check\s+done"/, 'class="note-check"')
          .replace(/(<input[^>]*)\s+checked(?:="[^"]*")?/i, '$1');
      });
      if (!changed) return { status: 'error', message: say(lang, `“${item}” is not in that checklist.`, `“${item}” அந்த பட்டியலில் இல்லை.`, `“${item}” andha list la illa.`) };
      note.updatedAt = S.todayISO();
      S.save('mira-note');
      setMiraFocus({ noteId: note.id, noteTitle: note.title });
      setUndo(`checklist item in “${note.title}”`, () => { note.body = before; });
      return {
        status: 'done', undoable: true,
        message: nextDone
          ? say(lang, `Ticked off “${item}”.`, `“${item}” முடிந்ததாக குறிக்கப்பட்டது.`, `“${item}” done nu mark pannitten.`)
          : say(lang, `Unchecked “${item}” in “${note.title}”.`, `“${item}” மீண்டும் திறக்கப்பட்டது.`, `“${item}” uncheck pannitten.`),
        record: { kind: 'note', id: note.id }, navigate: '#/notes',
      };
    }

    case 'note.checkEdit': {
      const item = (s.item || '').trim();
      if (!item) return { status: 'ask', slot: 'item', question: say(lang, 'Which checklist item should I edit or remove?', 'எந்த பட்டியல் உருப்படியை மாற்ற வேண்டும்?', 'Endha item edit pannanum?') };
      const note = (s.id && S.db.notes.find((n) => n.id === s.id))
        || findNote(s.noteHint)
        || (getMiraFocus().noteId && S.db.notes.find((n) => n.id === getMiraFocus().noteId))
        || S.db.notes.find((n) => norm(plain(n.body)).includes(norm(item)));
      if (!note) return { status: 'error', message: say(lang, 'I could not find that checklist item.', 'அந்த உருப்படி கிடைக்கவில்லை.', 'Andha item kandupidikkala.') };
      const before = note.body;
      let changed = false;
      note.body = String(note.body || '').replace(/<div class="note-check[^"]*"[^>]*>[\s\S]*?<\/div>/gi, (rowHtml) => {
        if (changed || !norm(plain(rowHtml)).includes(norm(item))) return rowHtml;
        changed = true;
        if (s.remove) return '';
        if (s.newItem) return rowHtml.replace(/<span>[\s\S]*?<\/span>/i, `<span>${S.escapeHtml(String(s.newItem).trim())}</span>`);
        return rowHtml;
      });
      if (!changed) return { status: 'error', message: say(lang, `“${item}” is not in that checklist.`, `“${item}” அந்த பட்டியலில் இல்லை.`, `“${item}” andha list la illa.`) };
      note.updatedAt = S.todayISO();
      S.save('mira-note');
      setUndo(`checklist in “${note.title}”`, () => { note.body = before; });
      return { status: 'done', undoable: true, message: say(lang, s.remove ? `Removed “${item}” from “${note.title}”.` : `Updated “${item}” in “${note.title}”.`, `“${note.title}” புதுப்பிக்கப்பட்டது.`, `“${note.title}” update pannitten.`), record: { kind: 'note', id: note.id }, navigate: '#/notes' };
    }

    case 'note.delete': {
      const note = (s.id && S.db.notes.find((n) => n.id === s.id))
        || findNote(s.title || s.noteHint || '');
      if (!note) return { status: 'error', message: say(lang, 'I could not find that note.', 'அந்த குறிப்பு கிடைக்கவில்லை.', 'Andha note kandupidikkala.') };
      const idx = S.db.notes.indexOf(note);
      S.db.notes = S.db.notes.filter((n) => n.id !== note.id);
      S.save('mira-note');
      setUndo(`delete note “${note.title}”`, () => { S.db.notes.splice(Math.max(0, idx), 0, note); });
      return { status: 'done', undoable: true, message: say(lang, `Deleted note “${note.title}”.`, `“${note.title}” குறிப்பு நீக்கப்பட்டது.`, `“${note.title}” note delete pannitten.`), navigate: '#/notes' };
    }

    case 'note.find': {
      const note = findNote(s.query);
      if (!note) return { status: 'error', message: say(lang, `I couldn't find a note matching “${s.query}”.`, `“${s.query}” குறிப்பு கிடைக்கவில்லை.`, `“${s.query}” note kandupidikkala.`) };
      return { status: 'done', message: say(lang, `Opening “${note.title}”.`, `“${note.title}” திறக்கிறேன்.`, `“${note.title}” open panren.`), record: { kind: 'note', id: note.id }, navigate: '#/notes' };
    }

    /* ---------------- learning ---------------- */
    case 'learning.session': {
      const minutes = Math.max(1, Number(s.minutes) || 0);
      if (!minutes) return { status: 'ask', slot: 'minutes', question: say(lang, 'How long did you study?', 'எவ்வளவு நேரம் படித்தீர்கள்?', 'Evlo neram padicheenga?') };
      let course = findCourse(s.subject || '');
      // No subject spoken: reuse the running Mira log instead of creating duplicates.
      if (!course && !s.subject) {
        course = S.db.courses.find((c) => c.title === 'Mira study log') || S.db.courses.find((c) => c.status === 'active');
      }
      if (!course) {
        const title = (s.subject || '').trim() || 'Mira study log';
        course = {
          id: S.uid('course'), title, provider: '', category: S.catNames('learning')[0] || 'Other',
          total: 10, done: 0, status: 'active', sessions: [], notes: 'Created by Mira',
          createdAt: S.todayISO(), updatedAt: S.todayISO(),
        };
        S.db.courses.unshift(course);
      }
      const session = { id: S.uid('session'), date: s.date || S.todayISO(), minutes, note: 'Mira' };
      course.sessions = Array.isArray(course.sessions) ? course.sessions : [];
      course.sessions.push(session);
      course.updatedAt = S.todayISO();
      S.save('mira-learning');
      setUndo(`study session on “${course.title}”`, () => {
        course.sessions = course.sessions.filter((x) => x.id !== session.id);
      });
      const todayTotal = S.studyMinutes(S.todayISO(), S.todayISO());
      return {
        status: 'done', undoable: true,
        message: say(lang, `Logged ${minutes} minutes on “${course.title}”. ${todayTotal} minutes today.`, `“${course.title}” இல் ${minutes} நிமிடம் பதிவு செய்யப்பட்டது.`, `“${course.title}” la ${minutes} minutes log pannitten.`),
        record: { kind: 'course', id: course.id }, navigate: '#/learning',
      };
    }

    case 'learning.goal':
    case 'learning.topic': {
      if (intent === 'learning.topic') {
        const course = findCourse(s.subject);
        if (!course) return { status: 'error', message: say(lang, `I couldn't find a course matching “${s.subject}”.`, `“${s.subject}” பாடம் கிடைக்கவில்லை.`, `“${s.subject}” course kandupidikkala.`) };
        const before = { done: course.done, status: course.status };
        course.done = Math.min(Number(course.total) || 100, (Number(course.done) || 0) + 1);
        course.status = course.done >= course.total ? 'done' : 'active';
        course.updatedAt = S.todayISO();
        S.save('mira-learning');
        setUndo(`lesson on “${course.title}”`, () => { course.done = before.done; course.status = before.status; });
        return { status: 'done', undoable: true, message: say(lang, `Marked a lesson done on “${course.title}” (${course.done}/${course.total}).`, `“${course.title}” பாடம் முடிந்தது.`, `“${course.title}” lesson done.`), navigate: '#/learning' };
      }
      const title = (s.title || '').trim();
      if (!title) return { status: 'ask', slot: 'title', question: say(lang, 'What do you want to learn?', 'எதை கற்க வேண்டும்?', 'Enna learn pannanum?') };
      if (S.db.courses.some((c) => norm(c.title) === norm(title))) {
        return { status: 'done', message: say(lang, `“${title}” is already in Learning.`, `“${title}” ஏற்கனவே உள்ளது.`, `“${title}” already irukku.`), navigate: '#/learning' };
      }
      const course = {
        id: S.uid('course'), title, provider: '', category: S.catNames('learning').includes('Personal') ? 'Personal' : S.catNames('learning')[0] || 'Other',
        total: 0, done: 0, status: 'active', lessons: [], sessions: [], notes: 'Created by Mira',
        createdAt: S.todayISO(), updatedAt: S.todayISO(),
      };
      S.db.courses.unshift(course);
      S.save('mira-learning');
      setUndo(`learning goal “${title}”`, () => { S.db.courses = S.db.courses.filter((c) => c.id !== course.id); });
      return { status: 'done', undoable: true, message: say(lang, `Added “${title}” to Learning.`, `“${title}” கற்றல் பட்டியலில் சேர்க்கப்பட்டது.`, `“${title}” Learning la add pannitten.`), record: { kind: 'course', id: course.id }, navigate: '#/learning' };
    }

    /* ---------------- calendar ---------------- */
    case 'calendar.create': {
      const title = (s.title || '').trim() || 'Event';
      const date = s.date || S.todayISO();
      if (!s.forceCreate) {
        const exists = S.db.events.find((e) => norm(e.title) === norm(title) && e.date === date);
        if (exists) return { status: 'done', message: say(lang, `“${title}” is already on ${S.fmtDate(date)}.`, `“${title}” ஏற்கனவே உள்ளது.`, `“${title}” already irukku.`), navigate: '#/calendar' };
      }
      const start = s.start || s.time || '10:00';
      const [h, m] = start.split(':').map(Number);
      const end = s.end || `${String(Math.min(23, (Number.isFinite(h) ? h : 10) + 1)).padStart(2, '0')}:${String(Number.isFinite(m) ? m : 0).padStart(2, '0')}`;
      const rawType = String(s.type || 'personal').trim();
      const matchedCat = S.catNames('events').find((c) => c.toLowerCase() === rawType.toLowerCase());
      const type = matchedCat || rawType || 'Personal';
      const emoji = s.emoji !== undefined ? s.emoji : suggestEventEmoji(title, type);
      const event = { id: S.uid('event'), title, date, start, end, type, emoji, notes: 'Added by Mira' };
      S.db.events.push(event);
      S.save('mira-event');
      setUndo(`event “${title}”`, () => { S.db.events = S.db.events.filter((e) => e.id !== event.id); });
      return {
        status: 'done', undoable: true,
        message: say(lang, `Done! Scheduled “${title}” on ${S.fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })} at ${start}.`, `“${title}” ${S.fmtDate(date)} அன்று ${start} மணிக்கு திட்டமிடப்பட்டது.`, `“${title}” ${S.fmtDate(date)} ${start} ku schedule pannitten.`),
        record: { kind: 'event', id: event.id, date: event.date }, navigate: '#/calendar',
      };
    }

    case 'calendar.update': {
      const event = (s.id && S.db.events.find((e) => e.id === s.id))
        || S.db.events.find((e) => norm(e.title) === norm(s.title || '') && (!s.date || e.date === s.date));
      if (!event) return { status: 'error', message: say(lang, 'I could not find that calendar event.', 'அந்த நிகழ்வு கிடைக்கவில்லை.', 'Andha event kandupidikkala.') };
      const before = { ...event };
      if (s.title) event.title = s.title.trim();
      if (s.date) event.date = s.date;
      if (s.start || s.time) {
        event.start = s.start || s.time;
        const [h, m] = event.start.split(':').map(Number);
        event.end = `${String(Math.min(23, (Number.isFinite(h) ? h : 10) + 1)).padStart(2, '0')}:${String(Number.isFinite(m) ? m : 0).padStart(2, '0')}`;
      }
      if (s.type) event.type = s.type;
      if (s.emoji !== undefined) event.emoji = s.emoji;
      S.save('mira-event-update');
      setUndo(`event “${event.title}”`, () => Object.assign(event, before));
      return {
        status: 'done', undoable: true,
        message: say(lang, `Updated “${event.title}” on ${S.fmtDate(event.date)}${event.start ? ` at ${event.start}` : ''}.`, `“${event.title}” புதுப்பிக்கப்பட்டது.`, `“${event.title}” update pannitten.`),
        record: { kind: 'event', id: event.id }, navigate: '#/calendar',
      };
    }

    case 'calendar.delete': {
      const event = (s.id && S.db.events.find((e) => e.id === s.id))
        || S.db.events.find((e) => norm(e.title).includes(norm(s.title || '')) && (!s.date || e.date === s.date));
      if (!event) return { status: 'error', message: say(lang, 'I could not find that calendar event.', 'அந்த நிகழ்வு கிடைக்கவில்லை.', 'Andha event kandupidikkala.') };
      const idx = S.db.events.indexOf(event);
      S.db.events = S.db.events.filter((e) => e.id !== event.id);
      S.save('mira-event-delete');
      setUndo(`delete event “${event.title}”`, () => { S.db.events.splice(Math.max(0, idx), 0, event); });
      return { status: 'done', undoable: true, message: say(lang, `Deleted event “${event.title}”.`, `“${event.title}” நிகழ்வு நீக்கப்பட்டது.`, `“${event.title}” event delete pannitten.`), navigate: '#/calendar' };
    }

    case 'calendar.upcoming': {
      const from = S.todayISO();
      const to = S.shift(from, 7);
      const rows = S.db.events.filter((e) => e.date >= from && e.date <= to).sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
      if (!rows.length) return { status: 'done', message: say(lang, 'Your next 7 days are clear.', 'அடுத்த 7 நாட்கள் காலி.', 'Next 7 days free ah irukku.') };
      const list = rows.slice(0, 4).map((e) => `${e.title} ${S.fmtDate(e.date, { weekday: 'short', day: 'numeric', month: 'short' })}${e.start ? ` at ${e.start}` : ''}`);
      return { status: 'done', message: say(lang, `Coming up: ${list.join('; ')}.`, `வரவிருக்கும்: ${list.join('; ')}.`, `Coming up: ${list.join('; ')}.`), navigate: '#/calendar' };
    }

    /* ---------------- goals ---------------- */
    case 'goal.create': {
      const title = (s.title || '').trim();
      if (!title) return { status: 'ask', slot: 'title', question: say(lang, 'What goal should I add?', 'எந்த இலக்கை சேர்க்க வேண்டும்?', 'Enna goal add pannanum?') };
      const target = Math.max(1, Number(s.target) || 100);
      const moneyGoal = /save|saving|fund|money|₹|rupee/i.test(`${s.text || ''} ${title}`);
      const goal = {
        id: S.uid('goal'), title,
        category: moneyGoal && S.catNames('goals').includes('Finance') ? 'Finance' : S.catNames('goals').includes('Personal') ? 'Personal' : S.catNames('goals')[0] || 'Personal',
        unit: moneyGoal ? '₹' : '%', target, current: 0, startValue: 0,
        deadline: S.shift(S.todayISO(), 90), description: 'Created by Mira', milestones: [], createdAt: S.todayISO(),
      };
      S.db.goals.unshift(goal);
      S.save('mira-goal');
      setUndo(`goal “${title}”`, () => { S.db.goals = S.db.goals.filter((g) => g.id !== goal.id); });
      return { status: 'done', undoable: true, message: say(lang, `Created the goal “${title}”${moneyGoal ? ` for ${money(target)}` : ` (target ${target})`}.`, `“${title}” இலக்கு உருவாக்கப்பட்டது.`, `“${title}” goal create pannitten.`), record: { kind: 'goal', id: goal.id }, navigate: '#/goals' };
    }

    case 'goal.update': {
      const goal = (s.id && S.db.goals.find((g) => g.id === s.id))
        || (s.title && findGoal(s.title))
        || (getMiraFocus().goalId && S.db.goals.find((g) => g.id === getMiraFocus().goalId));
      if (!goal) return { status: 'error', message: say(lang, `I couldn't find a goal matching “${s.title || ''}”.`, `“${s.title || ''}” இலக்கு கிடைக்கவில்லை.`, `“${s.title || ''}” goal kandupidikkala.`) };
      const rawVal = s.current !== undefined ? s.current : s.value;
      const value = rawVal !== undefined ? Number(rawVal) : null;
      const newTarget = s.target !== undefined ? Number(s.target) : null;
      const hasMetaUpdate = Boolean((newTarget && newTarget > 0) || s.deadline || s.newTitle || s.category || s.addMilestone || s.toggleMilestone);
      if ((value === null || !Number.isFinite(value) || value < 0) && !hasMetaUpdate) {
        return { status: 'ask', slot: 'value', question: say(lang, 'What is the new progress value?', 'புதிய முன்னேற்ற மதிப்பு என்ன?', 'New progress value enna?') };
      }
      const before = clone(goal);
      if (value !== null && Number.isFinite(value)) {
        if (/\b(add|increase|contribute|by)\b/.test(s.text || '')) goal.current = (Number(goal.current) || 0) + value;
        else goal.current = value;
      }
      if (newTarget && newTarget > 0) goal.target = newTarget;
      if (s.deadline) goal.deadline = s.deadline;
      if (s.newTitle) goal.title = s.newTitle.trim();
      if (s.category) goal.category = s.category;
      if (s.addMilestone) {
        goal.milestones = Array.isArray(goal.milestones) ? goal.milestones : [];
        goal.milestones.push({ id: S.uid('ms'), title: String(s.addMilestone).trim(), done: false });
      }
      if (s.toggleMilestone) {
        const ms = (goal.milestones || []).find((m) => norm(m.title).includes(norm(s.toggleMilestone)));
        if (ms) ms.done = s.milestoneDone !== undefined ? Boolean(s.milestoneDone) : !ms.done;
      }
      S.save('mira-goal');
      setMiraFocus({ goalId: goal.id, goalTitle: goal.title });
      setUndo(`progress on “${goal.title}”`, () => { Object.assign(goal, before); });
      return { status: 'done', undoable: true, message: say(lang, `Updated “${goal.title}” (${goal.current}/${goal.target} ${goal.unit || ''}, ${S.goalProgress(goal)}%).`.trim(), `“${goal.title}” இப்போது ${S.goalProgress(goal)}%.`, `“${goal.title}” ippo ${S.goalProgress(goal)}%.`), record: { kind: 'goal', id: goal.id }, navigate: '#/goals' };
    }

    case 'goal.delete': {
      const goal = (s.id && S.db.goals.find((g) => g.id === s.id)) || findGoal(s.title);
      if (!goal) return { status: 'error', message: say(lang, `I couldn't find a goal matching “${s.title || ''}”.`, `“${s.title || ''}” இலக்கு கிடைக்கவில்லை.`, `“${s.title || ''}” goal kandupidikkala.`) };
      const idx = S.db.goals.indexOf(goal);
      S.db.goals = S.db.goals.filter((g) => g.id !== goal.id);
      S.save('mira-goal');
      setUndo(`delete goal “${goal.title}”`, () => { S.db.goals.splice(Math.max(0, idx), 0, goal); });
      return { status: 'done', undoable: true, message: say(lang, `Deleted goal “${goal.title}”.`, `“${goal.title}” இலக்கு நீக்கப்பட்டது.`, `“${goal.title}” goal delete pannitten.`), navigate: '#/goals' };
    }

    case 'learning.create': {
      const title = (s.title || s.topic || '').trim();
      if (!title) return { status: 'ask', slot: 'title', question: say(lang, 'Which course should I add?', 'எந்த பாடத்தை சேர்க்க வேண்டும்?', 'Enna course add pannanum?') };
      if (!s.forceCreate) {
        const dup = S.db.courses.find((c) => norm(c.title) === norm(title));
        if (dup) return { status: 'done', message: say(lang, `“${dup.title}” is already in Learning.`, `“${dup.title}” ஏற்கனவே உள்ளது.`, `“${dup.title}” already irukku.`), navigate: '#/learning' };
      }
      const lessons = buildCurriculumLessons(s.lessons);
      const course = {
        id: S.uid('course'),
        title,
        provider: s.platform || '',
        platform: s.platform || 'Self-study',
        category: S.catNames('learning')[0] || 'Engineering',
        unit: s.unit || 'lessons',
        total: lessons.length ? lessons.length : Math.max(0, Number(s.total) || 0),
        done: 0,
        status: 'active',
        lessons,
        sessions: [],
        notes: 'Created by Mira',
        createdAt: S.todayISO(),
        updatedAt: S.todayISO(),
      };
      S.syncCourseDerived(course);
      S.db.courses.unshift(course);
      S.save('mira-learning-create');
      setMiraFocus({ courseId: course.id, courseTitle: course.title });
      setUndo(`course “${title}”`, () => { S.db.courses = S.db.courses.filter((c) => c.id !== course.id); });
      return { status: 'done', undoable: true, message: say(lang, `Added learning course “${title}”.`, `“${title}” பாடம் சேர்க்கப்பட்டது.`, `“${title}” course add pannitten.`), record: { kind: 'course', id: course.id }, navigate: '#/learning' };
    }

    case 'learning.curriculum.bulkCreateAndImport': {
      const title = String(s.courseTitle || s.title || '').trim();
      if (!title) {
        return { status: 'error', message: say(lang, 'Course name is required.', 'பாடத்தின் பெயர் தேவை.', 'Course name venum.') };
      }
      const existing = S.db.courses.find((c) => norm(c.title) === norm(title));
      if (existing) {
        return handle({ intent: 'learning.curriculum.bulkImport', slots: { courseId: existing.id, courseTitle: existing.title, lessons: s.lessons } });
      }
      const cats = S.catNames('learning');
      const category = (s.category && cats.includes(s.category)) ? s.category : (cats[0] || 'Engineering');
      const status = ['active', 'paused', 'complete'].includes(s.status) ? s.status : 'active';
      const notes = [s.description, s.notes].filter(Boolean).join('\n').trim();
      const course = {
        id: S.uid('course'),
        title,
        provider: s.provider || '',
        platform: s.learningType || 'Self-study',
        category,
        unit: 'lessons',
        total: 0,
        done: 0,
        status,
        lessons: [],
        sessions: [],
        notes,
        createdAt: S.todayISO(),
        updatedAt: S.todayISO(),
      };
      const expectedCounts = countCurriculumItems(s.lessons);
      const result = applyBulkImport(course, s.lessons);
      const savedCounts = countCurriculumItems(course.lessons);
      if (savedCounts.lessons < expectedCounts.lessons || savedCounts.topics < expectedCounts.topics || savedCounts.subtopics < expectedCounts.subtopics) {
        return { status: 'error', message: `Curriculum import verification failed (expected ${expectedCounts.total} items, got ${savedCounts.total}). Nothing was saved.` };
      }
      S.db.courses.unshift(course);
      S.save('mira-learning-bulk-create');
      if (S.getSaveStatus().state === 'error') {
        S.db.courses = S.db.courses.filter((c) => c.id !== course.id);
        return { status: 'error', message: `Could not create course and import curriculum (${S.getSaveStatus().error || 'storage error'}).` };
      }
      setMiraFocus({ courseId: course.id, courseTitle: course.title });
      openCourseDetail(course.id);
      setUndo(`create course “${course.title}”`, () => {
        S.db.courses = S.db.courses.filter((c) => c.id !== course.id);
      });
      const parts = [
        `${result.addedLessons} lesson${result.addedLessons === 1 ? '' : 's'}`,
        `${result.addedTopics} topic${result.addedTopics === 1 ? '' : 's'}`,
        `${result.addedSubtopics} subtopic${result.addedSubtopics === 1 ? '' : 's'}`,
      ].join(', ');
      return {
        status: 'done',
        undoable: true,
        message: say(
          lang,
          `Created “${course.title}” and imported ${parts}.`,
          `“${course.title}” உருவாக்கி ${parts} சேர்க்கப்பட்டது.`,
          `“${course.title}” create panni ${parts} import pannitten.`,
        ),
        record: { kind: 'course', id: course.id },
        navigate: '#/learning',
      };
    }

    case 'learning.curriculum.bulkImport': {
      const course = (s.courseId && S.db.courses.find((c) => c.id === s.courseId))
        || (s.courseTitle && findCourse(s.courseTitle))
        || (getMiraFocus().courseId && S.db.courses.find((c) => c.id === getMiraFocus().courseId));
      if (!course) {
        return { status: 'error', message: say(lang, `I couldn't find that course to import into.`, `அந்த பாடம் கிடைக்கவில்லை.`, `Andha course kandupidikkala.`) };
      }
      const snapshot = JSON.stringify(course.lessons || []);
      const prevStatus = course.status;
      const prevTotal = course.total;
      const prevDone = course.done;
      const expectedCounts = countCurriculumItems(s.lessons);
      const result = applyBulkImport(course, s.lessons);
      if (result.totalAdded + result.skippedDuplicates !== expectedCounts.total) {
        course.lessons = JSON.parse(snapshot);
        course.status = prevStatus;
        course.total = prevTotal;
        course.done = prevDone;
        S.syncCourseDerived(course);
        return { status: 'error', message: `Curriculum import count mismatch (processed ${result.totalAdded + result.skippedDuplicates} of ${expectedCounts.total}). Rolled back.` };
      }
      S.save('mira-learning-bulk-import');
      if (S.getSaveStatus().state === 'error') {
        course.lessons = JSON.parse(snapshot);
        course.status = prevStatus;
        course.total = prevTotal;
        course.done = prevDone;
        return { status: 'error', message: `Could not save curriculum (${S.getSaveStatus().error || 'storage error'}).` };
      }
      setMiraFocus({ courseId: course.id, courseTitle: course.title });
      openCourseDetail(course.id);
      setUndo(`bulk import on “${course.title}”`, () => {
        course.lessons = JSON.parse(snapshot);
        course.status = prevStatus;
        course.total = prevTotal;
        course.done = prevDone;
        S.syncCourseDerived(course);
      });
      const parts = [
        `${result.addedLessons} lesson${result.addedLessons === 1 ? '' : 's'}`,
        `${result.addedTopics} topic${result.addedTopics === 1 ? '' : 's'}`,
        `${result.addedSubtopics} subtopic${result.addedSubtopics === 1 ? '' : 's'}`,
      ].join(', ');
      const skipMsg = result.skippedDuplicates ? ` (${result.skippedDuplicates} duplicate${result.skippedDuplicates === 1 ? '' : 's'} skipped)` : '';
      return {
        status: 'done',
        undoable: true,
        message: say(
          lang,
          `Imported ${parts} into “${course.title}”${skipMsg}.`,
          `“${course.title}” பாடத்தில் ${parts} சேர்க்கப்பட்டது.`,
          `“${course.title}” la ${parts} import pannitten${skipMsg}.`,
        ),
        record: { kind: 'course', id: course.id },
        navigate: '#/learning',
      };
    }

    case 'learning.curriculum.add': {
      const courseTitle = (s.courseTitle || s.title || '').trim();
      const course = (courseTitle && findCourse(courseTitle))
        || (getMiraFocus().courseId && S.db.courses.find((c) => c.id === getMiraFocus().courseId));
      if (!course) return { status: 'error', message: say(lang, `I couldn't find a course matching “${courseTitle}”.`, `“${courseTitle}” பாடம் கிடைக்கவில்லை.`, `“${courseTitle}” course kandupidikkala.`) };
      const snapshot = JSON.stringify(course.lessons || []);
      course.lessons = Array.isArray(course.lessons) ? course.lessons : [];
      let added = 0;

      if (Array.isArray(s.lessons) && s.lessons.length) {
        for (const item of buildCurriculumLessons(s.lessons)) {
          if (!course.lessons.some((l) => norm(l.title) === norm(item.title))) {
            course.lessons.push(item);
            added += 1;
            setMiraFocus({ courseId: course.id, courseTitle: course.title, lessonId: item.id, lessonTitle: item.title });
          }
        }
      } else if ((s.topicTitle || (!s.lessonTitle && getMiraFocus().topicId)) && Array.isArray(s.items) && s.items.length) {
        let targetTopic = null;
        let parentLesson = null;
        const tQuery = s.topicTitle || '';
        for (const l of course.lessons) {
          if (s.lessonTitle && !norm(l.title).includes(norm(s.lessonTitle))) continue;
          const t = tQuery
            ? (l.topics || []).find((x) => norm(x.title).includes(norm(tQuery)))
            : (l.topics || []).find((x) => x.id === getMiraFocus().topicId);
          if (t) { targetTopic = t; parentLesson = l; break; }
        }
        if (!targetTopic) return { status: 'error', message: say(lang, `Topic “${s.topicTitle}” not found in “${course.title}”.`, `“${s.topicTitle}” தலைப்பு கிடைக்கவில்லை.`, `“${s.topicTitle}” topic kandupidikkala.`) };
        targetTopic.subtopics = Array.isArray(targetTopic.subtopics) ? targetTopic.subtopics : [];
        for (const rawTitle of s.items) {
          const tTitle = String(rawTitle || '').trim();
          if (tTitle && !targetTopic.subtopics.some((sub) => norm(sub.title) === norm(tTitle))) {
            targetTopic.subtopics.push({ id: S.uid('sub'), title: tTitle, done: false });
            added += 1;
          }
        }
        setMiraFocus({ courseId: course.id, courseTitle: course.title, lessonId: parentLesson.id, lessonTitle: parentLesson.title, topicId: targetTopic.id, topicTitle: targetTopic.title });
      } else if ((s.lessonTitle || getMiraFocus().lessonId) && Array.isArray(s.items) && s.items.length) {
        let lesson = s.lessonTitle
          ? course.lessons.find((l) => norm(l.title).includes(norm(s.lessonTitle)))
          : course.lessons.find((l) => l.id === getMiraFocus().lessonId);
        if (!lesson && s.lessonTitle) {
          lesson = { id: S.uid('lesson'), title: String(s.lessonTitle).trim(), done: false, collapsed: false, topics: [] };
          course.lessons.push(lesson);
        }
        if (lesson) {
          lesson.topics = Array.isArray(lesson.topics) ? lesson.topics : [];
          for (const rawTitle of s.items) {
            const tTitle = String(rawTitle || '').trim();
            if (tTitle && !lesson.topics.some((t) => norm(t.title) === norm(tTitle))) {
              const tp = { id: S.uid('topic'), title: tTitle, done: false, collapsed: false, subtopics: [] };
              lesson.topics.push(tp);
              added += 1;
              setMiraFocus({ courseId: course.id, courseTitle: course.title, lessonId: lesson.id, lessonTitle: lesson.title, topicId: tp.id, topicTitle: tp.title });
            }
          }
        }
      } else if (Array.isArray(s.items) && s.items.length) {
        for (const item of buildCurriculumLessons(s.items)) {
          if (!course.lessons.some((l) => norm(l.title) === norm(item.title))) {
            course.lessons.push(item);
            added += 1;
            setMiraFocus({ courseId: course.id, courseTitle: course.title, lessonId: item.id, lessonTitle: item.title });
          }
        }
      }

      if (!added) {
        return { status: 'done', message: say(lang, `Those curriculum items are already in “${course.title}”.`, `அவை ஏற்கனவே “${course.title}” பாடத்தில் உள்ளன.`, `Ellame already “${course.title}” la irukku.`), navigate: '#/learning' };
      }
      S.syncCourseDerived(course);
      course.updatedAt = S.todayISO();
      S.save('mira-learning-curriculum');
      setUndo(`curriculum items on “${course.title}”`, () => {
        course.lessons = JSON.parse(snapshot);
        S.syncCourseDerived(course);
      });
      return { status: 'done', undoable: true, message: say(lang, `Added ${added} item${added === 1 ? '' : 's'} to “${course.title}”.`, `“${course.title}” இல் ${added} உருப்படி சேர்க்கப்பட்டது.`, `“${course.title}” la ${added} items add pannitten.`), record: { kind: 'course', id: course.id }, navigate: '#/learning' };
    }

    case 'learning.curriculum.toggle': {
      const itemTitle = (s.itemTitle || s.topic || s.subject || '').trim();
      if (!itemTitle) return { status: 'ask', slot: 'itemTitle', question: say(lang, 'Which lesson, topic, or subtopic should I update?', 'எந்த தலைப்பை மாற்ற வேண்டும்?', 'Endha topic update pannanum?') };
      const focusCourse = getMiraFocus().courseId ? S.db.courses.find((c) => c.id === getMiraFocus().courseId) : null;
      const courses = s.courseTitle ? [findCourse(s.courseTitle)].filter(Boolean) : (focusCourse ? [focusCourse, ...(S.db.courses || []).filter((c) => c.id !== focusCourse.id)] : (S.db.courses || []));
      const nextDone = s.done !== false;
      for (const course of courses) {
        const hit = resolveCurriculumNode(course, itemTitle);
        if (!hit) continue;
        if (hit.kind === 'subtopic') {
          const prev = hit.subtopic.done;
          hit.subtopic.done = nextDone;
          S.syncCourseDerived(course);
          S.save('mira-learning-toggle');
          setMiraFocus({ courseId: course.id, courseTitle: course.title, lessonId: hit.lesson.id, lessonTitle: hit.lesson.title, topicId: hit.topic.id, topicTitle: hit.topic.title });
          setUndo(`subtopic “${hit.subtopic.title}”`, () => { hit.subtopic.done = prev; S.syncCourseDerived(course); });
          return { status: 'done', undoable: true, message: say(lang, `${nextDone ? 'Completed' : 'Unchecked'} “${hit.subtopic.title}” in “${course.title}” (${S.courseProgress(course)}%).`, `“${hit.subtopic.title}” புதுப்பிக்கப்பட்டது.`, `“${hit.subtopic.title}” ${nextDone ? 'done' : 'unchecked'}.`), navigate: '#/learning' };
        }
        if (hit.kind === 'topic') {
          const snap = JSON.stringify(hit.topic);
          S.setTopicDone(hit.topic, nextDone);
          S.syncCourseDerived(course);
          S.save('mira-learning-toggle');
          setMiraFocus({ courseId: course.id, courseTitle: course.title, lessonId: hit.lesson.id, lessonTitle: hit.lesson.title, topicId: hit.topic.id, topicTitle: hit.topic.title });
          setUndo(`topic “${hit.topic.title}”`, () => { Object.assign(hit.topic, JSON.parse(snap)); S.syncCourseDerived(course); });
          return { status: 'done', undoable: true, message: say(lang, `${nextDone ? 'Completed' : 'Unchecked'} topic “${hit.topic.title}” in “${course.title}” (${S.courseProgress(course)}%).`, `“${hit.topic.title}” புதுப்பிக்கப்பட்டது.`, `“${hit.topic.title}” ${nextDone ? 'done' : 'unchecked'}.`), navigate: '#/learning' };
        }
        const snap = JSON.stringify(hit.lesson);
        S.setLessonDone(hit.lesson, nextDone);
        S.syncCourseDerived(course);
        S.save('mira-learning-toggle');
        setMiraFocus({ courseId: course.id, courseTitle: course.title, lessonId: hit.lesson.id, lessonTitle: hit.lesson.title });
        setUndo(`lesson “${hit.lesson.title}”`, () => { Object.assign(hit.lesson, JSON.parse(snap)); S.syncCourseDerived(course); });
        return { status: 'done', undoable: true, message: say(lang, `${nextDone ? 'Completed' : 'Unchecked'} lesson “${hit.lesson.title}” in “${course.title}” (${S.courseProgress(course)}%).`, `“${hit.lesson.title}” புதுப்பிக்கப்பட்டது.`, `“${hit.lesson.title}” ${nextDone ? 'done' : 'unchecked'}.`), navigate: '#/learning' };
      }
      return { status: 'error', message: say(lang, `I couldn't find “${itemTitle}” in your courses.`, `“${itemTitle}” கிடைக்கவில்லை.`, `“${itemTitle}” kandupidikkala.`) };
    }

    case 'learning.curriculum.edit': {
      const course = (s.courseTitle && findCourse(s.courseTitle)) || (getMiraFocus().courseId && S.db.courses.find((c) => c.id === getMiraFocus().courseId));
      if (!course) return { status: 'error', message: say(lang, 'I could not find that course.', 'அந்த பாடம் கிடைக்கவில்லை.', 'Andha course kandupidikkala.') };
      const hit = resolveCurriculumNode(course, s.itemTitle);
      if (!hit || !s.newTitle) return { status: 'error', message: say(lang, `I couldn't find “${s.itemTitle || ''}” in “${course.title}”.`, `“${s.itemTitle || ''}” கிடைக்கவில்லை.`, `“${s.itemTitle || ''}” kandupidikkala.`) };
      const target = hit.subtopic || hit.topic || hit.lesson;
      const oldTitle = target.title;
      target.title = String(s.newTitle).trim();
      course.updatedAt = S.todayISO();
      S.save('mira-learning-curriculum');
      setUndo(`rename “${oldTitle}”`, () => { target.title = oldTitle; });
      return { status: 'done', undoable: true, message: say(lang, `Renamed “${oldTitle}” to “${target.title}”.`, `“${target.title}” என மாற்றப்பட்டது.`, `“${target.title}” nu rename pannitten.`), navigate: '#/learning' };
    }

    case 'learning.curriculum.delete': {
      const course = (s.courseTitle && findCourse(s.courseTitle)) || (getMiraFocus().courseId && S.db.courses.find((c) => c.id === getMiraFocus().courseId));
      if (!course) return { status: 'error', message: say(lang, 'I could not find that course.', 'அந்த பாடம் கிடைக்கவில்லை.', 'Andha course kandupidikkala.') };
      const hit = resolveCurriculumNode(course, s.itemTitle);
      if (!hit) return { status: 'error', message: say(lang, `I couldn't find “${s.itemTitle || ''}” in “${course.title}”.`, `“${s.itemTitle || ''}” கிடைக்கவில்லை.`, `“${s.itemTitle || ''}” kandupidikkala.`) };
      const snap = JSON.stringify(course.lessons || []);
      const removedTitle = (hit.subtopic || hit.topic || hit.lesson).title;
      if (hit.kind === 'subtopic') hit.topic.subtopics = hit.topic.subtopics.filter((x) => x.id !== hit.subtopic.id);
      else if (hit.kind === 'topic') hit.lesson.topics = hit.lesson.topics.filter((x) => x.id !== hit.topic.id);
      else course.lessons = course.lessons.filter((x) => x.id !== hit.lesson.id);
      S.syncCourseDerived(course);
      course.updatedAt = S.todayISO();
      S.save('mira-learning-curriculum');
      setUndo(`delete “${removedTitle}”`, () => { course.lessons = JSON.parse(snap); S.syncCourseDerived(course); });
      return { status: 'done', undoable: true, message: say(lang, `Removed “${removedTitle}” from “${course.title}”.`, `“${removedTitle}” நீக்கப்பட்டது.`, `“${removedTitle}” delete pannitten.`), navigate: '#/learning' };
    }

    case 'learning.curriculum.reorder': {
      const course = (s.courseTitle && findCourse(s.courseTitle)) || (getMiraFocus().courseId && S.db.courses.find((c) => c.id === getMiraFocus().courseId));
      if (!course) return { status: 'error', message: say(lang, 'I could not find that course.', 'அந்த பாடம் கிடைக்கவில்லை.', 'Andha course kandupidikkala.') };
      const hit = resolveCurriculumNode(course, s.itemTitle);
      if (!hit) return { status: 'error', message: say(lang, `I couldn't find “${s.itemTitle || ''}” in “${course.title}”.`, `“${s.itemTitle || ''}” கிடைக்கவில்லை.`, `“${s.itemTitle || ''}” kandupidikkala.`) };
      const arr = hit.kind === 'subtopic' ? hit.topic.subtopics : hit.kind === 'topic' ? hit.lesson.topics : course.lessons;
      const obj = hit.subtopic || hit.topic || hit.lesson;
      const idx = arr.indexOf(obj);
      const snap = JSON.stringify(course.lessons || []);
      let nextIdx = idx;
      if (s.position && Number(s.position) >= 1) nextIdx = Math.min(arr.length - 1, Math.max(0, Number(s.position) - 1));
      else if (s.direction === 'top') nextIdx = 0;
      else if (s.direction === 'bottom') nextIdx = arr.length - 1;
      else if (s.direction === 'up') nextIdx = Math.max(0, idx - 1);
      else if (s.direction === 'down') nextIdx = Math.min(arr.length - 1, idx + 1);
      if (nextIdx !== idx) {
        const [moved] = arr.splice(idx, 1);
        arr.splice(nextIdx, 0, moved);
      }
      course.updatedAt = S.todayISO();
      S.save('mira-learning-curriculum');
      setUndo(`reorder “${obj.title}”`, () => { course.lessons = JSON.parse(snap); });
      return { status: 'done', undoable: true, message: say(lang, `Moved “${obj.title}” to position ${nextIdx + 1}.`, `“${obj.title}” நகர்த்தப்பட்டது.`, `“${obj.title}” move pannitten.`), navigate: '#/learning' };
    }

    case 'learning.update': {
      const course = (s.id && S.db.courses.find((c) => c.id === s.id))
        || (s.title && S.db.courses.find((c) => norm(c.title).includes(norm(s.title))))
        || (getMiraFocus().courseId && S.db.courses.find((c) => c.id === getMiraFocus().courseId));
      if (!course) return { status: 'error', message: say(lang, 'I could not find that learning course.', 'அந்த பாடம் கிடைக்கவில்லை.', 'Andha course kandupidikkala.') };
      const before = clone(course);
      if (s.total && Number(s.total) > 0 && !S.hasCurriculum(course)) course.total = Number(s.total);
      if (s.done !== undefined && Number(s.done) >= 0 && !S.hasCurriculum(course)) course.done = Number(s.done);
      if (s.platform || s.provider) course.provider = course.platform = String(s.provider || s.platform).trim();
      if (s.category) course.category = s.category;
      if (['active', 'paused', 'complete'].includes(s.status)) course.status = s.status;
      if (s.notes !== undefined) course.notes = String(s.notes);
      if (s.appendNotes) course.notes = [course.notes, String(s.appendNotes).trim()].filter(Boolean).join('\n');
      course.updatedAt = S.todayISO();
      S.save('mira-learning-update');
      setMiraFocus({ courseId: course.id, courseTitle: course.title });
      setUndo(`course “${course.title}”`, () => Object.assign(course, before));
      return { status: 'done', undoable: true, message: say(lang, `Updated “${course.title}” (${S.courseProgress(course)}%).`, `“${course.title}” புதுப்பிக்கப்பட்டது.`, `“${course.title}” update pannitten.`), record: { kind: 'course', id: course.id }, navigate: '#/learning' };
    }

    case 'category.create': {
      const mod = s.module || 'tasks';
      const name = (s.name || '').trim();
      if (!name) return { status: 'error', message: 'Category name is required.' };
      const list = (S.db.categories && S.db.categories[mod]) || [];
      const existing = list.find((c) => c.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        if (existing.archived) {
          existing.archived = false;
          S.save('mira-cat-restore');
          return { status: 'done', message: `Restored category “${existing.name}” in ${mod}.`, navigate: '#/settings' };
        }
        return { status: 'done', message: `Category “${existing.name}” already exists in ${mod}.`, navigate: '#/settings' };
      }
      const cat = { id: S.uid('cat'), name, color: S.CAT_PALETTE[list.length % S.CAT_PALETTE.length], icon: 'tag', archived: false };
      if (!S.db.categories[mod]) S.db.categories[mod] = [];
      S.db.categories[mod].push(cat);
      S.save('mira-cat-create');
      return { status: 'done', message: `Created category “${name}” in ${mod}.`, navigate: '#/settings' };
    }

    /* ---------------- period tracker ---------------- */
    case 'period.log': {
      const date = s.date || S.todayISO();
      const flow = s.flow || 'medium';
      const apply = () => {
        const existing = (s.id && S.db.periods.find((p) => p.id === s.id))
          || S.db.periods.find((p) => p.start === date);
        if (existing) {
          const before = { start: existing.start, flow: existing.flow, end: existing.end };
          existing.start = date;
          existing.flow = flow;
          existing.updatedAt = S.todayISO();
          S.save('mira-period');
          setUndo('period record', () => { existing.start = before.start; existing.flow = before.flow; existing.end = before.end; });
          return { ok: true, message: say(lang, `Updated your period record for ${S.fmtDate(date)}.`, `${S.fmtDate(date)} பதிவு புதுப்பிக்கப்பட்டது.`, `${S.fmtDate(date)} record update pannitten.`) };
        }
        const period = { id: S.uid('period'), start: date, end: '', flow, notes: 'Logged with Mira', createdAt: date, updatedAt: date };
        S.db.periods.unshift(period);
        S.db.periods.sort((a, b) => (a.start < b.start ? 1 : -1));
        S.save('mira-period');
        setUndo('period record', () => { S.db.periods = S.db.periods.filter((p) => p.id !== period.id); });
        return { ok: true, message: say(lang, `Logged your period starting ${S.fmtDate(date)}.`, `${S.fmtDate(date)} முதல் மாதவிடாய் பதிவு செய்யப்பட்டது.`, `${S.fmtDate(date)} period start ah log pannitten.`) };
      };
      if (S.db.profile?.mira?.confirmSensitive === false) return { status: 'done', undoable: true, ...apply() };
      return {
        status: 'confirm',
        preview: preview('Private · period record', [['Start', S.fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })], ['Flow', flow], ['Visibility', 'Stored only on this device']]),
        apply: () => ({ ...apply(), undoable: true }),
      };
    }

    case 'period.symptom': {
      const text = s.text || '';
      const date = s.date || S.todayISO();
      const known = S.PERIOD_SYMPTOMS.filter((sym) => new RegExp(`\\b${sym.split(' ')[0].toLowerCase()}`, 'i').test(`${text} ${s.symptom || ''}`));
      const symptoms = known.length ? known : (s.symptom ? [String(s.symptom).trim()] : []);
      const flow = /\bheavy\b/i.test(`${text} ${s.flow || ''}`) ? 'heavy' : /\blight\b/i.test(`${text} ${s.flow || ''}`) ? 'light' : /\bmedium\b/i.test(s.flow || '') ? 'medium' : '';
      const mood = s.mood ? String(s.mood).trim() : '';
      const energy = s.energy !== undefined ? Math.min(5, Math.max(1, Number(s.energy) || 0)) : 0;
      const notes = s.notes !== undefined ? String(s.notes).trim() : '';
      if (!symptoms.length && !flow && !mood && !energy && !notes) {
        return { status: 'ask', slot: 'symptom', question: say(lang, 'Which symptom, mood, or energy level should I log?', 'எந்த அறிகுறியை பதிவு செய்ய வேண்டும்?', 'Endha symptom log pannanum?') };
      }
      const apply = () => {
        const before = clone(S.db.periodDays[date] || {});
        const day = S.db.periodDays[date] || { flow: '', symptoms: [], mood: '', energy: 0, notes: '' };
        if (symptoms.length) day.symptoms = [...new Set([...(day.symptoms || []), ...symptoms])];
        if (flow) day.flow = flow;
        if (mood) day.mood = mood;
        if (energy) day.energy = energy;
        if (notes) day.notes = notes;
        S.db.periodDays[date] = day;
        S.save('mira-period');
        setUndo(`symptoms for ${S.fmtDate(date)}`, () => {
          if (Object.keys(before).length) S.db.periodDays[date] = before;
          else delete S.db.periodDays[date];
        });
        const summary = [...symptoms, flow && `${flow} flow`, mood && `mood: ${mood}`, energy && `energy ${energy}/5`].filter(Boolean).join(', ');
        return { ok: true, message: say(lang, `Logged ${summary} for ${S.fmtDate(date)}.`, `${S.fmtDate(date)} அறிகுறிகள் பதிவு செய்யப்பட்டன.`, `${S.fmtDate(date)} symptoms log pannitten.`) };
      };
      if (S.db.profile?.mira?.confirmSensitive === false) return { status: 'done', undoable: true, ...apply() };
      return { status: 'confirm', preview: preview('Private · symptoms', [['Date', S.fmtDate(date)], ['Symptoms', symptoms.join(', ') || '—'], ['Mood / Energy', [mood, energy ? `${energy}/5` : ''].filter(Boolean).join(' · ') || '—'], ['Flow', flow || '—'], ['Visibility', 'Stored only on this device']]), apply: () => ({ ...apply(), undoable: true }) };
    }

    case 'period.delete': {
      const date = s.date || '';
      const entry = (s.id && S.db.periods.find((p) => p.id === s.id))
        || (date ? S.db.periods.find((p) => p.start === date) : S.db.periods[0]);
      if (!entry) return { status: 'error', message: say(lang, 'I could not find that period log.', 'அந்த பதிவு கிடைக்கவில்லை.', 'Andha period log kandupidikkala.') };
      const idx = S.db.periods.indexOf(entry);
      S.db.periods = S.db.periods.filter((p) => p.id !== entry.id);
      S.save('mira-period');
      setUndo('delete period record', () => { S.db.periods.splice(Math.max(0, idx), 0, entry); });
      return { status: 'done', undoable: true, message: say(lang, `Deleted period log starting ${S.fmtDate(entry.start)}.`, `பதிவு நீக்கப்பட்டது.`, `Period log delete pannitten.`), navigate: '#/period' };
    }

    case 'settings.update': {
      const before = { theme: S.db.profile.theme, weekStart: S.db.profile.weekStart, monthlyBudget: S.db.profile.monthlyBudget };
      if (s.theme === 'light' || s.theme === 'dark') S.setTheme(s.theme);
      if (s.weekStart === 0 || s.weekStart === 1) S.db.profile.weekStart = s.weekStart;
      if (s.monthlyBudget !== undefined && Number(s.monthlyBudget) >= 0) S.db.profile.monthlyBudget = Number(s.monthlyBudget);
      S.save('mira-settings');
      setUndo('preferences', () => {
        S.setTheme(before.theme);
        S.db.profile.weekStart = before.weekStart;
        S.db.profile.monthlyBudget = before.monthlyBudget;
      });
      return { status: 'done', undoable: true, message: say(lang, 'Updated your preferences.', 'அமைப்புகள் புதுப்பிக்கப்பட்டன.', 'Settings update pannitten.'), navigate: '#/settings' };
    }

    case 'period.info': {
      const settings = S.db.periodSettings || {};
      const periods = S.db.periods || [];
      if (!periods.length) return { status: 'done', message: say(lang, 'No period logged yet, so I cannot predict your cycle.', 'இன்னும் பதிவு இல்லை, எனவே கணிக்க முடியாது.', 'Innum log illa, predict panna mudiyala.') };
      const last = periods[0];
      const cycle = Number(settings.cycleLength) || 28;
      const next = S.shift(last.start, cycle);
      const days = S.diffDays(S.todayISO(), next);
      return {
        status: 'done',
        message: say(lang,
          days >= 0 ? `Your last period started ${S.fmtDate(last.start)}. Next is predicted around ${S.fmtDate(next)}, in ${days} day${days === 1 ? '' : 's'}.` : `Your last period started ${S.fmtDate(last.start)}. The predicted date has passed by ${Math.abs(days)} days.`,
          `கடைசி மாதவிடாய் ${S.fmtDate(last.start)}. அடுத்தது ${S.fmtDate(next)} அளவில்.`,
          `Last period ${S.fmtDate(last.start)}. Next around ${S.fmtDate(next)}.`),
        navigate: '#/period',
      };
    }

    /* ---------------- conversation ---------------- */
    case 'greeting':
      return { status: 'done', message: say(lang, "Hey! I'm Mira. How can I help you today?", 'ஹாய்! நான் மீரா. இன்று எப்படி உதவலாம்?', 'Hey! Naan Mira. Inniku enna help venum?') };

    case 'help':
      return {
        status: 'done',
        message: say(lang, 'I can add expenses, tasks, habits, notes, study sessions, events, goals and period logs. Try “add 250 rupees for food today” or “remind me to call mom tomorrow”.', 'நான் செலவு, பணி, பழக்கம், குறிப்பு, படிப்பு, நிகழ்வு, இலக்கு மற்றும் மாதவிடாய் பதிவுகளை செய்ய முடியும்.', 'Expense, task, habit, note, study, event, goal, period — ellame mudiyum.'),
      };

    default:
      return {
        status: 'error',
        message: say(lang, 'I did not catch an action there. Try “add 250 rupees for food today”, or tap the keyboard to type it.', 'புரியவில்லை. மீண்டும் சொல்லுங்கள்.', 'Puriyala. Konjam clear ah sollunga.'),
      };
  }
}

export const __test = { norm, score, resolveCategory, findTask, findHabit, findNote };

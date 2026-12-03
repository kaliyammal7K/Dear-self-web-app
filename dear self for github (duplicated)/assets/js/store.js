/* ============================================================
   Dear Self — state, persistence and derived data (GitHub Pages edition)
   ============================================================ */

import * as NIMG from './noteimg.js';

export const KEY = 'dearself.gh.v2';
export const KEY_LEGACY = [];
export const BACKUP_KEY = 'dearself.gh.backup.latest';
export const BACKUPS_KEY = 'dearself.gh.backups.v1';
export const CORRUPT_BACKUP_KEY = 'dearself.gh.corrupt.raw';
export const DIARY_ARCHIVE_KEY = 'dearself.gh.diary.archive';
export const diaryArchive = () => {
  try {
    return JSON.parse(localStorage.getItem(DIARY_ARCHIVE_KEY) || 'null');
  } catch (e) {
    return null;
  }
};

/* ---------------- date helpers ---------------- */
export const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayISO = () => iso(new Date());
export const parseISO = (s) => {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
export const shift = (s, n) => {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
export const monthKey = (s) => String(s).slice(0, 7);
export const monthLabel = (key, long = false) =>
  new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1)
    .toLocaleDateString('en-IN', { month: long ? 'long' : 'short', year: 'numeric' });
export const startOfWeek = (s, weekStart = 1) => {
  const day = parseISO(s).getDay();
  return shift(s, -(((day - weekStart) % 7 + 7) % 7));
};
export const daysInMonth = (year, monthIdx) => new Date(year, monthIdx + 1, 0).getDate();
export const fmtDate = (s, opts = { day: 'numeric', month: 'short' }) =>
  s ? parseISO(s).toLocaleDateString('en-IN', opts) : '—';

export const inr = (n) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: Math.abs(Number(n) || 0) % 1 === 0 ? 0 : 2,
  }).format(Number(n) || 0);

export const compactINR = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 10000000) return `₹${(v / 10000000).toFixed(2)} Cr`;
  if (Math.abs(v) >= 100000) return `₹${(v / 100000).toFixed(2)} L`;
  if (Math.abs(v) >= 1000) return `₹${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
  return inr(v);
};

export const pct = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const escapeHtml = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const isISODate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parseISO(s)) === s;

/* ---------------- period tracker defaults ---------------- */
export const PERIOD_DEFAULTS = { cycleLength: 28, periodLength: 5, reminders: true };
export const PERIOD_SYMPTOMS = [
  'Cramps', 'Headache', 'Fatigue', 'Bloating', 'Backache', 'Tender breasts',
  'Nausea', 'Acne', 'Cravings', 'Insomnia', 'Dizziness', 'Mood swings',
];
export const PERIOD_FLOWS = [
  { id: 'light', label: 'Light' },
  { id: 'medium', label: 'Medium' },
  { id: 'heavy', label: 'Heavy' },
];
export const PERIOD_MOODS = [
  { id: 'good', label: 'Good', face: '🙂' },
  { id: 'calm', label: 'Calm', face: '😌' },
  { id: 'tired', label: 'Tired', face: '😴' },
  { id: 'low', label: 'Low', face: '😔' },
  { id: 'irritable', label: 'Irritable', face: '😤' },
];

export const stripHtml = (html) =>
  String(html ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/* ---------------- constants ---------------- */
export const TASK_STATUSES = [
  { id: 'todo', label: 'To do', color: 'var(--mute)' },
  { id: 'progress', label: 'In progress', color: 'var(--blue)' },
  { id: 'review', label: 'In review', color: 'var(--amber)' },
  { id: 'done', label: 'Completed', color: 'var(--green)' },
];
export const PRIORITIES = [
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
];
export const HABIT_COLORS = ['#7864b0', '#6f9e7c', '#c08a48', '#6f92bd', '#a086bd', '#699c9c', '#c1849e'];
export const PROJECTS = ['Product', 'Engineering', 'Design', 'Marketing', 'Growth', 'Finance', 'Personal'];
export const EXPENSE_CATEGORIES = ['Housing', 'Groceries', 'Dining', 'Transport', 'Utilities', 'Subscriptions', 'Health', 'Shopping', 'Education', 'Other'];
export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Interest', 'Other income'];
export const CATEGORY_COLORS = {
  Housing: '#8f7cc4', Groceries: '#88b394', Dining: '#e0a377', Transport: '#87a8ce',
  Utilities: '#a99ade', Subscriptions: '#cb8fa6', Health: '#6fa8a8', Shopping: '#d39a9a',
  Education: '#a6bd77', Other: '#a9b0bd', Salary: '#88b394', Freelance: '#87a8ce',
  Interest: '#a99ade', 'Other income': '#a9b0bd',
};
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const C = (id, name, color, icon) => ({ id, name, color, icon, archived: false });
export const CATEGORY_MODULES = [
  { id: 'tasks', label: 'Tasks', hint: 'Project of a task', icon: 'list', defaults: [C('product', 'Product', '#8f7cc4', 'layers'), C('engineering', 'Engineering', '#87a8ce', 'code'), C('design', 'Design', '#cb8fa6', 'pen'), C('marketing', 'Marketing', '#e0a377', 'trend'), C('growth', 'Growth', '#a6bd77', 'spark'), C('finance', 'Finance', '#88b394', 'wallet'), C('personal', 'Personal', '#a99ade', 'heart')] },
  { id: 'habits', label: 'Habits', hint: 'Grouping for a habit', icon: 'refresh', defaults: [C('health', 'Health', '#88b394', 'heart'), C('fitness', 'Fitness', '#e0a377', 'bolt'), C('mind', 'Mind', '#a6bd77', 'leaf'), C('work', 'Work', '#87a8ce', 'layers'), C('sleep', 'Sleep', '#a99ade', 'moon')] },
  { id: 'learning', label: 'Learning', hint: 'Course category', icon: 'book', defaults: [C('engineering', 'Engineering', '#87a8ce', 'code'), C('design', 'Design', '#cb8fa6', 'pen'), C('product', 'Product', '#8f7cc4', 'layers'), C('marketing', 'Marketing', '#e0a377', 'trend'), C('data', 'Data', '#6fa8a8', 'chart'), C('personal', 'Personal', '#a99ade', 'heart'), C('other', 'Other', '#a9b0bd', 'folder')] },
  { id: 'events', label: 'Calendar', hint: 'Event type', icon: 'calendar', key: 'id', defaults: [C('meeting', 'Meeting', '#8f7cc4', 'calendar'), C('focus', 'Focus block', '#6fa8a8', 'target'), C('personal', 'Personal', '#a99ade', 'heart')] },
  { id: 'goals', label: 'Goals', hint: 'Goal category', icon: 'target', defaults: [C('finance', 'Finance', '#88b394', 'wallet'), C('product', 'Product', '#8f7cc4', 'layers'), C('personal', 'Personal', '#a99ade', 'heart'), C('health', 'Health', '#88b394', 'leaf'), C('learning', 'Learning', '#a6bd77', 'book'), C('career', 'Career', '#e0a377', 'trend')] },
  { id: 'fin-expense', label: 'Finance · Expenses', hint: 'Expense category', icon: 'wallet', field: 'category', collection: 'transactions', filterType: 'expense', defaults: [C('housing', 'Housing', '#8f7cc4', 'grid'), C('groceries', 'Groceries', '#88b394', 'coffee'), C('dining', 'Dining', '#e0a377', 'coffee'), C('transport', 'Transport', '#87a8ce', 'trend'), C('utilities', 'Utilities', '#a99ade', 'bolt'), C('subscriptions', 'Subscriptions', '#cb8fa6', 'refresh'), C('health', 'Health', '#6fa8a8', 'heart'), C('shopping', 'Shopping', '#d39a9a', 'star'), C('education', 'Education', '#a6bd77', 'book'), C('other', 'Other', '#a9b0bd', 'dots')] },
  { id: 'fin-income', label: 'Finance · Income', hint: 'Income category', icon: 'trend', field: 'category', collection: 'transactions', filterType: 'income', defaults: [C('salary', 'Salary', '#88b394', 'wallet'), C('freelance', 'Freelance', '#87a8ce', 'pen'), C('interest', 'Interest', '#a99ade', 'trend'), C('other-income', 'Other income', '#a9b0bd', 'dots')] },
  { id: 'notes', label: 'Notes', hint: 'Note folder', icon: 'folder', field: 'folder', collection: 'notes', defaults: [C('personal', 'Personal', '#a99ade', 'heart'), C('work', 'Work', '#87a8ce', 'layers'), C('ideas', 'Ideas', '#e0a377', 'spark'), C('study', 'Study', '#a6bd77', 'book')] },
  { id: 'period', label: 'Period tracker', hint: 'Symptom label', icon: 'droplet', field: 'symptoms', collection: 'periodDays', list: true, defaults: PERIOD_SYMPTOMS.map((n, i) => C(n.toLowerCase().replace(/[^a-z]+/g, '-'), n, ['#cb8fa6', '#a99ade', '#e0a377', '#87a8ce', '#88b394', '#6fa8a8', '#d39a9a', '#8f7cc4', '#a6bd77', '#a9b0bd', '#c1849e', '#699c9c'][i % 12], 'droplet')) },
];
export const CAT_PALETTE = ['#8f7cc4', '#88b394', '#e0a377', '#87a8ce', '#a99ade', '#cb8fa6', '#6fa8a8', '#d39a9a', '#a6bd77', '#a9b0bd', '#c9a06a', '#7fa8a0'];
export const CAT_ICONS = ['grid', 'list', 'layers', 'folder', 'book', 'pen', 'code', 'wallet', 'trend', 'chart', 'target', 'heart', 'leaf', 'spark', 'star', 'bolt', 'flame', 'coffee', 'droplet', 'moon', 'sun', 'clock', 'calendar', 'tag', 'trophy', 'music', 'smile', 'flag', 'search', 'refresh', 'terminal', 'globe'];

export function seedCategories() {
  const out = {};
  CATEGORY_MODULES.forEach((m) => {
    out[m.id] = m.defaults.map((c, i) => ({ ...c, order: i, archived: false }));
  });
  return out;
}

function normalizeCategories(raw) {
  const defaults = seedCategories();
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  CATEGORY_MODULES.forEach((m) => {
    const list = Array.isArray(src[m.id]) ? src[m.id] : [];
    const seen = new Set();
    const cleaned = list.filter((c) => c && c.name).map((c, i) => {
      const id = String(c.id || c.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `c${i}`;
      const uniq = seen.has(id) ? `${id}-${i}` : id;
      seen.add(uniq);
      return { id: uniq, name: String(c.name), color: c.color || CAT_PALETTE[i % CAT_PALETTE.length], icon: c.icon || 'grid', ...(c.emoji ? { emoji: String(c.emoji) } : {}), archived: !!c.archived, order: Number.isFinite(c.order) ? c.order : i };
    });
    out[m.id] = cleaned.length ? cleaned.sort((a, b) => a.order - b.order) : defaults[m.id];
  });
  return out;
}

const LEGACY_COLORS = {
  '#4f46e5': '#7864b0', '#7c3aed': '#a086bd', '#0e9f6e': '#6f9e7c', '#0f8a8a': '#699c9c',
  '#2563eb': '#6f92bd', '#d97706': '#c08a48', '#db2777': '#c1849e', '#e11d48': '#c1849e',
  '#65a30d': '#96ab6d', '#94a3b8': '#a9b0bd',
};

const seedProfile = {
  name: 'Dear Self',
  email: '',
  role: '',
  weekStart: 1,
  theme: 'light',
  monthlyBudget: 0,
  sampleBudget: false,
};

const SAMPLE_NOTE = 'Sample entry — edit or delete it anytime.';

function seedTasks(T) {
  return [{
    id: 'task_sample', title: 'Plan this week', notes: SAMPLE_NOTE, status: 'todo', priority: 'medium',
    project: 'Personal', due: T, start: shift(T, -2), tags: ['sample'], subtasks: [], createdAt: T, completedAt: null, sample: true,
  }];
}

function seedHabits(T) {
  return [{ id: 'habit_sample', name: 'Morning workout', target: 5, color: '#7864b0', log: {}, note: SAMPLE_NOTE, createdAt: T, sample: true }];
}

function seedCourses(T) {
  return [{
    id: 'course_sample', title: 'Advanced React Patterns', provider: 'Frontend Masters', category: 'Engineering',
    total: 10, done: 0, status: 'active', sessions: [], notes: SAMPLE_NOTE, createdAt: T, updatedAt: T, sample: true,
  }];
}

function seedPeriods(T) {
  const start = shift(T, -26);
  return [{ id: 'period_sample', start, end: shift(start, 4), flow: 'medium', notes: 'Sample period record — edit or delete it any time.', createdAt: start, updatedAt: start, sample: true }];
}

function seedNotes(T) {
  return [{
    id: 'note_sample', title: 'Welcome to Notes', body: '<p>Sample note — edit or delete it anytime.</p>',
    folder: 'Personal', tags: ['reading', 'inbox'], color: 'lavender', pinned: false, archived: false, date: T, updatedAt: T, sample: true,
  }];
}

function seedEvents(T) {
  return [{ id: 'event_sample', title: 'Team standup', date: T, start: '09:30', end: '09:45', type: 'meeting', notes: SAMPLE_NOTE, sample: true }];
}

function seedGoals(T) {
  return [{
    id: 'goal_sample', title: 'Emergency fund', category: 'Finance', unit: '₹', target: 100000, current: 0,
    startValue: 0, deadline: shift(T, 180), description: 'Sample savings goal — edit or delete it anytime.', milestones: [], createdAt: T, sample: true,
  }];
}

function seedTransactions(T) {
  return [
    { id: 'tx_sample_income', type: 'income', amount: 25000, category: 'Salary', note: 'Salary (sample)', date: T, method: 'Bank transfer', sample: true },
    { id: 'tx_sample_expense', type: 'expense', amount: 1200, category: 'Groceries', note: 'Weekly groceries (sample)', date: T, method: 'UPI', sample: true },
  ];
}

function seedAll() {
  const T = todayISO();
  return {
    version: 1,
    app: 'Dear Self',
    profile: { ...seedProfile, theme: 'light', monthlyBudget: 30000, sampleBudget: true },
    tasks: seedTasks(T),
    habits: seedHabits(T),
    courses: seedCourses(T),
    events: seedEvents(T),
    goals: seedGoals(T),
    transactions: seedTransactions(T),
    periods: seedPeriods(T),
    periodDays: {},
    periodSettings: { ...PERIOD_DEFAULTS, symptoms: [...PERIOD_SYMPTOMS] },
    categories: seedCategories(),
    notes: seedNotes(T),
    notesFolders: [],
    drafts: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/* ---------------- state ---------------- */
const freshState = () => ({
  version: 2,
  app: 'Dear Self',
  profile: { ...seedProfile },
  tasks: [],
  habits: [],
  courses: [],
  events: [],
  goals: [],
  transactions: [],
  periods: [],
  periodDays: {},
  periodSettings: { ...PERIOD_DEFAULTS, symptoms: [...PERIOD_SYMPTOMS] },
  categories: seedCategories(),
  notes: [],
  notesFolders: [],
  drafts: {},
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

function normalize(raw) {
  const base = freshState();
  if (!raw || typeof raw !== 'object') return base;
  const next = {
    ...base,
    ...raw,
    profile: { ...base.profile, ...(raw.profile && typeof raw.profile === 'object' ? raw.profile : {}) },
    tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
    habits: Array.isArray(raw.habits) ? raw.habits : [],
    courses: Array.isArray(raw.courses) ? raw.courses : (Array.isArray(raw.learning) ? raw.learning : []),
    events: Array.isArray(raw.events) ? raw.events : [],
    goals: Array.isArray(raw.goals) ? raw.goals : [],
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    periods: Array.isArray(raw.periods) ? raw.periods : [],
    periodDays: raw.periodDays && typeof raw.periodDays === 'object' && !Array.isArray(raw.periodDays) ? raw.periodDays : {},
    periodSettings: { ...PERIOD_DEFAULTS, symptoms: [...PERIOD_SYMPTOMS], ...(raw.periodSettings && typeof raw.periodSettings === 'object' ? raw.periodSettings : {}) },
    categories: normalizeCategories(raw.categories),
    notes: Array.isArray(raw.notes) ? raw.notes : [],
    notesFolders: Array.isArray(raw.notesFolders) ? raw.notesFolders.filter((f) => typeof f === 'string' && f.trim()) : [],
    drafts: raw.drafts && typeof raw.drafts === 'object' && !Array.isArray(raw.drafts) ? raw.drafts : {},
  };
  next.version = 2;
  next.app = 'Dear Self';
  if (raw.profile?.mira && typeof raw.profile.mira === 'object') {
    next.profile.mira = { ...raw.profile.mira };
  }
  if (!next.profile.name || next.profile.name.toLowerCase().includes('arjun')) {
    next.profile.name = 'Dear Self';
  }
  if (next.profile.role === 'Product designer') {
    next.profile.role = '';
  }
  next.profile.weekStart = next.profile.weekStart === 0 ? 0 : 1;
  next.profile.theme = next.profile.theme === 'dark' ? 'dark' : 'light';
  next.profile.monthlyBudget = Math.max(0, Number(next.profile.monthlyBudget) || 0);
  if (raw.profile && typeof raw.profile === 'object' && raw.profile.sampleBudget) next.profile.sampleBudget = true;
  else delete next.profile.sampleBudget;
  next.tasks = next.tasks.filter((t) => t && t.id && t.title).map((t) => ({
    status: 'todo', priority: 'medium', project: 'Personal', tags: [], subtasks: [], notes: '',
    ...t,
    tags: Array.isArray(t.tags) ? t.tags : [],
    subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
  }));
  next.habits = next.habits.filter((h) => h && h.id && h.name).map((h) => ({ target: 7, color: '#7864b0', category: 'Health', log: {}, ...h, color: LEGACY_COLORS[h.color] || h.color || '#7864b0', log: h.log && typeof h.log === 'object' ? h.log : {} }));
  next.courses = next.courses.filter((c) => c && c.id && c.title).map((c) => {
    const normalized = {
      sessions: [],
      total: 0,
      done: 0,
      status: 'active',
      notes: '',
      ...c,
      sessions: Array.isArray(c.sessions) ? c.sessions : [],
      lessons: normalizeLessons(c.lessons),
    };
    syncCourseDerived(normalized);
    return normalized;
  });
  next.goals = next.goals.filter((g) => g && g.id && g.title).map((g) => ({ current: 0, target: 100, unit: '%', milestones: [], ...g, milestones: Array.isArray(g.milestones) ? g.milestones : [] }));
  next.events = next.events.filter((e) => e && e.id && e.title);
  next.transactions = next.transactions.filter((t) => t && t.id && Number(t.amount) > 0).map((t) => ({ type: 'expense', category: 'Other', note: '', ...t, amount: Number(t.amount) }));
  next.periods = next.periods
    .filter((p) => p && p.id && isISODate(p.start))
    .map((p) => ({
      flow: 'medium', end: '', notes: '',
      ...p,
      end: isISODate(p.end) && p.end >= p.start ? p.end : '',
      flow: ['light', 'medium', 'heavy'].includes(p.flow) ? p.flow : 'medium',
    }))
    .sort((a, b) => (a.start < b.start ? 1 : -1));
  next.periodDays = Object.fromEntries(
    Object.entries(next.periodDays)
      .filter(([day, v]) => isISODate(day) && v && typeof v === 'object')
      .map(([day, v]) => [day, {
        flow: ['light', 'medium', 'heavy'].includes(v.flow) ? v.flow : '',
        symptoms: Array.isArray(v.symptoms) ? v.symptoms.filter(Boolean) : [],
        mood: typeof v.mood === 'string' ? v.mood : '',
        energy: Math.max(0, Math.min(5, Number(v.energy) || 0)),
        notes: typeof v.notes === 'string' ? v.notes : '',
      }]),
  );
  next.periodSettings.cycleLength = Math.max(18, Math.min(60, Number(next.periodSettings.cycleLength) || PERIOD_DEFAULTS.cycleLength));
  next.periodSettings.periodLength = Math.max(1, Math.min(14, Number(next.periodSettings.periodLength) || PERIOD_DEFAULTS.periodLength));
  next.periodSettings.reminders = next.periodSettings.reminders !== false;
  next.periodSettings.symptoms = Array.isArray(next.periodSettings.symptoms) && next.periodSettings.symptoms.length
    ? [...new Set(next.periodSettings.symptoms.filter((s) => typeof s === 'string' && s.trim()))]
    : [...PERIOD_SYMPTOMS];
  next.notes = next.notes.filter((n) => n && n.id && /^\d{4}-\d{2}-\d{2}$/.test(n.date || '')).map((n) => ({
    title: 'Untitled note', body: '', folder: 'Personal', tags: [], color: 'none', pinned: false, archived: false,
    ...n,
    tags: Array.isArray(n.tags) ? n.tags.filter(Boolean) : [],
    pinned: !!n.pinned,
    archived: !!n.archived,
  }));
  return next;
}

export let db = freshState();

let diaryArchivePending = 0;
export const takeDiaryArchiveNotice = () => {
  const n = diaryArchivePending;
  diaryArchivePending = 0;
  return n;
};

let recoveryNotice = '';
export const takeRecoveryNotice = () => {
  const msg = recoveryNotice;
  recoveryNotice = '';
  return msg;
};

let saveStatus = {
  state: 'saved',
  lastSavedAt: null,
  lastBackupAt: null,
  error: null,
};
export const getSaveStatus = () => ({ ...saveStatus });

function emitSaveStatus() {
  document.dispatchEvent(new CustomEvent('lt:save-status', { detail: getSaveStatus() }));
}

function stripSecretsForBackup(obj) {
  const copy = JSON.parse(JSON.stringify(obj));
  if (copy?.profile?.mira) {
    delete copy.profile.mira.apiKey;
    delete copy.profile.mira.elevenApiKey;
    delete copy.profile.mira.nvidiaApiKey;
    delete copy.profile.mira.token;
  }
  return copy;
}

function readBackupsList() {
  try {
    const arr = JSON.parse(localStorage.getItem(BACKUPS_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter((x) => x && x.data) : [];
  } catch {
    return [];
  }
}

function findBestRecoverableBackup() {
  try {
    const latest = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null');
    if (latest && typeof latest === 'object' && COLLECTIONS.some((k) => Array.isArray(latest[k]))) {
      return { source: 'latest snapshot', data: latest };
    }
  } catch {}
  const list = readBackupsList();
  if (list.length) {
    return { source: `auto-backup (${list[0].savedAt || 'recent'})`, data: list[0].data };
  }
  return null;
}

let lastAutoBackupMs = 0;
function writeAutoBackup(reason) {
  const now = Date.now();
  const force = ['import', 'reset', 'mira-memory', 'mira-clear-history', 'recovery'].includes(reason);
  if (!force && now - lastAutoBackupMs < 20000) return;
  lastAutoBackupMs = now;
  const savedAt = new Date().toISOString();
  const slim = stripSecretsForBackup({
    app: 'Dear Self',
    version: db.version || 2,
    exportedAt: savedAt,
    profile: db.profile,
    tasks: db.tasks,
    habits: db.habits,
    courses: db.courses,
    events: db.events,
    goals: db.goals,
    transactions: db.transactions,
    periods: db.periods,
    periodDays: db.periodDays,
    periodSettings: db.periodSettings,
    categories: db.categories,
    notes: db.notes,
    notesFolders: db.notesFolders,
  });
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(slim));
    saveStatus.lastBackupAt = savedAt;
  } catch {}
  try {
    const summary = `${db.tasks.length} tasks · ${db.habits.length} habits · ${db.notes.length} notes · ${db.goals.length} goals`;
    const entry = { id: `bk_${now.toString(36)}`, savedAt, reason, summary, data: slim };
    let list = [entry, ...readBackupsList()].slice(0, 5);
    while (list.length) {
      try {
        localStorage.setItem(BACKUPS_KEY, JSON.stringify(list));
        break;
      } catch {
        list = list.slice(0, -1);
      }
    }
  } catch {}
}

export function listBackups() {
  const list = readBackupsList();
  try {
    const latest = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null');
    if (latest && latest.exportedAt && !list.some((x) => x.savedAt === latest.exportedAt)) {
      list.unshift({
        id: 'latest',
        savedAt: latest.exportedAt,
        reason: 'latest',
        summary: `${(latest.tasks || []).length} tasks · ${(latest.habits || []).length} habits · ${(latest.notes || []).length} notes`,
        data: latest,
      });
    }
  } catch {}
  return list;
}

export async function restoreBackupById(id) {
  const hit = listBackups().find((b) => b.id === id);
  if (!hit || !hit.data) return { ok: false, error: 'Backup snapshot not found.' };
  return await importData(JSON.stringify(hit.data), { mode: 'replace' });
}

export function load() {
  let rawStr = null;
  try {
    rawStr = localStorage.getItem(KEY);
  } catch (e) {
    rawStr = null;
  }

  let raw = null;
  let corruptDetected = false;
  if (rawStr) {
    try {
      raw = JSON.parse(rawStr);
    } catch (e) {
      corruptDetected = true;
      raw = null;
      try {
        localStorage.setItem(CORRUPT_BACKUP_KEY, rawStr);
      } catch {}
      console.error('Dear Self: primary storage JSON was corrupted; raw copy preserved in', CORRUPT_BACKUP_KEY);
    }
  }

  let droppedDiary = false;
  if (raw && Array.isArray(raw.diary) && raw.diary.length) {
    const real = raw.diary.filter((e) => e && !e.sample);
    if (real.length) {
      try {
        const previous = diaryArchive();
        const entries = [...(previous?.entries || []), ...real];
        localStorage.setItem(DIARY_ARCHIVE_KEY, JSON.stringify({ archivedAt: new Date().toISOString(), entries }));
        diaryArchivePending = entries.length;
      } catch (e) {
        console.error('Dear Self: could not archive diary entries', e);
      }
    }
    delete raw.diary;
    if (raw.drafts && typeof raw.drafts === 'object') delete raw.drafts.diary;
    droppedDiary = true;
  }
  if (raw && 'vault' in raw) {
    delete raw.vault;
    droppedDiary = true;
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    const recovered = findBestRecoverableBackup();
    if (recovered) {
      db = normalize(recovered.data);
      save('recovery');
      recoveryNotice = corruptDetected
        ? `Primary data was unreadable, so Dear Self restored your ${recovered.source}.`
        : `Restored your workspace from ${recovered.source}.`;
    } else if (corruptDetected) {
      db = normalize(freshState());
      recoveryNotice = `Stored data could not be parsed; a raw copy was preserved in ${CORRUPT_BACKUP_KEY}.`;
    } else {
      db = normalize(freshState());
      save('initial-empty');
    }
  } else {
    db = normalize(raw);
    if (Number(raw.version || 1) < 2 || droppedDiary) save('schema-migrate');
    else {
      saveStatus.lastSavedAt = db.updatedAt || null;
      try {
        const latest = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null');
        if (latest?.exportedAt) saveStatus.lastBackupAt = latest.exportedAt;
      } catch {}
    }
  }
  applyTheme();
  emitSaveStatus();
  return db;
}

export function save(reason = 'update') {
  saveStatus = { ...saveStatus, state: 'saving', error: null };
  emitSaveStatus();
  db.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
    saveStatus = { ...saveStatus, state: 'saved', lastSavedAt: db.updatedAt, error: null };
    writeAutoBackup(reason);
    emitSaveStatus();
    document.dispatchEvent(new CustomEvent('lt:data', { detail: { reason } }));
    return true;
  } catch (e) {
    console.error('Dear Self: could not save data', e);
    saveStatus = { ...saveStatus, state: 'error', error: e?.message || 'Storage quota exceeded' };
    emitSaveStatus();
    return false;
  }
}

export function applyTheme() {
  document.documentElement.dataset.theme = db.profile.theme === 'dark' ? 'dark' : 'light';
}

export function setTheme(theme) {
  db.profile.theme = theme === 'dark' ? 'dark' : 'light';
  applyTheme();
  save('theme');
}

export function resetAll(withSeed = true) {
  if (withSeed) {
    db = normalize(seedAll());
  } else {
    const keepProfile = { ...db.profile };
    delete keepProfile.sampleBudget;
    db = freshState();
    db.profile = keepProfile;
  }
  db.createdAt = new Date().toISOString();
  save('reset');
}

/* ---------------- sample data ---------------- */
const COLLECTIONS = ['tasks', 'habits', 'courses', 'events', 'goals', 'transactions', 'periods', 'notes'];

export const sampleCount = () => COLLECTIONS.reduce((a, k) => a + (db[k] || []).filter((x) => x && x.sample).length, 0);

export function clearSampleData() {
  const removed = {};
  COLLECTIONS.forEach((k) => {
    const before = (db[k] || []).length;
    db[k] = db[k].filter((x) => !(x && x.sample));
    if (before !== db[k].length) removed[k] = before - db[k].length;
  });
  if (db.profile.sampleBudget) {
    db.profile.monthlyBudget = 0;
    delete db.profile.sampleBudget;
    removed.budget = 1;
  }
  if (Object.keys(removed).length) save('sample-clear');
  return removed;
}

/* ---------------- backup ---------------- */
const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

const base64ToBlob = (data, type = 'image/png') => {
  const bin = atob(data || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
};

export async function exportData() {
  const payload = stripSecretsForBackup({
    app: 'Dear Self',
    version: 2,
    exportedAt: new Date().toISOString(),
    profile: db.profile,
    tasks: db.tasks,
    habits: db.habits,
    courses: db.courses,
    events: db.events,
    goals: db.goals,
    transactions: db.transactions,
    periods: db.periods,
    periodDays: db.periodDays,
    periodSettings: db.periodSettings,
    categories: db.categories,
    notes: db.notes,
    notesFolders: db.notesFolders,
  });
  try {
    const images = await NIMG.allImages();
    if (images.length) {
      payload.noteImages = await Promise.all(images.map(async ({ id, blob }) => ({
        id,
        type: blob.type || 'image/png',
        data: await blobToBase64(blob),
      })));
    }
  } catch (e) {
    /* images stay on this device if they cannot be read */
  }
  try {
    const { noteImages, ...slim } = payload;
    localStorage.setItem(BACKUP_KEY, JSON.stringify(slim));
  } catch (e) {}
  return payload;
}

export function inspectBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'The backup must be a JSON object.' };
  }
  const hasCollection = COLLECTIONS.some((k) => Array.isArray(parsed[k]));
  if (!hasCollection) return { ok: false, error: 'No Dear Self data found in this file.' };
  const preview = normalize(parsed);
  let lessons = 0;
  let topics = 0;
  let subtopics = 0;
  preview.courses.forEach((c) => {
    const st = courseStats(c);
    lessons += st.lessonsTotal;
    topics += st.topicsTotal;
    subtopics += st.subtopicsTotal;
  });
  return {
    ok: true,
    exportedAt: parsed.exportedAt || null,
    profileName: preview.profile.name || 'Dear Self',
    counts: {
      tasks: preview.tasks.length,
      habits: preview.habits.length,
      courses: preview.courses.length,
      lessons,
      topics,
      subtopics,
      events: preview.events.length,
      goals: preview.goals.length,
      transactions: preview.transactions.length,
      periods: preview.periods.length,
      notes: preview.notes.length,
      noteImages: Array.isArray(parsed.noteImages) ? parsed.noteImages.length : 0,
    },
  };
}

function mergeByKey(existing, incoming, keyFn, onMatch) {
  const result = existing.map((item) => ({ ...item }));
  const byId = new Map(result.map((item, idx) => [item.id, idx]));
  const byKey = new Map(result.map((item, idx) => [keyFn(item), idx]));
  for (const item of incoming) {
    const idHit = item.id ? byId.get(item.id) : undefined;
    const key = keyFn(item);
    const keyHit = key ? byKey.get(key) : undefined;
    const hitIdx = idHit !== undefined ? idHit : keyHit;
    if (hitIdx !== undefined) {
      if (onMatch) result[hitIdx] = onMatch(result[hitIdx], item);
    } else {
      const idx = result.length;
      result.push({ ...item });
      if (item.id) byId.set(item.id, idx);
      if (key) byKey.set(key, idx);
    }
  }
  return result;
}

function mergeStates(current, incoming) {
  const nextProfile = {
    ...incoming.profile,
    ...current.profile,
    name: current.profile.name && current.profile.name !== 'Dear Self' ? current.profile.name : incoming.profile.name,
    email: current.profile.email || incoming.profile.email || '',
    role: current.profile.role || incoming.profile.role || '',
    monthlyBudget: current.profile.monthlyBudget || incoming.profile.monthlyBudget || 0,
  };
  if (incoming.profile?.mira || current.profile?.mira) {
    const curMira = current.profile?.mira || {};
    const incMira = incoming.profile?.mira || {};
    const curSessions = Array.isArray(curMira.sessions) ? curMira.sessions : [];
    const incSessions = Array.isArray(incMira.sessions) ? incMira.sessions : [];
    const mergedSessions = mergeByKey(
      curSessions,
      incSessions,
      (s) => s.id || `${s.title || ''}|${s.createdAt || ''}`,
      (a, b) => ((b.messages?.length || 0) > (a.messages?.length || 0) ? b : a),
    );
    nextProfile.mira = {
      ...incMira,
      ...curMira,
      sessions: mergedSessions,
      memory: { ...(incMira.memory || {}), ...(curMira.memory || {}) },
    };
  }

  const nextCategories = {};
  CATEGORY_MODULES.forEach((m) => {
    const curList = (current.categories && current.categories[m.id]) || [];
    const incList = (incoming.categories && incoming.categories[m.id]) || [];
    nextCategories[m.id] = mergeByKey(curList, incList, (c) => String(c.name || '').toLowerCase().trim());
  });

  const nextPeriodDays = { ...(incoming.periodDays || {}), ...(current.periodDays || {}) };
  const nextSymptoms = [...new Set([...(current.periodSettings?.symptoms || []), ...(incoming.periodSettings?.symptoms || [])])];

  return normalize({
    ...incoming,
    ...current,
    profile: nextProfile,
    categories: nextCategories,
    notesFolders: [...new Set([...(current.notesFolders || []), ...(incoming.notesFolders || [])])],
    periodSettings: {
      ...(incoming.periodSettings || {}),
      ...(current.periodSettings || {}),
      symptoms: nextSymptoms,
    },
    periodDays: nextPeriodDays,
    tasks: mergeByKey(current.tasks, incoming.tasks, (t) => `${String(t.title).toLowerCase().trim()}|${t.due || ''}|${t.project || ''}`),
    habits: mergeByKey(current.habits, incoming.habits, (h) => String(h.name).toLowerCase().trim(), (a, b) => ({
      ...a,
      log: { ...(b.log || {}), ...(a.log || {}) },
    })),
    courses: mergeByKey(current.courses, incoming.courses, (c) => String(c.title).toLowerCase().trim(), (a, b) => {
      if (!hasCurriculum(a) && hasCurriculum(b)) return { ...a, lessons: b.lessons, sessions: a.sessions?.length ? a.sessions : b.sessions };
      return a;
    }),
    events: mergeByKey(current.events, incoming.events, (e) => `${String(e.title).toLowerCase().trim()}|${e.date || ''}|${e.start || ''}`),
    goals: mergeByKey(current.goals, incoming.goals, (g) => `${String(g.title).toLowerCase().trim()}|${g.category || ''}`),
    transactions: mergeByKey(current.transactions, incoming.transactions, (t) => `${t.date || ''}|${t.type || ''}|${t.amount || 0}|${t.category || ''}|${String(t.note || '').trim()}`),
    periods: mergeByKey(current.periods, incoming.periods, (p) => p.start || ''),
    notes: mergeByKey(current.notes, incoming.notes, (n) => `${n.date || ''}|${String(n.title || '').toLowerCase().trim()}`),
  });
}

export async function importData(text, { mode = 'replace' } = {}) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'The backup must be a JSON object.' };
  }
  const hasCollection = COLLECTIONS.some((k) => Array.isArray(parsed[k]));
  if (!hasCollection) return { ok: false, error: 'No Dear Self data found in this file.' };

  const prevDb = JSON.parse(JSON.stringify(db));
  const incoming = normalize(parsed);
  const next = mode === 'merge' ? mergeStates(db, incoming) : incoming;
  const counts = COLLECTIONS.map((k) => `${next[k].length} ${k}`);

  db = next;
  applyTheme();
  const saved = save('import');
  if (!saved) {
    db = prevDb;
    applyTheme();
    try {
      localStorage.setItem(KEY, JSON.stringify(prevDb));
    } catch {}
    return { ok: false, error: 'Could not save imported data (storage quota exceeded). Your previous workspace was preserved.' };
  }

  let restored = 0;
  if (Array.isArray(parsed.noteImages)) {
    for (const img of parsed.noteImages) {
      if (!img || !img.id || typeof img.data !== 'string') continue;
      try {
        await NIMG.putImage(img.id, base64ToBlob(img.data, img.type));
        restored += 1;
      } catch (e) {
        /* skip unreadable image */
      }
    }
  }
  const images = restored ? ` and ${restored} note image${restored === 1 ? '' : 's'}` : '';
  const verb = mode === 'merge' ? 'Merged' : 'Restored';
  return { ok: true, mode, message: `${verb} ${counts.join(', ')}${images}.` };
}

export function storageSize() {
  try {
    return new Blob([localStorage.getItem(KEY) || '']).size;
  } catch (e) {
    return 0;
  }
}

export const bytes = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

/* ---------------- habit helpers ---------------- */
export const habitDone = (h, day) => !!(h.log && h.log[day]);
export function toggleHabit(id, day) {
  const h = db.habits.find((x) => x.id === id);
  if (!h) return false;
  h.log = h.log || {};
  if (h.log[day]) delete h.log[day];
  else h.log[day] = true;
  save('habit');
  return !!h.log[day];
}
export function habitStreak(h, end = todayISO()) {
  let streak = 0;
  let day = end;
  if (!habitDone(h, day)) day = shift(day, -1);
  while (habitDone(h, day) && streak < 500) {
    streak++;
    day = shift(day, -1);
  }
  return streak;
}
export function habitStats(h, from, to) {
  let done = 0;
  let total = 0;
  for (let d = from; d <= to; d = shift(d, 1)) {
    if (h.createdAt && d < h.createdAt) continue;
    total++;
    if (habitDone(h, d)) done++;
  }
  return { done, total, rate: pct(done, total) };
}
export function habitRate(h, days = 30, from) {
  let done = 0;
  let total = 0;
  const start = from || shift(todayISO(), -(days - 1));
  for (let d = start; d <= todayISO(); d = shift(d, 1)) {
    if (h.createdAt && d < h.createdAt) continue;
    total++;
    if (habitDone(h, d)) done++;
  }
  return { done, total, rate: pct(done, total) };
}
export function habitsDoneOn(day) {
  return db.habits.filter((h) => habitDone(h, day)).length;
}
export function habitWeekCount(h, weekStartDay = 1) {
  const s = startOfWeek(todayISO(), weekStartDay);
  let c = 0;
  for (let i = 0; i < 7; i++) if (habitDone(h, shift(s, i))) c++;
  return c;
}

/* ---------------- task helpers ---------------- */
export const tasksDueOn = (day) => db.tasks.filter((t) => t.due === day && t.status !== 'done');
export const tasksOn = (day) => db.tasks.filter((t) => t.due === day);
export const openTasks = () => db.tasks.filter((t) => t.status !== 'done');
export const overdueTasks = () => db.tasks.filter((t) => t.status !== 'done' && t.due && t.due < todayISO());
export function taskProgress(t) {
  if (!t.subtasks || !t.subtasks.length) return t.status === 'done' ? 100 : 0;
  return pct(t.subtasks.filter((s) => s.done).length, t.subtasks.length);
}
export function setTaskStatus(id, status) {
  const t = db.tasks.find((x) => x.id === id);
  if (!t) return;
  t.status = status;
  t.completedAt = status === 'done' ? todayISO() : null;
  if (status === 'done' && t.subtasks) t.subtasks.forEach((s) => (s.done = true));
  save('task');
}
export const projectOptions = () => [...new Set([...catNames('tasks'), ...db.tasks.map((t) => t.project).filter(Boolean)])];

/* ---------------- category accessors ---------------- */
export const catList = (moduleId, includeArchived = false) => {
  const list = (db.categories && db.categories[moduleId]) || [];
  return list.filter((c) => includeArchived || !c.archived).sort((a, b) => a.order - b.order);
};
export const catNames = (moduleId) => catList(moduleId).map((c) => c.name);
export const catById = (moduleId, id) => ((db.categories && db.categories[moduleId]) || []).find((c) => c.id === id) || null;
export const catByName = (moduleId, name) => ((db.categories && db.categories[moduleId]) || []).find((c) => c.name === name) || null;
export const catColor = (moduleId, name, fallback = '#a9b0bd') => catByName(moduleId, name)?.color || fallback;
export const catIcon = (moduleId, name, fallback = 'grid') => catByName(moduleId, name)?.icon || fallback;

export function completedBetween(from, to) {
  return db.tasks.filter((t) => t.status === 'done' && t.completedAt && t.completedAt >= from && t.completedAt <= to).length;
}

/* ---------------- learning helpers ---------------- */
function normalizeLessons(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l) => l && (l.title || l.name))
    .map((l) => ({
      id: l.id || uid('lesson'),
      title: String(l.title || l.name).trim(),
      done: Boolean(l.done),
      collapsed: Boolean(l.collapsed),
      topics: Array.isArray(l.topics)
        ? l.topics
            .filter((t) => t && (t.title || t.name))
            .map((t) => ({
              id: t.id || uid('topic'),
              title: String(t.title || t.name).trim(),
              done: Boolean(t.done),
              collapsed: Boolean(t.collapsed),
              subtopics: Array.isArray(t.subtopics)
                ? t.subtopics
                    .filter((s) => s && (s.title || s.name))
                    .map((s) => ({
                      id: s.id || uid('sub'),
                      title: String(s.title || s.name).trim(),
                      done: Boolean(s.done),
                    }))
                : [],
            }))
        : [],
    }));
}

export const hasCurriculum = (c) => Boolean(c && Array.isArray(c.lessons) && c.lessons.length > 0);

export function topicCheckState(topic) {
  const subs = Array.isArray(topic?.subtopics) ? topic.subtopics : [];
  if (!subs.length) {
    return { done: Boolean(topic?.done), indeterminate: false, doneCount: topic?.done ? 1 : 0, totalCount: 1 };
  }
  const doneCount = subs.filter((s) => s.done).length;
  return {
    done: doneCount === subs.length,
    indeterminate: doneCount > 0 && doneCount < subs.length,
    doneCount,
    totalCount: subs.length,
  };
}

export function lessonCheckState(lesson) {
  const topics = Array.isArray(lesson?.topics) ? lesson.topics : [];
  if (!topics.length) {
    return { done: Boolean(lesson?.done), indeterminate: false, doneCount: lesson?.done ? 1 : 0, totalCount: 1 };
  }
  let doneTopics = 0;
  let anyPartial = false;
  for (const t of topics) {
    const st = topicCheckState(t);
    if (st.done) doneTopics += 1;
    if (st.done || st.indeterminate) anyPartial = true;
  }
  const done = doneTopics === topics.length;
  return {
    done,
    indeterminate: !done && anyPartial,
    doneCount: doneTopics,
    totalCount: topics.length,
  };
}

export function courseStats(c) {
  if (!hasCurriculum(c)) {
    const total = Number(c?.total) || 0;
    const done = Math.min(total, Math.max(0, Number(c?.done) || 0));
    return {
      hasCurriculum: false,
      lessonsDone: done,
      lessonsTotal: total,
      topicsDone: 0,
      topicsTotal: 0,
      subtopicsDone: 0,
      subtopicsTotal: 0,
      leafDone: done,
      leafTotal: total,
      percent: pct(done, total),
    };
  }
  let lessonsDone = 0;
  let topicsDone = 0;
  let topicsTotal = 0;
  let subtopicsDone = 0;
  let subtopicsTotal = 0;
  let leafDone = 0;
  let leafTotal = 0;

  for (const l of c.lessons) {
    if (lessonCheckState(l).done) lessonsDone += 1;
    const topics = Array.isArray(l.topics) ? l.topics : [];
    if (!topics.length) {
      leafTotal += 1;
      if (l.done) leafDone += 1;
      continue;
    }
    for (const t of topics) {
      topicsTotal += 1;
      if (topicCheckState(t).done) topicsDone += 1;
      const subs = Array.isArray(t.subtopics) ? t.subtopics : [];
      if (!subs.length) {
        leafTotal += 1;
        if (t.done) leafDone += 1;
        continue;
      }
      for (const s of subs) {
        subtopicsTotal += 1;
        leafTotal += 1;
        if (s.done) {
          subtopicsDone += 1;
          leafDone += 1;
        }
      }
    }
  }
  return {
    hasCurriculum: true,
    lessonsDone,
    lessonsTotal: c.lessons.length,
    topicsDone,
    topicsTotal,
    subtopicsDone,
    subtopicsTotal,
    leafDone,
    leafTotal,
    percent: pct(leafDone, leafTotal),
  };
}

export function syncCourseDerived(c) {
  if (!c || !hasCurriculum(c)) return c;
  const st = courseStats(c);
  c.total = st.lessonsTotal;
  c.done = st.lessonsDone;
  if (st.leafTotal > 0 && st.leafDone === st.leafTotal) {
    c.status = 'complete';
  } else if (c.status === 'complete') {
    c.status = 'active';
  }
  return c;
}

export function setLessonDone(lesson, nextDone) {
  lesson.done = Boolean(nextDone);
  for (const t of (lesson.topics || [])) {
    t.done = Boolean(nextDone);
    for (const s of (t.subtopics || [])) {
      s.done = Boolean(nextDone);
    }
  }
}

export function setTopicDone(topic, nextDone) {
  topic.done = Boolean(nextDone);
  for (const s of (topic.subtopics || [])) {
    s.done = Boolean(nextDone);
  }
}

export function courseMinutes(c, from, to) {
  return (c.sessions || []).filter((s) => (!from || s.date >= from) && (!to || s.date <= to)).reduce((a, s) => a + Number(s.minutes || 0), 0);
}
export function studyMinutes(from, to) {
  return db.courses.reduce((a, c) => a + courseMinutes(c, from, to), 0);
}
export const courseProgress = (c) => courseStats(c).percent;

/* ---------------- goal helpers ---------------- */
export const goalProgress = (g) => clamp(Math.round((Number(g.current) || 0) / (Number(g.target) || 1) * 100), 0, 100);
export const goalDone = (g) => Number(g.current) >= Number(g.target);
export function goalAverage() {
  if (!db.goals.length) return 0;
  return Math.round(db.goals.reduce((a, g) => a + goalProgress(g), 0) / db.goals.length);
}

/* ---------------- finance helpers ---------------- */
export function monthTransactions(key) {
  return db.transactions.filter((t) => monthKey(t.date) === key).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
function summarize(rows) {
  const income = rows.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
  const expense = rows.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
  const byCategory = {};
  rows.filter((t) => t.type === 'expense').forEach((t) => {
    byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
  });
  const categories = Object.entries(byCategory).sort((a, b) => b[1] - a[1]).map(([name, value]) => ({ name, value }));
  return { income, expense, net: income - expense, savingsRate: income ? Math.round(((income - expense) / income) * 100) : 0, categories, count: rows.length };
}
export function financeSummary(key) {
  return summarize(monthTransactions(key));
}
export function financeRange(from, to) {
  const rows = db.transactions
    .filter((t) => (!from || t.date >= from) && (!to || t.date <= to))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return summarize(rows);
}
export function financeMonths(count = 6) {
  const now = todayISO();
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = parseISO(now);
    const mk = monthKey(iso(new Date(d.getFullYear(), d.getMonth() - i, 1)));
    const s = financeSummary(mk);
    out.push({ key: mk, label: monthLabel(mk).split(' ')[0], income: s.income, expense: s.expense, net: s.net });
  }
  return out;
}
export function monthBudget() {
  return Number(db.profile.monthlyBudget) || 0;
}

/* ---------------- analytics ---------------- */
export function weeklyCompletions(weeks = 8) {
  const out = [];
  const thisWeek = startOfWeek(todayISO(), Number(db.profile.weekStart) || 1);
  for (let i = weeks - 1; i >= 0; i--) {
    const from = shift(thisWeek, -i * 7);
    const to = shift(from, 6);
    out.push({ label: fmtDate(from, { day: 'numeric', month: 'short' }), from, to, value: completedBetween(from, to) });
  }
  return out;
}

export function habitTrend(weeks = 8, weekStartDay = 1) {
  const out = [];
  const thisWeek = startOfWeek(todayISO(), weekStartDay);
  for (let i = weeks - 1; i >= 0; i--) {
    const from = shift(thisWeek, -i * 7);
    const to = shift(from, 6);
    let done = 0;
    let total = 0;
    for (let d = from; d <= to && d <= todayISO(); d = shift(d, 1)) {
      db.habits.forEach((h) => {
        if (h.createdAt && d < h.createdAt) return;
        total++;
        if (habitDone(h, d)) done++;
      });
    }
    out.push({ label: fmtDate(from, { day: 'numeric', month: 'short' }), value: total ? Math.round((done / total) * 100) : 0, done, total });
  }
  return out;
}

export function studyPerWeek(weeks = 8, weekStartDay = 1) {
  const out = [];
  const thisWeek = startOfWeek(todayISO(), weekStartDay);
  for (let i = weeks - 1; i >= 0; i--) {
    const from = shift(thisWeek, -i * 7);
    const to = shift(from, 6);
    out.push({ label: fmtDate(from, { day: 'numeric', month: 'short' }), value: studyMinutes(from, to) });
  }
  return out;
}

export function priorityCounts() {
  return PRIORITIES.map((p) => ({
    name: p.label,
    value: db.tasks.filter((t) => t.priority === p.id).length,
    color: p.id === 'high' ? 'var(--red)' : p.id === 'medium' ? 'var(--amber)' : 'var(--faint)',
  }));
}

export function weekdayProductivity(from, to) {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const counts = names.map(() => 0);
  db.tasks.forEach((t) => {
    if (t.status !== 'done' || !t.completedAt) return;
    if (from && t.completedAt < from) return;
    if (to && t.completedAt > to) return;
    counts[parseISO(t.completedAt).getDay()]++;
  });
  return names.map((n, i) => ({ label: n, value: counts[i] }));
}

export function habitLeaderboard(from, to) {
  return db.habits
    .map((h) => ({ ...h, streak: habitStreak(h), rate: from ? habitStats(h, from, to) : habitRate(h, 30) }))
    .sort((a, b) => b.rate.rate - a.rate.rate || b.streak - a.streak);
}

export function savingsRate() {
  const s = financeSummary(monthKey(todayISO()));
  return s.income ? Math.round(((s.income - s.expense) / s.income) * 100) : 0;
}

/* ---------------- date-range helpers ---------------- */
export const inRange = (d, r) => !!d && (!r || ((!r.from || d >= r.from) && (!r.to || d <= r.to)));

const draftSlot = (kind, patch) => {
  db.drafts = { ...(db.drafts || {}), [kind]: { ...patch, savedAt: new Date().toISOString() } };
  save(`draft-${kind}`);
};

export const saveNoteDraft = (patch) => draftSlot('note', patch);
export const noteDraft = () => (db.drafts && db.drafts.note) || null;
export function clearNoteDraft() {
  if (!db.drafts || !db.drafts.note) return;
  delete db.drafts.note;
  save('draft-note-clear');
}
export const daysBetween = (from, to) => (from && to && to >= from ? diffDays(from, to) + 1 : 0);

export function eachDay(from, to) {
  const out = [];
  for (let d = from; d <= to; d = shift(d, 1)) out.push(d);
  return out;
}

export function earliestDate() {
  const dates = [];
  const push = (d) => { if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) dates.push(d); };
  db.tasks.forEach((t) => { push(t.createdAt); push(t.due); push(t.completedAt); });
  db.habits.forEach((h) => { push(h.createdAt); Object.keys(h.log || {}).forEach(push); });
  db.courses.forEach((c) => { push(c.createdAt); (c.sessions || []).forEach((s) => push(s.date)); });
  db.events.forEach((e) => push(e.date));
  db.goals.forEach((g) => { push(g.createdAt); push(g.completedAt); });
  db.transactions.forEach((t) => push(t.date));
  (db.periods || []).forEach((p) => { push(p.start); push(p.end); });
  (db.notes || []).forEach((n) => { push(n.date); push(n.updatedAt); });
  dates.sort();
  return dates[0] || todayISO();
}

export function rangeBuckets(from, to) {
  const span = daysBetween(from, to);
  const out = [];
  if (span <= 1) return [{ label: fmtDate(from, { day: 'numeric', month: 'short' }), from, to }];
  if (span <= 16) {
    eachDay(from, to).forEach((d) => out.push({ label: fmtDate(d, { day: 'numeric' }), from: d, to: d }));
    return out;
  }
  if (span <= 120) {
    for (let d = from; d <= to; d = shift(d, 7)) {
      const end = shift(d, 6) > to ? to : shift(d, 6);
      out.push({ label: fmtDate(d, { day: 'numeric', month: 'short' }), from: d, to: end });
    }
    return out;
  }
  if (span > 730) {
    for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
      const start = `${y}-01-01` < from ? from : `${y}-01-01`;
      const end = `${y}-12-31` > to ? to : `${y}-12-31`;
      out.push({ label: String(y), from: start, to: end });
    }
    return out;
  }
  let cursor = `${from.slice(0, 7)}-01`;
  while (cursor <= to) {
    const y = Number(cursor.slice(0, 4));
    const m = Number(cursor.slice(5, 7));
    const end = iso(new Date(y, m, 0));
    out.push({ label: fmtDate(cursor, { month: 'short' }), from: cursor < from ? from : cursor, to: end > to ? to : end });
    cursor = iso(new Date(y, m, 1));
  }
  return out.length > 24 ? out.slice(-24) : out;
}

export function habitCompletion(from, to) {
  let done = 0;
  let total = 0;
  let perfect = 0;
  let tracked = 0;
  for (let d = from; d <= to; d = shift(d, 1)) {
    let dayDone = 0;
    let dayTotal = 0;
    db.habits.forEach((h) => {
      if (h.createdAt && d < h.createdAt) return;
      dayTotal++;
      if (habitDone(h, d)) dayDone++;
    });
    if (!dayTotal) continue;
    tracked++;
    done += dayDone;
    total += dayTotal;
    if (dayDone === dayTotal) perfect++;
  }
  return { done, total, rate: pct(done, total), perfect, tracked };
}

export function habitTrendBetween(from, to) {
  return rangeBuckets(from, to).map((b) => {
    const c = habitCompletion(b.from, b.to);
    return { label: b.label, value: c.rate, done: c.done, total: c.total };
  });
}

export function studyBuckets(from, to) {
  return rangeBuckets(from, to).map((b) => ({ label: b.label, value: studyMinutes(b.from, b.to) }));
}

export function completionBuckets(from, to) {
  return rangeBuckets(from, to).map((b) => ({ label: b.label, value: completedBetween(b.from, b.to) }));
}

export function financeRangeMonths(from, to) {
  const out = [];
  let cursor = `${from.slice(0, 7)}-01`;
  while (cursor <= to && out.length < 60) {
    const key = monthKey(cursor);
    const s = financeSummary(key);
    out.push({ key, label: monthLabel(key).split(' ')[0], income: s.income, expense: s.expense, net: s.net });
    const y = Number(key.slice(0, 4));
    const m = Number(key.slice(5, 7));
    cursor = iso(new Date(y, m, 1));
  }
  return out.length > 12 ? out.slice(-12) : out;
}

export function tasksInRange(r) {
  if (!r || r.preset === 'all') return db.tasks.slice();
  return db.tasks.filter((t) => inRange(t.due, r) || inRange(t.completedAt, r) || inRange(t.createdAt, r));
}

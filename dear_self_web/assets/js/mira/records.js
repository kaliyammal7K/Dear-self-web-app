/* ============================================================
   Mira — live workspace record awareness & duplicate detection
   Reads directly from S.db so Mira always sees the latest data.
   ============================================================ */
import * as S from '../store.js';

let miraFocus = {};
export const getMiraFocus = () => ({ ...miraFocus });
export function setMiraFocus(patch = {}) {
  if (!patch || typeof patch !== 'object') return;
  miraFocus = { ...miraFocus, ...patch };
}
export function clearMiraFocus() {
  miraFocus = {};
}

const NUMBER_WORDS = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5',
  six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  oru: '1', rendu: '2', moonu: '3', naalu: '4', anju: '5',
};

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'my', 'new', 'for', 'to', 'of', 'in', 'on', 'with',
  'daily', 'every', 'day', 'goal', 'task', 'habit', 'note', 'event', 'course',
  'la', 'ku', 'nu', 'ah', 'oru', 'enna', 'panna', 'pannu', 'venum', 'irukku',
]);

const CONCEPT_MAP = {
  emergency: 'emergency', avasara: 'emergency',
  savings: 'save', saving: 'save', fund: 'save', reserve: 'save', buffer: 'save', panam: 'save', kaasu: 'save',
  read: 'read', reading: 'read', book: 'read', pages: 'page', page: 'page', padippu: 'read', padi: 'read',
  english: 'english', spoken: 'speak', speaking: 'speak', speak: 'speak', pesu: 'speak',
  learn: 'learn', learning: 'learn', study: 'learn', course: 'learn', kathuko: 'learn',
  workout: 'exercise', exercise: 'exercise', gym: 'exercise', walk: 'walk', walking: 'walk',
  water: 'water', thanni: 'water', drink: 'drink',
  shopping: 'shop', shop: 'shop', groceries: 'grocery', grocery: 'grocery', buy: 'shop', vaanga: 'shop',
  meeting: 'meet', meet: 'meet', call: 'meet', sync: 'meet', kootam: 'meet',
};

export function normalizePhrase(str) {
  const cleaned = String(str || '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d'"`.,!?;:()\[\]{}\/\\_-]+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const tokens = cleaned
    .split(/\s+/)
    .map((w) => NUMBER_WORDS[w] || w)
    .filter((w) => w && !STOP_WORDS.has(w))
    .map((w) => CONCEPT_MAP[w] || w);
  return tokens.join(' ');
}

function tokenize(str) {
  const norm = normalizePhrase(str);
  return norm ? norm.split(' ').filter(Boolean) : [];
}

function bigrams(str) {
  const s = normalizePhrase(str).replace(/\s+/g, '');
  if (s.length < 2) return new Set(s ? [s] : []);
  const out = new Set();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
}

export function similarityScore(a, b) {
  const na = normalizePhrase(a);
  const nb = normalizePhrase(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const shorter = Math.min(na.length, nb.length);
    const longer = Math.max(na.length, nb.length);
    if (shorter >= 4) return Math.max(0.82, shorter / longer);
  }
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  let inter = 0;
  ta.forEach((t) => { if (tb.has(t)) inter++; });
  const union = new Set([...ta, ...tb]).size || 1;
  const jaccard = inter / union;

  const ba = bigrams(a);
  const bb = bigrams(b);
  let bInter = 0;
  ba.forEach((g) => { if (bb.has(g)) bInter++; });
  const dice = (2 * bInter) / ((ba.size + bb.size) || 1);

  return Math.max(jaccard * 0.95, dice * 0.9, (jaccard + dice) / 2);
}

function toMinutes(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function eventsOverlap(aStart, aEnd, bStart, bEnd) {
  const s1 = toMinutes(aStart);
  const s2 = toMinutes(bStart);
  if (s1 === null || s2 === null) return false;
  const e1 = toMinutes(aEnd) ?? (s1 + 60);
  const e2 = toMinutes(bEnd) ?? (s2 + 60);
  return s1 < e2 && s2 < e1;
}

export function buildWorkspaceContext(includeSensitive = false) {
  const today = S.todayISO();
  const tomorrow = S.shift(today, 1);

  const openTasks = S.openTasks().slice(0, 12).map((t) =>
    `[id:${t.id}] "${t.title}" (${t.status}, ${t.priority || 'medium'}, cat:${t.project || 'Personal'}${t.due ? `, due:${t.due}` : ''})`
  );
  const recentDoneTasks = (S.db.tasks || []).filter((t) => t.status === 'done').slice(0, 5).map((t) =>
    `[id:${t.id}] "${t.title}" (done)`
  );
  const habits = (S.db.habits || []).slice(0, 12).map((h) =>
    `[id:${h.id}] "${h.name}" (target:${h.target || 7}/wk, ${S.habitDone(h, today) ? 'done today' : 'pending today'}, streak:${S.habitStreak(h)})`
  );
  const learning = (S.db.courses || []).slice(0, 10).map((c) => {
    const st = S.courseStats(c);
    if (!st.hasCurriculum) {
      return `[id:${c.id}] "${c.title}" (${c.provider || c.platform || 'Self'}, ${st.lessonsDone}/${st.lessonsTotal} lessons, ${st.percent}%)`;
    }
    const pending = [];
    for (const l of (c.lessons || [])) {
      const lst = S.lessonCheckState(l);
      if (lst.done) continue;
      const topics = l.topics || [];
      if (!topics.length) { pending.push(l.title); continue; }
      for (const t of topics) {
        const tst = S.topicCheckState(t);
        if (tst.done) continue;
        const subs = (t.subtopics || []).filter((sub) => !sub.done).map((sub) => sub.title);
        if (subs.length) pending.push(`${l.title} > ${t.title} (${subs.slice(0, 3).join(', ')})`);
        else pending.push(`${l.title} > ${t.title}`);
      }
    }
    return `[id:${c.id}] "${c.title}" (${c.provider || c.platform || 'Self'}, ${st.lessonsDone}/${st.lessonsTotal} lessons, ${st.topicsDone}/${st.topicsTotal} topics, ${st.subtopicsDone}/${st.subtopicsTotal} subtopics, ${st.percent}%${pending.length ? `, pending: ${pending.slice(0, 5).join(' | ')}` : ''})`;
  });
  const upcomingEvents = (S.db.events || [])
    .filter((e) => e.date >= today)
    .sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')))
    .slice(0, 10)
    .map((e) => `[id:${e.id}] "${e.title}" on ${e.date}${e.start ? ` ${e.start}${e.end ? `-${e.end}` : ''}` : ''} (${e.type || 'personal'})`);
  const goals = (S.db.goals || []).slice(0, 10).map((g) =>
    `[id:${g.id}] "${g.title}" (cat:${g.category || 'Personal'}, ${g.current || 0}/${g.target || 100} ${g.unit || ''}, ${S.goalProgress(g)}%${g.deadline ? `, deadline:${g.deadline}` : ''})`
  );
  const notes = (S.db.notes || []).slice(0, 12).map((n) => {
    const snippet = S.stripHtml(n.body || '').replace(/\s+/g, ' ').trim().slice(0, 55);
    const checks = [...String(n.body || '').matchAll(/<div class="note-check[^"]*"[^>]*data-done="([01])"[^>]*>[\s\S]*?<\/div>/gi)];
    const doneChk = checks.filter((m) => m[1] === '1').length;
    const chkMeta = checks.length ? `, checklist:${doneChk}/${checks.length}` : '';
    const flags = [n.pinned ? 'pinned' : '', n.archived ? 'archived' : '', n.color && n.color !== 'none' ? `color:${n.color}` : ''].filter(Boolean).join(',');
    return `[id:${n.id}] "${n.title}" (${n.folder || 'Personal'}${chkMeta}${flags ? `, ${flags}` : ''}${snippet ? `: "${snippet}"` : ''})`;
  });

  const catSummary = [
    `Tasks: ${S.catNames('tasks').join(', ') || 'Personal'}`,
    `Habits: ${S.catNames('habits').join(', ') || 'Health'}`,
    `Learning: ${S.catNames('learning').join(', ') || 'Engineering, Personal'}`,
    `Goals: ${S.catNames('goals').join(', ') || 'Personal, Finance'}`,
    `Notes: ${S.catNames('notes').join(', ') || 'Personal'}`,
    `Expense: ${S.catNames('fin-expense').join(', ') || 'Food, Groceries'}`,
  ].join(' | ');

  const focusParts = [
    miraFocus.courseTitle ? `course="${miraFocus.courseTitle}"` : '',
    miraFocus.lessonTitle ? `lesson="${miraFocus.lessonTitle}"` : '',
    miraFocus.topicTitle ? `topic="${miraFocus.topicTitle}"` : '',
    miraFocus.noteTitle ? `note="${miraFocus.noteTitle}"` : '',
    miraFocus.taskTitle ? `task="${miraFocus.taskTitle}"` : '',
    miraFocus.goalTitle ? `goal="${miraFocus.goalTitle}"` : '',
  ].filter(Boolean);

  const studyTotal = S.studyMinutes();
  const tasksDone = (S.db.tasks || []).filter((t) => t.status === 'done').length;

  const lines = [
    `Today: ${today} (${new Date().toLocaleDateString('en-IN', { weekday: 'long' })}), Tomorrow: ${tomorrow}, Time: ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.`,
    `User: ${(S.db.profile?.name || 'friend').split(' ')[0]} (theme:${S.db.profile?.theme || 'light'}, budget:${S.db.profile?.monthlyBudget || 0}).`,
    focusParts.length ? `Active conversation focus: ${focusParts.join(', ')}.` : '',
    `Open tasks (${S.openTasks().length}, ${tasksDone} completed): ${openTasks.length ? openTasks.join('; ') : 'none'}.`,
    recentDoneTasks.length ? `Recently completed tasks: ${recentDoneTasks.join('; ')}.` : '',
    `Habits (${(S.db.habits || []).length}): ${habits.length ? habits.join('; ') : 'none'}.`,
    `Learning courses (${(S.db.courses || []).length}, ${studyTotal}m study total): ${learning.length ? learning.join('; ') : 'none'}.`,
    `Upcoming calendar events: ${upcomingEvents.length ? upcomingEvents.join('; ') : 'none'}.`,
    `Goals (${(S.db.goals || []).length}): ${goals.length ? goals.join('; ') : 'none'}.`,
    `Notes (${notes.length}): ${notes.length ? notes.join('; ') : 'none'}.`,
    `Categories: ${catSummary}.`,
  ].filter(Boolean);

  if (includeSensitive) {
    const monthSum = S.financeRange(`${today.slice(0, 7)}-01`, today);
    const recentTx = (S.db.transactions || []).slice(0, 5).map((t) =>
      `${t.type === 'income' ? '+' : '-'}₹${t.amount} ${t.note || t.category} (${t.date})`
    );
    lines.push(`This month finance (permitted): income ₹${monthSum.income}, expense ₹${monthSum.expense}, net ₹${monthSum.net}.${recentTx.length ? ` Recent: ${recentTx.join('; ')}.` : ''}`);
    const latestPeriod = (S.db.periods || [])[0];
    if (latestPeriod) {
      lines.push(`Latest period record (permitted): start ${latestPeriod.start}${latestPeriod.end ? ` to ${latestPeriod.end}` : ''}, flow ${latestPeriod.flow || 'medium'}.`);
    }
  } else {
    lines.push('Finance & period personal records stay private on-device unless the user permits sharing.');
  }
  return lines.join('\n');
}

/**
 * Checks S.db for duplicate or conflicting records before creating a new one.
 * Returns null for finance transactions (legitimate identical entries allowed)
 * or when forceCreate is true or no conflict exists.
 */
export function findDuplicateMatch(action) {
  if (!action || !action.intent) return null;
  const s = action.slots || {};
  if (s.forceCreate) return null;

  // Finance exception: never restrict duplicate financial transactions
  if (action.intent === 'finance.add' || action.intent === 'finance.income') {
    return null;
  }

  switch (action.intent) {
    case 'goal.create': {
      const title = (s.title || '').trim();
      if (!title) return null;
      let best = null;
      for (const g of (S.db.goals || [])) {
        const score = similarityScore(title, g.title);
        if (score >= 0.48 && (!best || score > best.score)) {
          best = { record: g, score };
        }
      }
      if (!best) return null;
      const g = best.record;
      return {
        kind: 'goal',
        id: g.id,
        route: '#/goals',
        reason: best.score >= 0.85 ? 'exact_or_close_goal' : 'similar_goal',
        title: g.title,
        category: g.category || 'Personal',
        dateLabel: g.deadline ? S.fmtDate(g.deadline) : 'No deadline',
        status: S.goalDone(g) ? 'Completed' : 'Active',
        progress: `${g.current || 0} / ${g.target || 100} ${g.unit || ''} (${S.goalProgress(g)}%)`.trim(),
        proposedChange: s.target ? `Update target to ${s.target} ${s.unit || g.unit || ''}`.trim() : `Update existing goal`,
        updateAction: {
          intent: 'goal.update',
          slots: {
            id: g.id,
            title: g.title,
            ...(s.target ? { target: Number(s.target) } : {}),
            ...(s.deadline ? { deadline: s.deadline } : {}),
            ...(s.current !== undefined ? { current: Number(s.current) } : {}),
          },
        },
      };
    }

    case 'habit.create': {
      const name = (s.name || s.title || '').trim();
      if (!name) return null;
      let best = null;
      for (const h of (S.db.habits || [])) {
        const score = similarityScore(name, h.name);
        if (score >= 0.5 && (!best || score > best.score)) {
          best = { record: h, score };
        }
      }
      if (!best) return null;
      const h = best.record;
      const today = S.todayISO();
      return {
        kind: 'habit',
        id: h.id,
        route: '#/habits',
        reason: 'similar_habit',
        title: h.name,
        category: h.category || 'Health',
        dateLabel: `${h.target || 7}× per week`,
        status: S.habitDone(h, today) ? 'Done today' : 'Pending today',
        progress: `${S.habitStreak(h)} day streak · ${S.habitRate(h, 30)}% (30d)`,
        proposedChange: s.target && Number(s.target) !== Number(h.target)
          ? `Change target from ${h.target || 7}× to ${s.target}×/week`
          : `Rename or update target (${name})`,
        updateAction: {
          intent: 'habit.edit',
          slots: {
            id: h.id,
            name: h.name,
            newName: name !== h.name ? name : undefined,
            target: s.target ? Number(s.target) : h.target,
          },
        },
      };
    }

    case 'task.create': {
      const title = (s.title || '').trim();
      if (!title) return null;
      let best = null;
      for (const t of (S.db.tasks || [])) {
        const score = similarityScore(title, t.title);
        if (score >= 0.58 && (!best || score > best.score)) {
          best = { record: t, score };
        }
      }
      if (!best) return null;
      const t = best.record;
      return {
        kind: 'task',
        id: t.id,
        route: '#/tasks',
        reason: 'similar_task',
        title: t.title,
        category: t.project || 'Personal',
        dateLabel: t.due ? S.fmtDate(t.due) : 'No due date',
        status: t.status === 'done' ? 'Completed' : `Open (${t.priority || 'medium'})`,
        progress: t.status === 'done' ? '100%' : (t.status || 'todo'),
        proposedChange: s.due && s.due !== t.due
          ? `Update due date to ${S.fmtDate(s.due)}`
          : `Update existing task`,
        updateAction: {
          intent: 'task.update',
          slots: {
            id: t.id,
            title: t.title,
            ...(s.due ? { due: s.due } : {}),
            ...(s.priority ? { priority: s.priority } : {}),
            ...(s.project ? { project: s.project } : {}),
            ...(t.status === 'done' ? { status: 'todo' } : {}),
          },
        },
      };
    }

    case 'calendar.create': {
      const title = (s.title || '').trim();
      const date = s.date || S.todayISO();
      const start = s.start || s.time || '10:00';
      const [hh, mm] = start.split(':').map(Number);
      const end = s.end || `${String(Math.min(23, (Number.isFinite(hh) ? hh : 10) + 1)).padStart(2, '0')}:${String(Number.isFinite(mm) ? mm : 0).padStart(2, '0')}`;
      const sameDay = (S.db.events || []).filter((e) => e.date === date);

      let matched = null;
      let reason = '';
      for (const e of sameDay) {
        if (similarityScore(title, e.title) >= 0.58) {
          matched = e;
          reason = 'duplicate_event';
          break;
        }
      }
      if (!matched) {
        for (const e of sameDay) {
          if (eventsOverlap(start, end, e.start, e.end)) {
            matched = e;
            reason = 'overlapping_schedule';
            break;
          }
        }
      }
      if (!matched) return null;
      return {
        kind: 'event',
        id: matched.id,
        route: '#/calendar',
        reason,
        title: matched.title,
        category: matched.type || 'personal',
        dateLabel: `${S.fmtDate(matched.date)} · ${matched.start || 'All day'}${matched.end ? `–${matched.end}` : ''}`,
        status: reason === 'overlapping_schedule' ? 'Time conflict' : 'Already scheduled',
        progress: 'Scheduled',
        proposedChange: reason === 'overlapping_schedule'
          ? `Replace with “${title}” at ${start}, or keep both`
          : `Update “${matched.title}” to ${start}`,
        updateAction: {
          intent: 'calendar.update',
          slots: {
            id: matched.id,
            title: title || matched.title,
            date,
            start,
            type: s.type || matched.type,
          },
        },
      };
    }

    case 'note.create': {
      const title = (s.title || '').trim();
      const content = (s.content || '').trim();
      if (!title && !content) return null;
      let best = null;
      for (const n of (S.db.notes || []).filter((x) => !x.archived)) {
        const titleScore = title ? similarityScore(title, n.title) : 0;
        const bodyText = S.stripHtml(n.body || '');
        const bodyScore = content && bodyText ? similarityScore(content.slice(0, 80), bodyText.slice(0, 120)) * 0.8 : 0;
        const score = Math.max(titleScore, bodyScore);
        if (score >= 0.48 && (!best || score > best.score)) {
          best = { record: n, score };
        }
      }
      if (!best) return null;
      const n = best.record;
      return {
        kind: 'note',
        id: n.id,
        route: '#/notes',
        reason: 'similar_note',
        title: n.title,
        category: n.folder || 'Personal',
        dateLabel: n.updatedAt ? S.fmtDate(n.updatedAt) : S.fmtDate(n.date),
        status: 'Existing note',
        progress: S.stripHtml(n.body || '').trim().slice(0, 48) || 'Empty note',
        proposedChange: content ? `Append “${content.slice(0, 45)}”` : `Open or update “${n.title}”`,
        updateLabel: 'Append to note',
        updateAction: {
          intent: 'note.append',
          slots: {
            id: n.id,
            title: n.title,
            noteHint: n.title,
            content: content || title,
          },
        },
      };
    }

    case 'learning.create': {
      const title = (s.title || s.topic || '').trim();
      if (!title) return null;
      let best = null;
      for (const c of (S.db.courses || [])) {
        const score = similarityScore(title, c.title);
        if (score >= 0.5 && (!best || score > best.score)) best = { record: c, score };
      }
      if (!best) return null;
      const c = best.record;
      return {
        kind: 'learning',
        id: c.id,
        route: '#/learning',
        reason: 'similar_course',
        title: c.title,
        category: c.platform || 'Learning',
        dateLabel: c.category || 'Course',
        status: S.courseProgress(c) >= 100 ? 'Completed' : 'In progress',
        progress: `${c.done || 0} / ${c.total || 0} ${c.unit || 'lessons'} (${S.courseProgress(c)}%)`,
        proposedChange: s.total ? `Update course target to ${s.total}` : 'Update existing course',
        updateAction: {
          intent: 'learning.update',
          slots: {
            id: c.id,
            title: c.title,
            ...(s.total ? { total: Number(s.total) } : {}),
            ...(s.platform ? { platform: s.platform } : {}),
          },
        },
      };
    }

    case 'period.log': {
      const date = s.date || S.todayISO();
      const existing = (S.db.periods || []).find((p) => {
        if (p.start === date) return true;
        const diff = Math.abs(S.diffDays(p.start, date));
        return diff <= 4;
      });
      if (!existing) return null;
      return {
        kind: 'period',
        id: existing.id,
        route: '#/period',
        reason: 'overlapping_period',
        title: `Period starting ${S.fmtDate(existing.start)}`,
        category: 'Period tracker',
        dateLabel: S.fmtDate(existing.start),
        status: `Flow: ${existing.flow || 'medium'}`,
        progress: existing.end ? `Ended ${S.fmtDate(existing.end)}` : 'Active log',
        proposedChange: `Update record to ${S.fmtDate(date)} (${s.flow || existing.flow || 'medium'})`,
        updateAction: {
          intent: 'period.log',
          slots: {
            id: existing.id,
            date,
            flow: s.flow || existing.flow || 'medium',
            forceCreate: true,
          },
        },
      };
    }

    case 'category.create': {
      const mod = s.module || 'tasks';
      const name = (s.name || '').trim();
      if (!name) return null;
      const existing = S.catList(mod, true).find((c) => c.name.toLowerCase() === name.toLowerCase());
      if (!existing) return null;
      return {
        kind: 'category',
        id: existing.id,
        route: '#/settings',
        reason: 'duplicate_category',
        title: existing.name,
        category: mod,
        dateLabel: existing.archived ? 'Archived' : 'Active',
        status: 'Existing category',
        progress: 'Already configured',
        proposedChange: existing.archived ? 'Restore archived category' : 'Category already exists',
        updateAction: {
          intent: 'category.create',
          slots: { module: mod, name: existing.name, id: existing.id },
        },
      };
    }

    default:
      return null;
  }
}

export function buildDuplicatePreview(action, match) {
  const titleMap = {
    goal: 'Similar goal already exists',
    habit: 'Similar habit already tracked',
    task: 'Similar task already exists',
    event: match.reason === 'overlapping_schedule' ? 'Schedule overlap detected' : 'Similar event already scheduled',
    note: 'Matching note found',
    learning: 'Similar course already exists',
    period: 'Existing period record nearby',
    category: 'Category already exists',
  };
  return {
    title: titleMap[match.kind] || 'Matching record found',
    isDuplicate: true,
    match,
    lines: [
      ['Existing', match.title],
      ['Category', match.category],
      ['Date / Target', match.dateLabel],
      ['Status', match.status],
      ['Progress', match.progress],
      ['Proposed', match.proposedChange],
    ],
    actions: {
      updateLabel: match.updateLabel || 'Update existing',
      createLabel: match.kind === 'category' ? null : (match.reason === 'overlapping_schedule' ? 'Schedule anyway' : 'Create separate'),
      viewLabel: 'View existing',
    },
  };
}

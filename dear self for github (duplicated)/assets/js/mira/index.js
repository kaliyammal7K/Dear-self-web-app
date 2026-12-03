/* ============================================================
   Mira — assistant controller (Static GitHub Pages edition)
   Wires speech input, local parser, deterministic bulk syllabus
   importer, conversation history, and real Dear Self actions.
   ============================================================ */
import * as S from '../store.js';
import { suggestEventEmoji } from '../calemoji.js';
import { parse, EXAMPLES, cleanPhrase } from './parser.js';
import { handle, undoLast } from './actions.js';
import { createSpeech, recognitionSupported, synthesisSupported, embeddedRuntime } from './speech.js';
import { mountMira } from './ui.js';
import {
  getSettings, pushHistory, saveSettings, clearHistory, startNewChatSession,
  migrateLegacySessions, getActiveSession, updateSessionState, selectChatSession,
  renameChatSession, deleteChatSession, addMemory,
} from './config.js';
import { askMiraAI, OFFLINE_BACKEND_MSG } from './ai.js';
import { findDuplicateMatch, buildDuplicatePreview, getMiraFocus, setMiraFocus, clearMiraFocus } from './records.js';
import { parseBulkSyllabus, planBulkImport, countCurriculumItems, buildTreePreviewHtml } from './curriculum.js';

let ui = null;
let speech = null;
let settings = null;
let awaiting = null;
let pendingApply = null;
let pendingAction = null;
let lastDuplicate = null;
let confirmInFlight = false;
let activeAbort = null;
let busy = false;
let mounted = false;
let voiceSession = false;

const CONFIRM_RE = /^(?:(?:yes|yeah|yep|yup|ok|okay|sure|fine|alright|confirm|confirmed|go ahead|save(?: it)?|do it|add it|please|seri|sari|aama|aamam|panniko|pannu|add panniko|add pannu|save panniko|save pannu|சரி|ஆமா|ஆம்|சேமி)(?:[\s,]+(?:please|sure|go ahead|save it|do it|add it|panniko|pannu|mira|da|ma))*)[\s.!]*$/i;
const CREATE_CONFIRM_RE = /^(?:(?:yes|yeah|yep|yup|ok|okay|sure|please|then|go ahead|seri|sari)[,\s]+)*(?:create(?:\s+(?:one|it|a\s+new\s+course|new\s+course|course(?:\s*(?:&|and)\s*import)?|and\s+import))?|import\s+it)[\s.!]*$/i;
const CANCEL_RE = /^(?:(?:no|nope|nah|cancel|stop|never mind|forget it|don't save|dont save|don't|dont|venda|venam|vena|vendam|வேண்டாம்)(?:[\s,]+(?:thanks|thank you|please|save it|mira))*)[\s.!]*$/i;

const log = (...args) => console.info('[Mira]', ...args);
const recLang = () => (settings?.lang === 'tanglish' ? 'en-IN' : settings?.lang || 'en-IN');

function speakReply(text) {
  if (!text || !settings.speak || settings.muted) return;
  if (!synthesisSupported) return;
  if (speech.mode === 'wake') speech.stopWake();
  speech.speak(text, {
    lang: recLang(),
    ttsProvider: 'browser',
    voice: settings.voice,
    rate: settings.rate,
    pitch: settings.pitch,
    volume: settings.volume,
  });
}

function say(text, opts = {}) {
  ui.setReply(text, opts);
  pushHistory('mira', text);
  ui.appendChat('mira', text, opts);
  speakReply(text);
}

function footText() {
  if (!settings.enabled) return 'Mira is turned off in Settings';
  if (settings.muted) return 'Microphone muted';
  if (!recognitionSupported) return 'Static mode · local commands & syllabus import';
  if (settings.wake) return 'Listening for “Hey Mira” · this tab only';
  return 'Static mode · local commands & syllabus import';
}

function updateMicChip() {
  if (settings.muted) ui.setMic(false, 'Mic muted');
  else if (!recognitionSupported) ui.setMic(false, 'Mic unavailable');
  else if (speech.mode === 'wake') ui.setMic(true, 'Wake word on');
  else if (speech.mode === 'command') ui.setMic(true, 'Mic on');
  else ui.setMic(false, 'Mic off');
}

function syncWake() {
  settings = getSettings();
  ui.root.classList.toggle('mira-off', !settings.enabled);
  ui.setMuted(settings.muted);
  ui.setFoot(footText());
  updateMicChip();
  if (!mounted) return;
  speech.stopWake();
  const canListen = settings.enabled && settings.wake && !settings.muted && recognitionSupported && !embeddedRuntime && !speech.isBlocked();
  const hiddenOk = document.visibilityState === 'visible' || settings.background;
  if (canListen && hiddenOk) {
    const ok = speech.startWake(recLang());
    if (!ok) ui.setFoot('Wake word could not start · tap to use the mic');
  }
  updateMicChip();
}

async function applyPending() {
  if (!pendingApply || confirmInFlight) return null;
  confirmInFlight = true;
  const fn = pendingApply;
  pendingApply = null;
  ui.setPreview(null);
  ui.setState('processing');
  try {
    return await fn();
  } finally {
    confirmInFlight = false;
  }
}

function mergeAnswer(parsed, text) {
  const slot = awaiting?.slot;
  const value = String(text || '').trim();
  const slots = { ...awaiting.parsed.slots };
  if (slot === 'amount' || slot === 'value' || slot === 'minutes') {
    const amount = Number((value.match(/\d+(?:\.\d+)?/) || [])[0]);
    if (!Number.isFinite(amount)) return { status: 'ask', slot, question: value ? 'Sorry — what number should I use?' : 'What number should I use?' };
    slots[slot === 'value' ? 'value' : slot] = amount;
    if (slot === 'amount') {
      slots.amount = amount;
      if (parsed.slots?.date) slots.date = parsed.slots.date;
    }
  } else if (slot === 'item') {
    slots.item = cleanPhrase(value) || value;
    slots.noteHint = slots.noteHint || '';
  } else if (slot === 'query') {
    slots.query = cleanPhrase(value) || value;
  } else if (slot === 'content') {
    slots.content = value;
  } else if (slot === 'name') {
    slots.name = value;
  } else {
    slots.title = value;
  }
  return handle({ ...awaiting.parsed, slots });
}

async function handleResult(res, opts = {}) {
  if (!res) { ui.setState('idle'); return res; }
  if (res.status === 'done') {
    ui.setState('idle');
    say(res.message, { error: res.ok === false, undoable: !!res.undoable });
    if (res.navigate) {
      setTimeout(() => {
        if (location.hash !== res.navigate) location.hash = res.navigate;
      }, 160);
    }
    if (res.record && res.record.kind === 'event' && res.record.date) {
      const evDate = res.record.date;
      setTimeout(async () => {
        try {
          const calView = await import('../views/calendar.js');
          calView.focusDate(evDate);
          document.dispatchEvent(new CustomEvent('lt:rerender'));
        } catch {}
      }, 180);
    }
    if (res.record && res.record.kind === 'note' && res.record.id) {
      const noteId = res.record.id;
      setTimeout(async () => {
        try {
          const notesView = await import('../views/notes.js');
          notesView.openNoteModal(noteId);
        } catch (err) {
          console.warn('[Mira] could not open note editor', err);
        }
      }, 340);
    }
  } else if (res.status === 'confirm') {
    pendingApply = res.apply;
    ui.setPreview(res.preview, async () => {
      const applied = await applyPending();
      if (!applied) return;
      await handleResult(applied, opts);
      finishTurn(opts);
    });
    ui.setState('confirm');
    say('Here’s what I’ll save. Confirm when it looks right.');
  } else if (res.status === 'ask') {
    awaiting = { parsed: res.parsed || awaiting?.parsed, slot: res.slot };
    ui.setState('idle');
    say(res.question);
  } else {
    ui.setState('error');
    say(res.message || 'I could not complete that.', { error: true });
  }
  return res;
}

function finishTurn(opts = {}) {
  if (opts.voice && voiceSession && ui.isOpen() && !settings.muted && !pendingApply) {
    if (!settings.speak || !synthesisSupported) {
      setTimeout(() => {
        if (voiceSession && ui.isOpen() && !settings.muted && !busy && !pendingApply) startMic();
      }, 450);
    }
    updateMicChip();
    return;
  }
  if (opts.voice || settings.wake) {
    setTimeout(() => {
      if (settings.enabled && settings.wake && !settings.muted) syncWake();
    }, 1100);
  }
  updateMicChip();
}

function prettyDate(iso) {
  const d = iso || S.todayISO();
  const label = S.fmtDate(d, { day: 'numeric', month: 'long' });
  return d === S.todayISO() ? `Today, ${label}` : label;
}

function formatActionPreview(action) {
  const s = action?.slots || {};
  switch (action?.intent) {
    case 'finance.add':
      return { title: 'Record expense', lines: [['Amount', `₹${s.amount || 0}`], ['For', s.description || 'Expense'], ['Date', prettyDate(s.date)]] };
    case 'finance.income':
      return { title: 'Record income', lines: [['Amount', `₹${s.amount || 0}`], ['Source', s.description || 'Income'], ['Date', prettyDate(s.date)]] };
    case 'task.create':
      return { title: 'Add task', lines: [['Task', s.title || '—'], ['Due', prettyDate(s.due)], ['Priority', s.priority || 'medium']] };
    case 'complete':
      return { title: 'Mark as completed', lines: [['Item', s.title || s.name || '—'], ['Change', 'Open → Completed']] };
    case 'calendar.create': {
      const em = s.emoji !== undefined ? s.emoji : suggestEventEmoji(s.title, s.type || 'personal');
      return { title: 'Schedule event', lines: [['Event', `${em ? `${em} ` : ''}${s.title || '—'}`], ['Date', prettyDate(s.date)], ['Time', s.start || s.time || 'All day']] };
    }
    case 'learning.curriculum.bulkCreateAndImport': {
      const counts = s.counts || countCurriculumItems(s.lessons || []);
      const statusLabel = s.status === 'complete' ? 'Completed' : s.status === 'paused' ? 'Paused' : 'In progress';
      const lines = [
        ['Action', 'Create new course'],
        ['Course name', s.courseTitle || '—'],
        ['Category', s.category || 'Engineering'],
        ['Learning type', s.learningType || 'Self-study'],
        ['Status', statusLabel],
        ['Total lessons', String(counts.lessons ?? 0)],
        ['Total topics', String(counts.topics ?? 0)],
        ['Total subtopics', String(counts.subtopics ?? 0)],
        ['Excluded lines', `${s.excludedCount ?? 0} instruction/metadata`],
      ];
      if (s.ambiguousItems?.length) lines.push(['Ambiguous items', `${s.ambiguousItems.length} flagged for review`]);
      return {
        title: 'Create course & import curriculum',
        lines,
        treeHtml: buildTreePreviewHtml(s.lessons || [], s.ambiguousItems || []),
        actions: { updateLabel: 'Create course & import' },
      };
    }
    case 'learning.curriculum.bulkImport': {
      const ex = s.expected || {};
      const lines = [
        ['Course', s.courseTitle || '—'],
        ['Lessons to add', String(ex.lessonsToAdd ?? 0)],
        ['Topics to add', String(ex.topicsToAdd ?? 0)],
        ['Subtopics to add', String(ex.subtopicsToAdd ?? 0)],
        ['Existing matches', String(ex.existingMatches ?? 0)],
        ['Duplicates skipped', String(ex.duplicatesSkipped ?? 0)],
        ['Excluded lines', `${s.excludedCount ?? 0} instruction/metadata`],
      ];
      if (s.ambiguousItems?.length) lines.push(['Ambiguous items', `${s.ambiguousItems.length} flagged for review`]);
      return {
        title: 'Import course curriculum',
        lines,
        treeHtml: buildTreePreviewHtml(s.lessons || [], s.ambiguousItems || []),
        actions: { updateLabel: 'Confirm Import' },
      };
    }
    default:
      return {
        title: 'Confirm change',
        lines: [['Item', s.title || s.name || s.description || 'Workspace update'], ['Date', prettyDate(s.date || s.due)]],
      };
  }
}

function persistSessionRuntime() {
  const active = getActiveSession();
  if (!active) return;
  updateSessionState(active.id, {
    focus: getMiraFocus(),
    pendingAction: pendingAction || null,
    awaiting: awaiting ? { type: awaiting.type, lessons: awaiting.lessons, meta: awaiting.meta, slot: awaiting.slot, parsed: awaiting.parsed } : null,
  });
}

function restorePendingPreview(action, opts = {}) {
  if (!action || !action.intent) {
    ui.setPreview(null);
    return;
  }
  const previewCard = formatActionPreview(action);
  ui.setPreview(previewCard, async () => {
    if (confirmInFlight || !pendingAction) return;
    confirmInFlight = true;
    const toRun = pendingAction;
    pendingAction = null;
    lastDuplicate = null;
    ui.setPreview(null);
    persistSessionRuntime();
    try {
      const out = await executeConfirmedAction(toRun);
      if (out?.status === 'error') {
        pendingAction = toRun;
        persistSessionRuntime();
      }
      await handleResult(out, opts);
      finishTurn(opts);
    } finally {
      confirmInFlight = false;
    }
  });
  ui.setState('confirm');
}

function loadSessionIntoUI(session) {
  clearMiraFocus();
  if (session?.focus) setMiraFocus(session.focus);
  pendingAction = session?.pendingAction || null;
  awaiting = session?.awaiting || null;
  pendingApply = null;
  lastDuplicate = null;
  ui.clearReply();
  ui.renderHistory(session?.messages || [], { title: session?.title || 'New conversation' });
  const s = getSettings();
  ui.renderSessions({ sessions: s.sessions, activeSessionId: session?.id || null });
  if (pendingAction) {
    restorePendingPreview(pendingAction, {});
  } else {
    ui.setPreview(null);
    ui.setState('idle');
  }
}

function resolveBulkTargetCourse(query, allowFocusFallback = true) {
  const courses = S.db.courses || [];
  const q = String(query || '').toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (q) {
    const exact = courses.find((c) => c.title.toLowerCase().trim() === q);
    if (exact) return exact;
    const incl = courses.find((c) => {
      const ct = c.title.toLowerCase().trim();
      return ct && (q.includes(ct) || ct.includes(q));
    });
    if (incl) return incl;
  }
  if (!allowFocusFallback) return null;
  const focusId = getMiraFocus().courseId;
  return focusId ? courses.find((c) => c.id === focusId) || null : null;
}

function extractBulkCourseName(raw) {
  const text = String(raw || '').trim();
  const quoted = text.match(/["“']([^"”'\n]{2,80})["”']/);
  if (quoted) return quoted[1].trim();
  const intoMatch = text.match(/\b(?:into|to)\s+(?:my\s+|the\s+)?(?:existing\s+)?(?:course\s+(?:named|called)\s+)?([a-z0-9\u0B80-\u0BFF _-]{2,80}?)(?:\s+course)?[.!?]*$/i);
  if (intoMatch) return intoMatch[1].trim();
  let s = text
    .replace(/^(?:hey\s+mira[,\s]*)?(?:please\s+)?(?:ok(?:ay)?|yes|sure|then|so)[,\s]+/i, '')
    .replace(/^(?:create|make|start|add|open|use|import\s+(?:it\s+)?(?:into|to|for))\s+(?:a\s+)?(?:new\s+)?(?:course\s+)?(?:called|named|titled)?\s*/i, '')
    .replace(/\s+(?:and|then)\s+(?:import|add|load|put|save)\b[\s\S]*$/i, '')
    .replace(/\s+(?:with|using)\s+(?:the|this|that|my)\s+(?:complete\s+)?(?:syllabus|curriculum)\b[\s\S]*$/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
  return s || text.replace(/[.!?]+$/, '').trim();
}

function recoverSyllabusFromHistory() {
  const hist = Array.isArray(settings?.history) ? settings.history : [];
  for (let i = hist.length - 1; i >= 0; i--) {
    const m = hist[i];
    if (m?.role === 'user' && m.text) {
      const parsed = parseBulkSyllabus(m.text);
      if (parsed && parsed.lessons?.length) return parsed;
    }
  }
  const sessions = Array.isArray(settings?.sessions) ? settings.sessions : [];
  for (let i = sessions.length - 1; i >= 0; i--) {
    const msgs = Array.isArray(sessions[i]?.messages) ? sessions[i].messages : [];
    for (let j = msgs.length - 1; j >= 0; j--) {
      const m = msgs[j];
      if (m?.role === 'user' && m.text) {
        const parsed = parseBulkSyllabus(m.text);
        if (parsed && parsed.lessons?.length) return parsed;
      }
    }
  }
  return null;
}

function showBulkImportPreview(course, lessons, opts, meta = {}) {
  const plan = planBulkImport(course, lessons);
  const counts = countCurriculumItems(lessons);
  pendingAction = {
    intent: 'learning.curriculum.bulkImport',
    slots: {
      courseId: course.id,
      courseTitle: course.title,
      lessons,
      expected: plan,
      excludedCount: meta.excludedCount || 0,
      ambiguousItems: meta.ambiguousItems || [],
    },
  };
  const previewCard = formatActionPreview(pendingAction);
  ui.setPreview(previewCard, async () => {
    if (confirmInFlight || !pendingAction) return;
    confirmInFlight = true;
    const toRun = pendingAction;
    pendingAction = null;
    lastDuplicate = null;
    ui.setPreview(null);
    try {
      const out = await executeConfirmedAction(toRun);
      if (out?.status === 'error') {
        pendingAction = toRun;
      }
      await handleResult(out, opts);
      finishTurn(opts);
    } finally {
      confirmInFlight = false;
    }
  });
  const replyMsg = `Ready to import ${counts.lessons} lesson${counts.lessons === 1 ? '' : 's'}, ${counts.topics} topic${counts.topics === 1 ? '' : 's'}, and ${counts.subtopics} subtopic${counts.subtopics === 1 ? '' : 's'} into **${course.title}** (${plan.duplicatesSkipped} duplicate${plan.duplicatesSkipped === 1 ? '' : 's'} skipped). Click **Confirm Import** to save.`;
  ui.setState('confirm');
  say(replyMsg);
  return { status: 'confirm', message: replyMsg };
}

function showBulkCreateAndImportPreview(courseTitle, lessons, opts, meta = {}) {
  const counts = countCurriculumItems(lessons);
  const cats = S.catNames('learning');
  const m = meta.metadata || {};
  const category = (m.category && cats.includes(m.category))
    ? m.category
    : (cats.find((c) => courseTitle.toLowerCase().includes(c.toLowerCase())) || cats[0] || 'Engineering');
  pendingAction = {
    intent: 'learning.curriculum.bulkCreateAndImport',
    slots: {
      courseTitle: courseTitle.trim(),
      category,
      provider: m.provider || '',
      learningType: m.learningType || 'Self-study',
      status: m.status || 'active',
      description: m.description || '',
      notes: m.notes || '',
      lessons,
      counts,
      excludedCount: meta.excludedCount || 0,
      ambiguousItems: meta.ambiguousItems || [],
    },
  };
  const previewCard = formatActionPreview(pendingAction);
  ui.setPreview(previewCard, async () => {
    if (confirmInFlight || !pendingAction) return;
    confirmInFlight = true;
    const toRun = pendingAction;
    pendingAction = null;
    lastDuplicate = null;
    ui.setPreview(null);
    try {
      const out = await executeConfirmedAction(toRun);
      if (out?.status === 'error') {
        pendingAction = toRun;
      }
      await handleResult(out, opts);
      finishTurn(opts);
    } finally {
      confirmInFlight = false;
    }
  });
  const replyMsg = `I couldn't find a course named '${courseTitle.trim()}'. Would you like me to create it and import your complete curriculum?`;
  ui.setState('confirm');
  say(replyMsg);
  return { status: 'confirm', message: replyMsg };
}

async function executeConfirmedAction(action) {
  if (!action || !action.intent) return { status: 'done', message: 'Nothing to save.' };
  if (action.intent === 'memory.save') {
    addMemory(action.slots?.fact);
    return { status: 'done', message: `Got it, I'll remember that.` };
  }
  if (action.intent === 'undo.last') {
    const u = undoLast();
    return { status: u.ok ? 'done' : 'error', message: u.message };
  }
  const prevConfirm = S.db.profile?.mira?.confirmSensitive;
  if (S.db.profile?.mira) S.db.profile.mira.confirmSensitive = false;
  try {
    const out = await handle(action);
    if (S.getSaveStatus().state === 'error') {
      return { status: 'error', ok: false, message: `Could not save to local storage (${S.getSaveStatus().error || 'storage error'}). Nothing was lost, please try again or export a backup.` };
    }
    document.dispatchEvent(new CustomEvent('lt:rerender'));
    return out;
  } finally {
    if (S.db.profile?.mira) S.db.profile.mira.confirmSensitive = prevConfirm;
  }
}

async function runCommand(text, opts = {}) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  if (!settings.enabled) {
    ui.setReply('Mira is turned off. Enable it in Settings → Mira.', { error: true });
    return null;
  }
  if (busy) return null;
  busy = true;
  if (opts.voice) voiceSession = true;
  ui.open();
  if (!opts.voice) ui.showChat(true);
  speech.stopSpeaking();
  ui.clearPermission();
  ui.setState('processing');
  if (!opts.retry) {
    pushHistory('user', raw);
    ui.appendChat('user', raw);
  }
  settings = getSettings();

  try {
    const parsed = parse(raw, { lang: settings.lang });
    let res = null;

    const isBulkCreateConfirm = pendingAction?.intent === 'learning.curriculum.bulkCreateAndImport' && CREATE_CONFIRM_RE.test(raw);
    if ((pendingAction || pendingApply) && (CONFIRM_RE.test(raw) || isBulkCreateConfirm)) {
      if (pendingApply) {
        res = await applyPending();
        pendingAction = null;
        lastDuplicate = null;
      } else {
        const toRun = pendingAction;
        pendingAction = null;
        lastDuplicate = null;
        ui.setPreview(null);
        res = await executeConfirmedAction(toRun);
      }
      await handleResult(res, opts);
      if (!opts.keepAwake) finishTurn(opts);
      return res;
    }
    if ((pendingAction || pendingApply) && CANCEL_RE.test(raw)) {
      pendingAction = null;
      pendingApply = null;
      lastDuplicate = null;
      ui.setPreview(null);
      res = { status: 'done', message: "Okay, I won't save that." };
      await handleResult(res, opts);
      if (!opts.keepAwake) finishTurn(opts);
      return res;
    }

    ui.setPreview(null);

    if (awaiting && CANCEL_RE.test(raw)) {
      awaiting = null;
      ui.setState('idle');
      say('Okay, cancelled.');
      return { status: 'done', message: 'Okay, cancelled.' };
    }
    if (awaiting && awaiting.type !== 'bulk-curriculum-course' && parsed.intent !== 'unknown' && parsed.intent !== 'none' && parsed.intent !== 'greeting' && parsed.intent !== awaiting.parsed.intent) {
      awaiting = null;
    }

    if (awaiting) {
      if (awaiting.type === 'bulk-curriculum-course') {
        const lessons = awaiting.lessons;
        const meta = awaiting.meta || {};
        const targetName = extractBulkCourseName(raw);
        const course = resolveBulkTargetCourse(targetName, false);
        awaiting = null;
        if (!course) {
          res = showBulkCreateAndImportPreview(targetName, lessons, opts, meta);
          if (!opts.keepAwake) finishTurn(opts);
          return res;
        }
        res = showBulkImportPreview(course, lessons, opts, meta);
        if (!opts.keepAwake) finishTurn(opts);
        return res;
      }
      res = await mergeAnswer(parsed, raw);
      if (res && res.status !== 'ask') awaiting = null;
      else if (res && res.status === 'ask') awaiting = { ...awaiting, slot: res.slot };
      if (!res) awaiting = null;
    } else {
      const bulk = parseBulkSyllabus(raw);
      if (bulk) {
        const counts = countCurriculumItems(bulk.lessons);
        const meta = {
          metadata: bulk.metadata || {},
          excludedCount: bulk.excludedCount || 0,
          ambiguousItems: bulk.ambiguousItems || [],
        };
        const target = resolveBulkTargetCourse(bulk.courseQuery || raw.split('\n')[0], !bulk.courseQuery);
        if (!target) {
          if (bulk.courseQuery) {
            res = showBulkCreateAndImportPreview(bulk.courseQuery, bulk.lessons, opts, meta);
            if (!opts.keepAwake) finishTurn(opts);
            return res;
          }
          awaiting = { type: 'bulk-curriculum-course', lessons: bulk.lessons, meta, parsed: { intent: 'learning.curriculum.bulkImport' } };
          const askMsg = `I parsed ${counts.lessons} lessons, ${counts.topics} topics, and ${counts.subtopics} subtopics. Which course should I import them into?`;
          ui.setState('idle');
          say(askMsg);
          if (!opts.keepAwake) finishTurn(opts);
          return { status: 'ask', message: askMsg };
        }
        res = showBulkImportPreview(target, bulk.lessons, opts, meta);
        if (!opts.keepAwake) finishTurn(opts);
        return res;
      }
      if (/\b(?:import|recover|add)\b[\s\S]*\b(?:syllabus|curriculum)\b/i.test(raw)) {
        const recovered = recoverSyllabusFromHistory();
        if (recovered) {
          const targetName = extractBulkCourseName(raw);
          const target = resolveBulkTargetCourse(targetName || recovered.courseQuery, true);
          if (target) {
            res = showBulkImportPreview(target, recovered.lessons, opts);
            if (!opts.keepAwake) finishTurn(opts);
            return res;
          }
          if (targetName) {
            res = showBulkCreateAndImportPreview(targetName, recovered.lessons, opts);
            if (!opts.keepAwake) finishTurn(opts);
            return res;
          }
        }
      }

      if (parsed && parsed.intent && !['none', 'unknown'].includes(parsed.intent)) {
        res = await handle(parsed);
      } else {
        const aiRes = await askMiraAI({ text: raw });
        ui.setFoot(OFFLINE_BACKEND_MSG);
        const errReply = aiRes.error || OFFLINE_BACKEND_MSG;
        ui.setState('idle');
        say(errReply);
        if (!opts.keepAwake) finishTurn(opts);
        return { status: 'done', message: errReply };
      }
    }

    if (res && res.status !== 'ask' && res.status !== 'confirm') awaiting = null;
    await handleResult(res, opts);
    if (!opts.keepAwake) finishTurn(opts);
    return res;
  } catch (err) {
    console.error('[Mira] action failed', err);
    ui.setState('error');
    say('Something went wrong while processing that.', { error: true });
    return null;
  } finally {
    activeAbort = null;
    busy = false;
    persistSessionRuntime();
    updateMicChip();
  }
}

async function startMic() {
  settings = getSettings();
  if (embeddedRuntime) {
    ui.open();
    ui.setTranscript('', true);
    ui.setPermission(`This in-app preview (Electron) blocks microphone access and cannot reach a speech service. Open ${location.origin} in Chrome or Edge for voice; typing works here.`);
    ui.setState('error', 'Voice needs Chrome or Edge');
    ui.setMic(false, 'Mic blocked');
    ui.setFoot('Embedded preview · open in Chrome or Edge for voice');
    return;
  }
  if (speech.mode === 'command') {
    speech.abort();
    ui.stopWave();
    ui.setTranscript('', true);
    ui.setState('idle');
    updateMicChip();
    return;
  }
  if (speech.isBlocked()) speech.reset();
  if (!settings.enabled) {
    ui.setReply('Mira is turned off. Turn it on in Settings → Mira.', { error: true });
    return;
  }
  if (settings.muted) {
    ui.setReply('The microphone is muted. Use the mute button to unmute, or type below.');
    return;
  }
  if (!recognitionSupported) {
    ui.setPermission('This browser has no speech recognition. Try Chrome or Edge on desktop — or type your command below.');
    ui.setMic(false, 'Mic unavailable');
    ui.setState('error', 'Speech input is unavailable here');
    return;
  }

  ui.open();
  ui.clearReply();
  ui.clearPermission();
  ui.setTranscript('', true);
  ui.setPreview(null);
  speech.stopSpeaking();
  awaiting = null;

  let micStream = null;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-media-devices');
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      ui.setPermission('Microphone permission is blocked. Allow microphone access in your browser site settings, then tap the orb again.');
      ui.setMic(false, 'Mic blocked');
      ui.setState('error', 'Microphone blocked');
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      ui.setPermission('No microphone was found on this device. Connect a microphone or type your command below.');
      ui.setMic(false, 'No microphone');
      ui.setState('error', 'No microphone found');
    } else if (name === 'NotReadableError' || name === 'TrackStartError') {
      ui.setPermission('Your microphone is in use by another app or unavailable. Close the other app and try again.');
      ui.setMic(false, 'Mic busy');
      ui.setState('error', 'Microphone unavailable');
    } else {
      ui.setPermission('Could not access the microphone. Check browser permissions or type your command below.');
      ui.setMic(false, 'Mic unavailable');
      ui.setState('error', 'Microphone unavailable');
    }
    return;
  }

  ui.setState('listening');
  ui.setMic(true, 'Mic on');
  await ui.startWave(micStream);
  const started = speech.listenOnce(recLang());
  if (!started) {
    ui.stopWave();
    ui.setState('error', 'Could not start speech recognition');
    updateMicChip();
  }
}

export function initMira() {
  if (mounted) return window.Mira;
  mounted = true;
  settings = migrateLegacySessions();

  ui = mountMira({
    onOpen: () => {
      const active = getActiveSession();
      loadSessionIntoUI(active);
      ui.showChat(true);
    },
    onMic: () => startMic(),
    onSend: (text) => runCommand(text),
    onConfirm: async () => {
      const applied = await applyPending();
      if (applied) await handleResult(applied, {});
    },
    onCancel: () => {
      pendingApply = null;
      pendingAction = null;
      persistSessionRuntime();
      ui.setReply('Okay, nothing was saved.');
      updateMicChip();
    },
    onNewChat: () => {
      persistSessionRuntime();
      pendingApply = null;
      pendingAction = null;
      lastDuplicate = null;
      awaiting = null;
      clearMiraFocus();
      startNewChatSession();
      loadSessionIntoUI(null);
      ui.showChat(true);
      ui.setState('idle', 'New chat');
    },
    onSelectSession: (id) => {
      persistSessionRuntime();
      const chosen = selectChatSession(id);
      if (chosen) {
        loadSessionIntoUI(chosen);
        ui.showChat(true);
      }
    },
    onRenameSession: (id, newTitle) => {
      renameChatSession(id, newTitle);
      const active = getActiveSession();
      ui.renderHistory(active?.messages || [], { title: active?.title || 'New conversation' });
      ui.renderSessions({ sessions: getSettings().sessions, activeSessionId: active?.id || null });
    },
    onDeleteSession: (id) => {
      deleteChatSession(id);
      loadSessionIntoUI(getActiveSession());
    },
    onClearChat: () => {
      if (!window.confirm('Clear the active Mira conversation? Your personal memories and other chat sessions will be kept.')) return;
      pendingApply = null;
      pendingAction = null;
      lastDuplicate = null;
      awaiting = null;
      clearMiraFocus();
      clearHistory();
      loadSessionIntoUI(getActiveSession());
      ui.setState('idle', 'History cleared');
    },
    onStop: () => {
      if (activeAbort) activeAbort.abort();
      speech.stopSpeaking();
      voiceSession = false;
      busy = false;
      ui.setState('idle', 'Stopped');
    },
    onRetry: (retryPrompt) => {
      if (retryPrompt) runCommand(retryPrompt, { retry: true });
    },
    onUndo: () => {
      const res = undoLast();
      ui.setReply(res.message, { error: !res.ok });
      if (res.ok) pushHistory('mira', res.message);
      updateMicChip();
    },
    onMute: () => {
      settings = getSettings();
      const next = !settings.muted;
      S.db.profile.mira = { ...settings, muted: next };
      S.save('mira-mute');
      settings = getSettings();
      if (next) {
        voiceSession = false;
        speech.stopSpeaking();
        speech.abort();
      }
      syncWake();
      ui.setReply(next ? 'Microphone muted. Tap mute again to resume.' : 'Microphone ready. Tap the orb and speak.');
    },
    onFixMic: async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        ui.clearPermission();
        ui.setState('idle', 'Microphone allowed');
        startMic();
      } catch (e) {
        ui.setPermission('Microphone permission was denied. Enable it in the browser’s site settings, then try again.');
      }
    },
    onClose: () => {
      voiceSession = false;
      speech.abort();
      pendingApply = null;
      ui.setPreview(null);
      if (settings.enabled && settings.wake && !settings.muted) setTimeout(syncWake, 400);
      else updateMicChip();
    },
    onMinimize: () => {},
  });

  speech = createSpeech({
    onWake: (rest) => {
      ui.open();
      if (rest && rest.replace(/[^a-z]/gi, '').length > 2) runCommand(rest, { voice: true });
      else {
        ui.setState('listening');
        ui.setMic(true, 'Mic on');
        speech.listenOnce(recLang());
      }
    },
    onInterim: (text) => {
      ui.setTranscript(text, false);
    },
    onFinal: (text) => {
      ui.setTranscript('', true);
      runCommand(text, { voice: true });
    },
    onError: (kind, message) => {
      voiceSession = false;
      ui.stopWave();
      ui.setTranscript('', true);
      if (kind === 'network') {
        ui.setPermission('The speech service could not be reached. Open this site in Chrome or Edge for voice; typing works offline.');
        ui.setMic(false, 'Speech offline');
        ui.setState('error', 'Speech service unreachable');
        ui.setFoot('Speech offline · typing still works');
        return;
      }
      if (kind === 'permission') {
        ui.setPermission('Microphone permission is blocked. Allow it in the site settings, then tap the orb again. Typing still works.');
        ui.setMic(false, 'Mic blocked');
        ui.setState('error', 'Microphone blocked');
        ui.setFoot('Microphone blocked · tap to type');
        return;
      }
      if (kind === 'paused') {
        ui.setState('idle');
        ui.setReply(message);
        ui.setFoot('Wake word paused · tap the orb to resume');
        ui.setMic(false, 'Mic off');
        return;
      }
      if (kind === 'unsupported') {
        ui.setPermission(message);
        ui.setState('error', 'Speech input unavailable');
        ui.setFoot('Keyboard only in this browser');
        return;
      }
      if (kind === 'no-speech') {
        ui.setState('idle');
        ui.setReply('I didn’t catch that. Tap the orb and try again.');
        updateMicChip();
        return;
      }
      ui.setState('error', message || 'Microphone stopped');
      ui.setReply(message || 'Microphone stopped.', { error: true });
      updateMicChip();
    },
    onState: () => updateMicChip(),
    onSpeaking: (on) => {
      if (on && ui.getState() !== 'listening' && ui.getState() !== 'processing' && ui.getState() !== 'confirm') ui.setState('speaking');
      if (!on && ui.getState() === 'speaking') {
        ui.setState('idle');
        if (voiceSession && ui.isOpen() && !settings.muted && !busy && !pendingApply) {
          setTimeout(() => {
            if (voiceSession && ui.isOpen() && !settings.muted && !busy && !pendingApply) startMic();
          }, 350);
        }
      }
    },
    onTtsFallback: (msg) => {
      ui.setFoot(`Browser voice fallback (${msg})`);
    },
  });

  document.addEventListener('mira:settings', () => {
    settings = getSettings();
    syncWake();
  });
  document.addEventListener('mira:sessions', () => {
    const s = getSettings();
    ui.renderSessions({ sessions: s.sessions, activeSessionId: s.activeSessionId });
  });

  document.addEventListener('visibilitychange', () => {
    if (!settings.background) syncWake();
  });

  loadSessionIntoUI(getActiveSession());
  ui.setMuted(settings.muted);
  ui.setFoot(embeddedRuntime ? 'Embedded preview · open in Chrome or Edge for voice' : footText());
  if (embeddedRuntime) ui.setMic(false, 'Mic blocked');
  ui.root.classList.toggle('mira-off', !settings.enabled);

  if (synthesisSupported) {
    try { window.speechSynthesis.getVoices(); } catch (e) {}
  }

  window.Mira = {
    open: () => ui.open({ focus: false }),
    close: () => ui.close(),
    listen: startMic,
    run: (text) => runCommand(text),
    confirm: async () => {
      const applied = await applyPending();
      if (applied) await handleResult(applied, {});
      return applied;
    },
    cancel: () => {
      pendingApply = null;
      ui.setPreview(null);
      ui.setState('idle', 'Cancelled');
    },
    undo: undoLast,
    settings: getSettings,
    state: () => ({ ui: ui.getState(), speech: speech.mode, next: awaiting?.slot || null, pendingConfirm: !!pendingApply }),
    examples: EXAMPLES,
    supported: { recognition: recognitionSupported, synthesis: synthesisSupported },
  };

  log('mounted (static mode)', { recognitionSupported, synthesisSupported });
  return window.Mira;
}

export default initMira;

/* ============================================================
   Mira — assistant controller
   Wires speech input, the local parser, real Dear Self actions
   and the overlay UI together. One overlay, mounted once.
   ============================================================ */
import * as S from '../store.js';
import { suggestEventEmoji } from '../calemoji.js';
import { parse, detectLanguage, extractAmount, EXAMPLES, cleanPhrase } from './parser.js';
import { handle, undoLast } from './actions.js';
import { createSpeech, recognitionSupported, synthesisSupported, embeddedRuntime } from './speech.js';
import { mountMira } from './ui.js';
import {
  getSettings, pushHistory, saveSettings, clearHistory, startNewChatSession,
  migrateLegacySessions, getActiveSession, updateSessionState, selectChatSession,
  renameChatSession, deleteChatSession, addMemory,
} from './config.js';
import { askMiraAI, checkAIStatus } from './ai.js';
import { findDuplicateMatch, buildDuplicatePreview, getMiraFocus, setMiraFocus, clearMiraFocus } from './records.js';
import { parseBulkSyllabus, planBulkImport, countCurriculumItems, buildTreePreviewHtml } from './curriculum.js';

let ui = null;
let speech = null;
let settings = null;
let awaiting = null;      // { parsed, slot } → next utterance fills one slot
let pendingApply = null;  // sensitive action waiting for Confirm
let pendingAction = null; // proposed AI write action awaiting Confirm/Cancel/Edit
let lastDuplicate = null; // most recent duplicate match for conversational follow-ups
let confirmInFlight = false; // prevents double-click / duplicate submission
let activeAbort = null;   // AbortController for in-flight AI request
let busy = false;
let mounted = false;
let voiceSession = false; // continuous voice conversation active
let aiOnline = null;      // null = unknown, true/false after check

const SENSITIVE_QUERY_RE = /\b(spend|spent|spending|expense|income|salary|money|budget|rupees?|rs\.?|period|cycle|cramp|flow|ovulation|fertile)\b/i;
const CONFIRM_RE = /^(?:(?:yes|yeah|yep|yup|ok|okay|sure|fine|alright|confirm|confirmed|go ahead|save(?: it)?|do it|add it|please|seri|sari|aama|aamam|panniko|pannu|add panniko|add pannu|save panniko|save pannu|சரி|ஆமா|ஆம்|சேமி)(?:[\s,]+(?:please|sure|go ahead|save it|do it|add it|panniko|pannu|mira|da|ma))*)[\s.!]*$/i;
const CREATE_CONFIRM_RE = /^(?:(?:yes|yeah|yep|yup|ok|okay|sure|please|then|go ahead|seri|sari)[,\s]+)*(?:create(?:\s+(?:one|it|a\s+new\s+course|new\s+course|course(?:\s*(?:&|and)\s*import)?|and\s+import))?|import\s+it)[\s.!]*$/i;
const CANCEL_RE = /^(?:(?:no|nope|nah|cancel|stop|never mind|forget it|don't save|dont save|don't|dont|venda|venam|vena|vendam|வேண்டாம்)(?:[\s,]+(?:thanks|thank you|please|save it|mira))*)[\s.!]*$/i;

const log = (...args) => console.info('[Mira]', ...args);

/** Tanglish is recognised with Indian English; the browser has no "tanglish" locale. */
const recLang = () => (settings?.lang === 'tanglish' ? 'en-IN' : settings?.lang || 'en-IN');

/* ---------------- replies ---------------- */
function speakReply(text) {
  if (!text || !settings.speak || settings.muted) return;
  if (settings.ttsProvider !== 'elevenlabs' && !synthesisSupported) return;
  // Wake listening pauses while Mira talks so it does not hear itself.
  if (speech.mode === 'wake') speech.stopWake();
  speech.speak(text, {
    lang: recLang(),
    ttsProvider: settings.ttsProvider || 'elevenlabs',
    elevenVoiceId: settings.elevenVoiceId || 'cgSgspJ2msm6clMCkdW9',
    elevenModel: settings.elevenModel || 'eleven_v3_conversational',
    stability: settings.stability ?? 0.40,
    similarityBoost: settings.similarityBoost ?? 0.75,
    style: settings.style ?? 0.15,
    speakerBoost: settings.speakerBoost !== false,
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

/* ---------------- wake handling ---------------- */
function footText() {
  if (!settings.enabled) return 'Mira is turned off in Settings';
  if (settings.muted) return 'Microphone muted';
  if (!recognitionSupported) return 'Keyboard only in this browser';
  if (settings.wake) return 'Listening for “Hey Mira” · this tab only';
  return 'Hey Mira is off · tap the orb to speak';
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

/* ---------------- confirm / slot filling ---------------- */
function autoConfirmSensitive() {
  return settings.confirmSensitive === false;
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

/** Fill the missing slot from a follow-up utterance. */
function mergeAnswer(parsed, text) {
  const slot = awaiting?.slot;
  const value = String(text || '').trim();
  const slots = { ...awaiting.parsed.slots };
  if (slot === 'amount' || slot === 'value' || slot === 'minutes') {
    const amount = extractAmount(value) ?? Number((value.match(/\d+(?:\.\d+)?/) || [])[0]);
    if (!Number.isFinite(amount)) return { status: 'ask', slot, question: value ? 'Sorry — what number should I use?' : 'What number should I use?' };
    slots[slot === 'value' ? 'value' : slot] = amount;
    if (slot === 'amount') {
      slots.amount = amount;
      if (!slots.description) {
        // The follow-up often names the thing: “300 for groceries today”.
        const desc = value
          .replace(/\d+(?:\.\d+)?/g, ' ')
          .replace(/\b(rupees?|rs\.?|inr|for|on|today|yesterday|tomorrow|spend|spent|expense|paid|add)\b/gi, ' ')
          .replace(/[^a-z ]+/gi, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (desc) slots.description = desc;
      }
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

/* ---------------- result handling ---------------- */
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
    // Notes open in the real editor modal, not just the Notes list.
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
    // Continuous voice conversation: wait until speech synthesis finishes, or start soon if silent.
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

const VOICE_NAME_TO_ID = {
  jessica: 'cgSgspJ2msm6clMCkdW9',
  bella: 'hpp4J3VqNfWAUOO0d1Us',
  lily: 'pFZP5JQG7iQjIQuC4Bku',
  sarah: 'EXAVITQu4vr4xnSDxMaL',
  alice: 'Xb7hH8MSUJpSbSDYk0k2',
  laura: 'FGY2WhTYpPnrIDTdsKH5',
  matilda: 'XrExE9yKIg1WjnnlVkGX',
};

function sanitizeMiraSettingsPatch(s = {}) {
  const patch = {};
  if (s.ttsProvider === 'elevenlabs' || s.ttsProvider === 'browser') patch.ttsProvider = s.ttsProvider;
  if (['eleven_v3_conversational', 'eleven_v4_turbo', 'eleven_v3', 'eleven_v4', 'eleven_multilingual_v2'].includes(s.elevenModel)) patch.elevenModel = s.elevenModel;
  if (typeof s.elevenVoiceId === 'string' && s.elevenVoiceId.trim()) {
    const v = s.elevenVoiceId.trim();
    const mapped = VOICE_NAME_TO_ID[v.toLowerCase()];
    if (mapped) patch.elevenVoiceId = mapped;
    else if (/^[a-zA-Z0-9]{10,40}$/.test(v)) patch.elevenVoiceId = v;
  }
  if (Number.isFinite(Number(s.rate))) patch.rate = Math.min(1.2, Math.max(0.7, Number(s.rate)));
  if (Number.isFinite(Number(s.stability))) patch.stability = Math.min(0.95, Math.max(0.15, Number(s.stability)));
  if (Number.isFinite(Number(s.similarityBoost))) patch.similarityBoost = Math.min(1, Math.max(0, Number(s.similarityBoost)));
  if (Number.isFinite(Number(s.style))) patch.style = Math.min(0.75, Math.max(0, Number(s.style)));
  if (typeof s.speakerBoost === 'boolean') patch.speakerBoost = s.speakerBoost;
  if (typeof s.speak === 'boolean') patch.speak = s.speak;
  if (typeof s.wake === 'boolean') patch.wake = s.wake;
  if (typeof s.background === 'boolean') patch.background = s.background;
  if (['en-IN', 'ta-IN', 'tanglish'].includes(s.lang)) patch.lang = s.lang;
  return patch;
}

function formatActionPreview(action) {
  const s = action?.slots || {};
  switch (action?.intent) {
    case 'mira.settings.update': {
      const p = sanitizeMiraSettingsPatch(s);
      const lines = [];
      if (p.ttsProvider) lines.push(['Voice provider', p.ttsProvider === 'elevenlabs' ? 'ElevenLabs' : 'Browser']);
      if (p.elevenModel) lines.push(['Voice model', p.elevenModel]);
      if (p.elevenVoiceId) {
        const name = Object.entries(VOICE_NAME_TO_ID).find(([, id]) => id === p.elevenVoiceId)?.[0];
        lines.push(['Female voice', name ? name[0].toUpperCase() + name.slice(1) : p.elevenVoiceId]);
      }
      if (p.rate !== undefined) lines.push(['Speaking speed', `${p.rate.toFixed(2)}×`]);
      if (p.stability !== undefined) lines.push(['Stability', p.stability.toFixed(2)]);
      if (p.similarityBoost !== undefined) lines.push(['Similarity boost', p.similarityBoost.toFixed(2)]);
      if (p.style !== undefined) lines.push(['Style', p.style.toFixed(2)]);
      if (p.speakerBoost !== undefined) lines.push(['Speaker boost', p.speakerBoost ? 'On' : 'Off']);
      if (p.speak !== undefined) lines.push(['Voice responses', p.speak ? 'On' : 'Off']);
      if (p.wake !== undefined) lines.push(['Wake word', p.wake ? 'On' : 'Off']);
      if (p.background !== undefined) lines.push(['Background listening', p.background ? 'On' : 'Off']);
      if (p.lang) lines.push(['Language', p.lang === 'ta-IN' ? 'Tamil' : p.lang === 'tanglish' ? 'Tanglish' : 'English']);
      return { title: 'Update Mira settings', lines: lines.length ? lines : [['Settings', 'Apply requested preferences']] };
    }
    case 'finance.add':
      return { title: 'Record expense', lines: [['Amount', `₹${s.amount || 0}`], ['For', s.description || 'Expense'], ['Date', prettyDate(s.date)]] };
    case 'finance.income':
      return { title: 'Record income', lines: [['Amount', `₹${s.amount || 0}`], ['Source', s.description || 'Income'], ['Date', prettyDate(s.date)]] };
    case 'task.create':
      return { title: 'Add task', lines: [['Task', s.title || '—'], ['Due', prettyDate(s.due)], ['Priority', s.priority || 'medium']] };
    case 'complete':
      return { title: 'Mark as completed', lines: [['Item', s.title || s.name || '—'], ['Change', 'Open → Completed']] };
    case 'task.reopen':
      return { title: 'Reopen task', lines: [['Task', s.title || s.target || '—'], ['Change', 'Completed → Open']] };
    case 'task.update':
      return { title: 'Update task', lines: [['Task', s.title || s.target || '—'], ['Details', [s.newTitle, s.status, s.priority, s.due ? prettyDate(s.due) : ''].filter(Boolean).join(' · ') || 'Update fields']] };
    case 'task.delete':
      return { title: 'Delete task', lines: [['Task', s.title || s.target || '—'], ['Action', 'Remove from task list']] };
    case 'calendar.create': {
      const em = s.emoji !== undefined ? s.emoji : suggestEventEmoji(s.title, s.type || 'personal');
      return { title: 'Schedule event', lines: [['Event', `${em ? `${em} ` : ''}${s.title || '—'}`], ['Date', prettyDate(s.date)], ['Time', s.start || s.time || 'All day']] };
    }
    case 'calendar.update': {
      const em = s.emoji !== undefined ? s.emoji : suggestEventEmoji(s.title, s.type || 'personal');
      return { title: 'Update event', lines: [['Event', `${em ? `${em} ` : ''}${s.title || '—'}`], ['Date', prettyDate(s.date)], ['Time', s.start || s.time || 'All day']] };
    }
    case 'learning.create':
      return { title: 'Add learning course', lines: [['Course', s.title || '—'], ['Platform', s.platform || 'Self-study'], ['Curriculum', Array.isArray(s.lessons) && s.lessons.length ? `${s.lessons.length} lessons` : 'Empty (add lessons anytime)']] };
    case 'learning.update':
      return { title: 'Update learning course', lines: [['Course', s.title || '—'], ['Progress', s.done !== undefined ? `${s.done} done` : `Target ${s.total || '—'}`]] };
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
    case 'learning.curriculum.add':
      return { title: 'Add curriculum items', lines: [['Course', s.courseTitle || s.title || 'Current course'], ['Target', s.topicTitle || s.lessonTitle || 'Course lessons'], ['Items', Array.isArray(s.lessons) ? `${s.lessons.length} lessons` : Array.isArray(s.items) ? s.items.slice(0, 3).join(', ') : '—']] };
    case 'learning.curriculum.toggle':
      return { title: s.done === false ? 'Undo topic completion' : 'Complete curriculum item', lines: [['Item', s.itemTitle || s.topic || '—'], ...(s.courseTitle ? [['Course', s.courseTitle]] : []), ['Status', s.done === false ? 'Pending' : 'Completed']] };
    case 'learning.curriculum.edit':
      return { title: 'Rename curriculum item', lines: [['Item', s.itemTitle || '—'], ['New name', s.newTitle || '—']] };
    case 'learning.curriculum.delete':
      return { title: 'Delete curriculum item', lines: [['Item', s.itemTitle || '—']] };
    case 'learning.curriculum.reorder':
      return { title: 'Reorder curriculum item', lines: [['Item', s.itemTitle || '—'], ['Move', s.position ? `Position ${s.position}` : (s.direction || 'up')]] };
    case 'note.create':
      return { title: 'Save note', lines: [['Title', s.title || 'Quick note'], ...(Array.isArray(s.checklist) && s.checklist.length ? [['Checklist', `${s.checklist.length} items`]] : [['Preview', String(s.content || '').slice(0, 60) || '—']])] };
    case 'note.append':
      return { title: 'Add to note', lines: [['Note', s.title || 'Current note'], ['Add', String(s.content || '').slice(0, 60) || '—']] };
    case 'note.update':
      return { title: 'Update note', lines: [['Note', s.title || s.newTitle || 'Current note'], ['Changes', [s.color ? `color: ${s.color}` : '', s.pinned !== undefined ? (s.pinned ? 'pin' : 'unpin') : '', s.archived !== undefined ? (s.archived ? 'archive' : 'unarchive') : '', s.content ? 'edit content' : ''].filter(Boolean).join(', ') || 'Update properties']] };
    case 'note.check':
      return { title: 'Add checklist item', lines: [['Note', s.noteHint || 'Shopping'], ['Items', Array.isArray(s.items) ? s.items.join(', ') : (s.item || '—')]] };
    case 'note.checkDone':
      return { title: s.done === false ? 'Uncheck item' : 'Complete checklist item', lines: [['Item', s.item || '—'], ['Status', s.done === false ? 'Pending' : 'Done']] };
    case 'note.checkEdit':
      return { title: s.remove ? 'Remove checklist item' : 'Edit checklist item', lines: [['Item', s.item || '—'], ...(s.newItem ? [['New text', s.newItem]] : [])] };
    case 'note.delete':
      return { title: 'Delete note', lines: [['Note', s.title || '—']] };
    case 'calendar.delete':
      return { title: 'Delete event', lines: [['Event', s.title || '—']] };
    case 'goal.delete':
      return { title: 'Delete goal', lines: [['Goal', s.title || '—']] };
    case 'finance.update':
      return { title: 'Update transaction', lines: [['Target', s.target || '—'], ...(s.amount ? [['Amount', `₹${s.amount}`]] : [])] };
    case 'finance.delete':
      return { title: 'Delete transaction', lines: [['Target', s.target || '—']] };
    case 'finance.budget.set':
      return { title: 'Set monthly budget', lines: [['Budget', `₹${s.amount || 0}`]] };
    case 'period.delete':
      return { title: 'Delete period log', lines: [['Date', s.date ? prettyDate(s.date) : 'Latest']] };
    case 'settings.update':
      return { title: 'Update preferences', lines: [['Changes', [s.theme ? `Theme: ${s.theme}` : '', s.monthlyBudget !== undefined ? `Budget: ₹${s.monthlyBudget}` : ''].filter(Boolean).join(' · ') || 'Preferences']] };
    case 'category.create':
      return { title: 'Add category', lines: [['Module', s.module || 'tasks'], ['Category', s.name || '—']] };
    case 'habit.create':
      return { title: 'Create habit', lines: [['Habit', s.name || '—'], ['Target', `${s.target || 7}× per week`]] };
    case 'habit.done':
      return { title: 'Mark habit as completed', lines: [['Habit', s.name || s.target || '—'], ['Date', prettyDate(s.date)], ['Change', 'Pending → Completed']] };
    case 'habit.undone':
      return { title: 'Mark habit as incomplete', lines: [['Habit', s.name || s.target || '—'], ['Date', prettyDate(s.date)], ['Change', 'Completed → Pending']] };
    case 'habit.edit':
      return { title: 'Update habit', lines: [['Habit', s.name || s.target || '—'], ['Update', [s.newName ? `Rename to ${s.newName}` : '', s.target ? `${s.target}×/week` : ''].filter(Boolean).join(' · ') || 'Update settings']] };
    case 'habit.delete':
      return { title: 'Delete habit', lines: [['Habit', s.name || s.target || '—'], ['Action', 'Remove habit permanently']] };
    case 'learning.session':
      return { title: 'Log study session', lines: [['Topic', s.topic || 'Study'], ['Duration', `${s.minutes || 30} minutes`], ['Date', prettyDate(s.date)]] };
    case 'goal.create':
      return { title: 'Create goal', lines: [['Goal', s.title || '—'], ['Target', `${s.target || 100} ${s.unit || ''}`.trim()]] };
    case 'goal.update':
      return { title: 'Update goal progress', lines: [['Goal', s.title || s.target || '—'], ['New progress', String(s.current ?? '—')]] };
    case 'period.log':
      return { title: 'Log period', lines: [['Date', prettyDate(s.date)], ['Flow', s.flow || 'Medium']] };
    case 'period.symptom':
      return { title: 'Log symptom & mood', lines: [['Date', prettyDate(s.date)], ['Details', [s.symptom, s.mood, s.energy ? `Energy ${s.energy}/5` : ''].filter(Boolean).join(' · ') || 'Check-in']] };
    case 'undo.last':
      return { title: 'Undo last action', lines: [['Action', 'Revert your most recent saved change']] };
    case 'memory.save':
      return { title: 'Remember preference', lines: [['Memory', s.fact || '—']] };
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
  if (action.intent === 'mira.settings.update') {
    const patch = sanitizeMiraSettingsPatch(action.slots);
    if (!Object.keys(patch).length) return { status: 'done', message: 'No supported settings changes were found.' };
    saveSettings(patch, 'mira-self-config');
    settings = getSettings();
    syncWake();
    document.dispatchEvent(new CustomEvent('lt:rerender'));
    return { status: 'done', message: 'Done! Updated my settings and applied them right away.' };
  }
  if (action.intent === 'memory.save') {
    addMemory(action.slots?.fact);
    return { status: 'done', message: `Got it, I'll remember that.` };
  }
  if (action.intent === 'undo.last') {
    const u = undoLast();
    return { status: u.ok ? 'done' : 'error', message: u.message };
  }
  // Bypass confirmSensitive inside handle() because user just explicitly confirmed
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

/* ---------------- main pipeline ---------------- */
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
  const priorHistory = opts.retry ? settings.history.slice(0, -1) : settings.history.slice(0, -1);

  try {
    let parsed = parse(raw, { lang: settings.lang });
    let res = null;

    // 1. Handle verbal confirmation or cancellation of a pending proposed action (no AI roundtrip needed)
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
      // Ask permission before sending sensitive finance/period context to the AI provider
      const wantsSensitiveContext = SENSITIVE_QUERY_RE.test(raw) && !settings.shareSensitiveAI && !pendingAction && parsed.intent === 'none';
      if (wantsSensitiveContext) {
        const permPreview = {
          title: 'Share sensitive context with AI?',
          lines: [
            ['Privacy', 'Finance & period summaries stay on-device unless you allow sharing.'],
            ['Action', 'Allow once or enable for AI replies'],
          ],
        };
        pendingApply = async () => {
          saveSettings({ shareSensitiveAI: true });
          settings = getSettings();
          const retry = await askMiraAI({ text: raw, history: priorHistory, settings, includeSensitive: true });
          if (retry.ok) return { status: 'done', message: retry.reply };
          return { status: 'done', message: 'AI is currently unavailable. Try asking for a local summary like "how much did I spend this month".' };
        };
        ui.setPreview(permPreview, async () => {
          const applied = await applyPending();
          if (applied) await handleResult(applied, opts);
          finishTurn(opts);
        });
        ui.setState('confirm');
        say('Before I share your finance or period details with the AI service, would you like to allow that?');
        return { status: 'confirm' };
      }

      activeAbort = new AbortController();
      const aiRes = await askMiraAI({
        text: raw,
        history: priorHistory,
        settings,
        includeSensitive: !!settings.shareSensitiveAI,
        pendingAction,
        lastDuplicate,
        signal: activeAbort.signal,
      });
      activeAbort = null;

      if (aiRes.aborted) {
        ui.setState('idle', 'Stopped');
        return null;
      }

      if (aiRes.ok) {
        aiOnline = true;
        ui.setFoot(footText());

        // Fallback: if AI asked for confirmation in prose without emitting <action>, preserve parsed write intent
        if (!aiRes.readAction && !aiRes.proposedAction && parsed?.intent && !['none', 'unknown', 'greeting'].includes(parsed.intent)
          && /\b(shall i|would you like me to|want me to|should i|confirm|add it|save it|schedule it)\b/i.test(aiRes.reply || '')) {
          aiRes.proposedAction = { intent: parsed.intent, slots: parsed.slots || {} };
        }

        if (aiRes.readAction && aiRes.readAction.intent) {
          if (aiRes.readAction.intent === 'mira.settings.read') {
            const cur = getSettings();
            const vName = Object.entries(VOICE_NAME_TO_ID).find(([, id]) => id === cur.elevenVoiceId)?.[0] || 'Jessica';
            const summary = `Here are my current settings: Voice provider is ${cur.ttsProvider || 'elevenlabs'}, model is ${cur.elevenModel || 'eleven_v3_conversational'}, voice is ${vName[0].toUpperCase() + vName.slice(1)}, speed ${Number(cur.rate || 0.95).toFixed(2)}×, stability ${Number(cur.stability ?? 0.4).toFixed(2)}, similarity ${Number(cur.similarityBoost ?? 0.75).toFixed(2)}, style ${Number(cur.style ?? 0.15).toFixed(2)}, voice responses ${cur.speak !== false ? 'On' : 'Off'}, wake word ${cur.wake ? 'On' : 'Off'}.`;
            res = { status: 'done', message: aiRes.reply || summary };
          } else if (aiRes.readAction.intent === 'navigate' && aiRes.readAction.slots?.route) {
            res = { status: 'done', message: aiRes.reply || 'Opening that for you.', navigate: aiRes.action?.slots?.route || aiRes.readAction.slots.route };
          } else {
            const readRes = await handle(aiRes.readAction);
            res = { status: 'done', message: readRes?.message || aiRes.reply, navigate: readRes?.navigate };
          }
        } else if (aiRes.proposedAction && aiRes.proposedAction.intent) {
          const dupMatch = findDuplicateMatch(aiRes.proposedAction);
          if (dupMatch) {
            lastDuplicate = dupMatch;
            pendingAction = dupMatch.updateAction;
            const dupPreview = buildDuplicatePreview(aiRes.proposedAction, dupMatch);
            pendingApply = async () => {
              const toRun = dupMatch.updateAction;
              pendingAction = null;
              lastDuplicate = null;
              return await executeConfirmedAction(toRun);
            };
            const onCreateSeparate = async () => {
              if (confirmInFlight) return;
              confirmInFlight = true;
              pendingApply = null;
              pendingAction = null;
              lastDuplicate = null;
              ui.setPreview(null);
              ui.setState('processing');
              try {
                const sepAction = { ...aiRes.proposedAction, slots: { ...(aiRes.proposedAction.slots || {}), forceCreate: true } };
                const applied = await executeConfirmedAction(sepAction);
                if (applied) await handleResult(applied, opts);
                finishTurn(opts);
              } finally {
                confirmInFlight = false;
              }
            };
            const onViewExisting = async () => {
              if (dupMatch.route && location.hash !== dupMatch.route) location.hash = dupMatch.route;
              if (dupMatch.kind === 'note' && dupMatch.id) {
                setTimeout(async () => {
                  try {
                    const notesView = await import('../views/notes.js');
                    notesView.openNoteModal(dupMatch.id);
                  } catch {}
                }, 260);
              }
            };
            ui.setPreview(dupPreview, async () => {
              const applied = await applyPending();
              if (applied) await handleResult(applied, opts);
              finishTurn(opts);
            }, { onCreateSeparate, onViewExisting });
            ui.setState('confirm');
            const fallbackMsg = `I found an existing ${dupMatch.kind} (“${dupMatch.title}”). Would you like me to update it instead, or create a separate one?`;
            say(aiRes.reply || fallbackMsg);
            return { status: 'confirm', message: aiRes.reply || fallbackMsg };
          }

          // No duplicate: propose action with normal Confirm/Cancel preview
          lastDuplicate = null;
          pendingAction = aiRes.proposedAction;
          const previewData = formatActionPreview(pendingAction);
          pendingApply = async () => {
            const toRun = pendingAction;
            pendingAction = null;
            return await executeConfirmedAction(toRun);
          };
          ui.setPreview(previewData, async () => {
            const applied = await applyPending();
            if (applied) await handleResult(applied, opts);
            finishTurn(opts);
          });
          ui.setState('confirm');
          say(aiRes.reply || `Would you like me to save this?`);
          return { status: 'confirm', message: aiRes.reply };
        } else {
          pendingAction = null;
          lastDuplicate = null;
          res = { status: 'done', message: aiRes.reply };
        }
      } else {
        aiOnline = false;
        const errMsg = aiRes.error || 'Could not reach NVIDIA AI service.';
        ui.setFoot(`AI unavailable · ${errMsg}`);
        // Preserve pendingAction & conversation context; offer Retry without duplicating
        const errReply = `I couldn't reach my AI service right now (${errMsg}). Your request is still saved here — click **Retry** to try again.`;
        ui.setState('error');
        ui.setReply(errReply, { error: true });
        ui.appendChat('mira', errReply, { error: true, retryPrompt: raw });
        if (!opts.keepAwake) finishTurn(opts);
        return { status: 'error', message: errReply };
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

/* ---------------- microphone ---------------- */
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
  if (speech.isBlocked()) speech.reset(); // one explicit retry per tap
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

/* ---------------- mount ---------------- */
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
        ui.setPermission('The speech service could not be reached. Chrome and Edge send recognition audio to their free speech service, so it needs a working connection. If you are in the in-app preview, open this URL in Chrome or Edge instead.');
        ui.setMic(false, 'Speech offline');
        ui.setState('error', 'Speech service unreachable');
        ui.setFoot('Speech offline · open in Chrome or Edge · typing still works');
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

  /* settings changed in the Settings tab */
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

  // Keep the browser's available voices fresh (they load asynchronously).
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

  log('mounted', { recognitionSupported, synthesisSupported });
  return window.Mira;
}

export default initMira;

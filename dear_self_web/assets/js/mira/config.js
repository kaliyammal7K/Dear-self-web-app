/* Mira settings & separate chat sessions live inside the existing
   Dear Self record (profile.mira), so they persist & backup together. */
import * as S from '../store.js';

export const MIRA_DEFAULTS = {
  enabled: true,
  wake: false,
  background: false,
  lang: 'en-IN',
  ttsProvider: 'elevenlabs',
  elevenVoiceId: 'cgSgspJ2msm6clMCkdW9',
  elevenModel: 'eleven_v3_conversational',
  stability: 0.40,
  similarityBoost: 0.75,
  style: 0.15,
  speakerBoost: true,
  voice: '',
  rate: 0.95,
  pitch: 1.05,
  volume: 0.85,
  voiceVersion: 3,
  speak: true,
  confirmSensitive: true,
  muted: false,
  history: [],
  sessions: [],
  activeSessionId: null,
  migratedSessions: false,
  memories: [],
};

function generateChatTitle(text) {
  const raw = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!raw) return 'New conversation';
  const firstLine = raw.split('\n')[0].trim();
  const cleaned = firstLine
    .replace(/^(?:hey\s+mira[,\s]*|hi\s+mira[,\s]*|please\s+)/i, '')
    .replace(/[:]+$/, '')
    .trim();
  const base = cleaned || firstLine;
  return base.length > 42 ? `${base.slice(0, 40)}…` : base;
}

export function getSettings() {
  const raw = S.db?.profile?.mira;
  const base = raw && typeof raw === 'object' ? raw : {};
  const next = {
    ...MIRA_DEFAULTS,
    ...base,
    history: Array.isArray(base.history) ? base.history : [],
    sessions: Array.isArray(base.sessions) ? base.sessions : [],
    memories: Array.isArray(base.memories) ? base.memories : [],
  };
  if (base.voiceVersion !== 3) {
    next.elevenVoiceId = 'cgSgspJ2msm6clMCkdW9';
    next.elevenModel = 'eleven_v3_conversational';
    next.stability = 0.40;
    next.similarityBoost = 0.75;
    next.style = 0.15;
    next.speakerBoost = true;
    next.rate = 0.95;
    next.voiceVersion = 3;
  }
  return next;
}

export function migrateLegacySessions() {
  const s = getSettings();
  if (s.migratedSessions) return s;
  const sessions = [...s.sessions];
  let activeSessionId = s.activeSessionId || null;
  if (s.history.length && !sessions.some((x) => x.id === 'chat_legacy')) {
    const legacy = {
      id: 'chat_legacy',
      title: 'Previous conversations',
      createdAt: s.history[0]?.at || new Date().toISOString(),
      updatedAt: s.history[s.history.length - 1]?.at || new Date().toISOString(),
      messages: [...s.history],
      focus: {},
      pendingAction: null,
      awaiting: null,
    };
    sessions.unshift(legacy);
    activeSessionId = legacy.id;
  } else if (!activeSessionId && sessions.length) {
    activeSessionId = sessions[0].id;
  }
  const active = sessions.find((x) => x.id === activeSessionId);
  const next = {
    ...s,
    sessions,
    activeSessionId,
    history: active ? [...(active.messages || [])] : [],
    migratedSessions: true,
  };
  S.db.profile.mira = next;
  S.save('mira-migrate-sessions');
  return next;
}

export function getActiveSession() {
  const s = getSettings();
  if (!s.activeSessionId) return null;
  return s.sessions.find((x) => x.id === s.activeSessionId) || null;
}

export function saveSettings(patch = {}, reason = 'mira-settings') {
  const next = { ...getSettings(), ...patch };
  S.db.profile.mira = next;
  S.save(reason);
  document.dispatchEvent(new CustomEvent('mira:settings', { detail: next }));
  return next;
}

export function pushHistory(role, text) {
  const s = getSettings();
  const now = new Date().toISOString();
  const entry = { role, text: String(text || '').slice(0, 4000), at: now };
  const sessions = [...s.sessions];
  let activeId = s.activeSessionId;
  let session = activeId ? sessions.find((x) => x.id === activeId) : null;

  if (!session) {
    activeId = `chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    session = {
      id: activeId,
      title: role === 'user' ? generateChatTitle(text) : 'New conversation',
      createdAt: now,
      updatedAt: now,
      messages: [],
      focus: {},
      pendingAction: null,
      awaiting: null,
    };
    sessions.unshift(session);
  } else {
    if (role === 'user' && (!session.title || session.title === 'New conversation')) {
      session.title = generateChatTitle(text);
    }
    session.updatedAt = now;
    // Move updated session to top
    const idx = sessions.indexOf(session);
    if (idx > 0) {
      sessions.splice(idx, 1);
      sessions.unshift(session);
    }
  }

  session.messages = [...(session.messages || []), entry].slice(-80);
  S.db.profile.mira = {
    ...s,
    sessions: sessions.slice(0, 40),
    activeSessionId: activeId,
    history: [...session.messages],
  };
  S.save('mira-history');
  document.dispatchEvent(new CustomEvent('mira:sessions'));
  return session.messages;
}

export function updateSessionState(sessionId, patch = {}) {
  const s = getSettings();
  const id = sessionId || s.activeSessionId;
  if (!id) return null;
  const sessions = [...s.sessions];
  const session = sessions.find((x) => x.id === id);
  if (!session) return null;
  if (patch.focus !== undefined) session.focus = patch.focus ? { ...patch.focus } : {};
  if (patch.pendingAction !== undefined) session.pendingAction = patch.pendingAction;
  if (patch.awaiting !== undefined) session.awaiting = patch.awaiting;
  S.db.profile.mira = { ...s, sessions };
  S.save('mira-session-state');
  return session;
}

export function startNewChatSession() {
  const s = getSettings();
  S.db.profile.mira = { ...s, activeSessionId: null, history: [] };
  S.save('mira-new-session');
  document.dispatchEvent(new CustomEvent('mira:sessions'));
  return null;
}

export function selectChatSession(id) {
  const s = getSettings();
  const session = s.sessions.find((x) => x.id === id);
  if (!session) return null;
  S.db.profile.mira = {
    ...s,
    activeSessionId: session.id,
    history: [...(session.messages || [])],
  };
  S.save('mira-select-session');
  document.dispatchEvent(new CustomEvent('mira:sessions'));
  return session;
}

export function renameChatSession(id, newTitle) {
  const title = String(newTitle || '').trim().slice(0, 80);
  if (!title) return false;
  const s = getSettings();
  const sessions = s.sessions.map((x) => (x.id === id ? { ...x, title } : x));
  S.db.profile.mira = { ...s, sessions };
  S.save('mira-rename-session');
  document.dispatchEvent(new CustomEvent('mira:sessions'));
  return true;
}

export function deleteChatSession(id) {
  const s = getSettings();
  const sessions = s.sessions.filter((x) => x.id !== id);
  let activeSessionId = s.activeSessionId;
  let history = s.history;
  if (activeSessionId === id) {
    activeSessionId = sessions.length ? sessions[0].id : null;
    history = sessions.length ? [...(sessions[0].messages || [])] : [];
  }
  S.db.profile.mira = { ...s, sessions, activeSessionId, history };
  S.save('mira-delete-session');
  document.dispatchEvent(new CustomEvent('mira:sessions'));
  return { sessions, activeSessionId };
}

export function clearHistory() {
  const s = getSettings();
  if (s.activeSessionId) {
    const sessions = s.sessions.map((x) =>
      x.id === s.activeSessionId ? { ...x, messages: [], pendingAction: null, awaiting: null, focus: {} } : x
    );
    S.db.profile.mira = { ...s, sessions, history: [] };
  } else {
    S.db.profile.mira = { ...s, history: [] };
  }
  S.save('mira-clear-history');
  document.dispatchEvent(new CustomEvent('mira:sessions'));
}

export function addMemory(fact) {
  const clean = String(fact || '').trim().slice(0, 240);
  if (!clean) return [];
  const s = getSettings();
  const memories = Array.isArray(s.memories) ? [...s.memories] : [];
  if (!memories.some((m) => m.fact.toLowerCase() === clean.toLowerCase())) {
    memories.push({ id: `mem_${Date.now()}`, fact: clean, at: new Date().toISOString() });
  }
  S.db.profile.mira = { ...s, memories: memories.slice(-40) };
  S.save('mira-memory');
  document.dispatchEvent(new CustomEvent('mira:memories'));
  return memories;
}

export function updateMemory(id, fact) {
  const clean = String(fact || '').trim().slice(0, 240);
  if (!clean) return [];
  const s = getSettings();
  const memories = (Array.isArray(s.memories) ? s.memories : []).map((m) =>
    m.id === id ? { ...m, fact: clean, updatedAt: new Date().toISOString() } : m
  );
  S.db.profile.mira = { ...s, memories };
  S.save('mira-memory-edit');
  document.dispatchEvent(new CustomEvent('mira:memories'));
  return memories;
}

export function removeMemory(id) {
  const s = getSettings();
  const memories = (Array.isArray(s.memories) ? s.memories : []).filter((m) => m.id !== id);
  S.db.profile.mira = { ...s, memories };
  S.save('mira-memory');
  document.dispatchEvent(new CustomEvent('mira:memories'));
  return memories;
}

export function clearMemories() {
  const s = getSettings();
  S.db.profile.mira = { ...s, memories: [] };
  S.save('mira-clear-memories');
  document.dispatchEvent(new CustomEvent('mira:memories'));
  return [];
}

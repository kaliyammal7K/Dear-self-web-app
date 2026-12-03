/* ============================================================
   Mira — speech in / speech out (Static browser mode)
   Uses browser SpeechRecognition + SpeechSynthesis directly.
   ElevenLabs cloud TTS is gracefully disabled without a backend.
   ============================================================ */
import { stripWake } from './parser.js';

const Recognition = typeof window !== 'undefined'
  ? (window.SpeechRecognition || window.webkitSpeechRecognition)
  : null;

export const recognitionSupported = !!Recognition;
export const synthesisSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
export const embeddedRuntime = typeof navigator !== 'undefined' && /Electron|CEF|WebView/i.test(navigator.userAgent);
export const speechServiceBlocked = embeddedRuntime;

const WAKE_RE = /\b(?:hey|hi|ok|okay|hello)\s+mira\b|\bmira\b/i;

export function listVoices() {
  if (!synthesisSupported) return [];
  return window.speechSynthesis.getVoices().map((v) => ({ name: v.name, lang: v.lang, female: isFemaleVoice(v) }));
}

const FEMALE_HINT = /\b(female|woman|zira|samantha|susan|hazel|heera|kalpana|swara|neerja|veena|aria|jenny|sonia|libby|natasha|clara|emma|olivia|ava|allison|serena|karen|moira|tessa|fiona|priya|salli|joanna|amy|ruth|danielle|google uk english female|google தமிழ்)\b/i;
const MALE_HINT = /\b(male|man|david|mark|george|james|daniel|alex|fred|ravi|rishi|guy|thomas|ryan|brian|liam|christopher|eric|matthew|steffan|prabhat|rishi|google uk english male)\b/i;
const NATURAL_HINT = /(natural|neural|online|premium|enhanced)/i;

export const isFemaleVoice = (v) => {
  const name = `${v.name || ''} ${v.voiceURI || ''}`;
  if (MALE_HINT.test(name)) return false;
  return FEMALE_HINT.test(name);
};

function voiceScore(v, lang = 'en-IN') {
  const name = `${v.name || ''} ${v.voiceURI || ''}`;
  const vlang = String(v.lang || '').toLowerCase();
  const want = String(lang || 'en').toLowerCase();
  let score = 0;
  if (MALE_HINT.test(name)) return -100;
  if (FEMALE_HINT.test(name)) score += 50;
  if (NATURAL_HINT.test(name)) score += 8;
  if (vlang === want) score += 30;
  else if (vlang.slice(0, 2) === want.slice(0, 2)) score += 22;
  if (vlang === 'en-in') score += 14;
  if (vlang === 'ta-in') score += 14;
  if (/\b(en-gb|en-au|en-nz)\b/.test(vlang)) score += 6;
  if (/female/i.test(name)) score += 4;
  return score;
}

export function bestFemaleVoice(lang = 'en-IN') {
  if (!synthesisSupported) return null;
  const voices = window.speechSynthesis.getVoices().filter((v) => !MALE_HINT.test(`${v.name} ${v.voiceURI}`));
  if (!voices.length) return null;
  return voices.map((v) => ({ v, score: voiceScore(v, lang) })).sort((a, b) => b.score - a.score)[0].v;
}

export function pickVoice(name, lang) {
  if (!synthesisSupported) return null;
  const voices = window.speechSynthesis.getVoices();
  if (name) {
    const hit = voices.find((v) => v.name === name);
    if (hit) return hit;
  }
  return bestFemaleVoice(lang) || voices.find((v) => String(v.lang || '').toLowerCase().startsWith(String(lang || 'en').slice(0, 2))) || voices[0] || null;
}

export let voiceRuntimeStatus = {
  provider: 'browser',
  fallbackActive: true,
  lastError: 'Mira AI and voice services require an online backend connection.',
};

const TANGLISH_TTS_MAP = [
  [/\bvanakkam\b/gi, 'வணக்கம்'],
  [/\binniku\b|\binnaiku\b|\bindaikku\b/gi, 'இன்னிக்கு'],
  [/\bnaalaikku\b|\bnaaliku\b|\bnalaiku\b|\bnaalai\b/gi, 'நாளைக்கு'],
  [/\bnethu\b|\bnetru\b|\bneettu\b/gi, 'நேற்று'],
  [/\benakku\b|\benaku\b/gi, 'எனக்கு'],
  [/\bungalukku\b|\bungaluku\b/gi, 'உங்களுக்கு'],
  [/\bromba\b/gi, 'ரொம்ப'],
  [/\bkonjam\b/gi, 'கொஞ்சம்'],
  [/\bseri\b|\bsari\b/gi, 'சரி'],
  [/\baama\b|\baamam\b/gi, 'ஆமா'],
  [/\billa\b|\billai\b/gi, 'இல்ல'],
  [/\bpanniten\b|\bpannitten\b/gi, 'பண்ணிட்டேன்'],
  [/\bpanniko\b/gi, 'பண்ணிக்கோ'],
  [/\bpannu\b/gi, 'பண்ணு'],
  [/\bpadikala\b/gi, 'படிக்கல'],
  [/\bmudinjidhu\b|\bmudinchidhu\b/gi, 'முடிஞ்சுது'],
  [/\bselavu\b/gi, 'செலவு'],
  [/\bvarumanam\b/gi, 'வருமானம்'],
  [/\bnandri\b/gi, 'நன்றி'],
  [/\beppadi\b|\bepdi\b/gi, 'எப்படி'],
  [/\birukkeenga\b|\birukinga\b/gi, 'இருக்கீங்க'],
  [/\birukku\b|\biruku\b/gi, 'இருக்கு'],
  [/\benna\b/gi, 'என்ன'],
  [/\bvelai\b/gi, 'வேலை'],
  [/\beduthuko\b|\beduthukonga\b/gi, 'எடுத்துக்கோ'],
  [/\bthookam\b/gi, 'தூக்கம்'],
  [/\bsanthosham\b/gi, 'சந்தோஷம்'],
  [/\bkavalai\b/gi, 'கவலை'],
];

function cleanSpeechText(text) {
  let s = String(text || '')
    .replace(/<action>[\s\S]*?(?:<\/action>|$)/gi, ' ')
    .replace(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/gi, ' ')
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/\|/g, ', ')
    .replace(/[*_~#]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/[“”]/g, '"')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s+/g, ' ')
    .trim();

  if (s.length > 340) {
    const sentences = s.match(/[^.!?]+[.!?]+/g) || [s];
    let out = '';
    for (const sent of sentences) {
      if ((out + ' ' + sent).trim().length > 340 && out) break;
      out = (out ? `${out} ` : '') + sent.trim();
    }
    s = out || s.slice(0, 340).trim();
  }

  for (const [re, ta] of TANGLISH_TTS_MAP) {
    s = s.replace(re, ta);
  }
  return s;
}

export function stopActiveAudio() {
  if (synthesisSupported) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
}

export function speakNow(text, opts = {}) {
  const {
    lang = 'en-IN',
    ttsProvider = 'browser',
    voice = '',
    rate = 0.95,
    pitch = 1.05,
    volume = 0.85,
    onStart,
    onEnd,
  } = opts;
  const clean = cleanSpeechText(text);
  if (!clean) return null;
  stopActiveAudio();

  const isFallback = ttsProvider === 'elevenlabs';
  voiceRuntimeStatus = {
    provider: isFallback ? 'browser-fallback' : 'browser',
    fallbackActive: isFallback,
    lastError: isFallback ? 'Mira AI and voice services require an online backend connection.' : '',
  };
  if (!synthesisSupported) { onEnd && onEnd(); return null; }
  const u = new SpeechSynthesisUtterance(clean);
  const v = pickVoice(voice, lang);
  const wantBase = String(lang || 'en').slice(0, 2).toLowerCase();
  const vBase = v ? String(v.lang || '').toLowerCase().slice(0, 2) : '';
  if (v && (vBase === wantBase || wantBase === 'en')) {
    u.voice = v; u.lang = v.lang;
  } else {
    u.lang = lang;
  }
  u.rate = Math.min(1.6, Math.max(0.6, Number(rate) || 0.95));
  u.pitch = Math.min(1.5, Math.max(0.7, Number(pitch) || 1.05));
  u.volume = Math.min(1, Math.max(0.2, Number(volume) || 0.85));
  u.onstart = () => onStart && onStart();
  u.onend = () => onEnd && onEnd();
  u.onerror = () => onEnd && onEnd();
  try { window.speechSynthesis.speak(u); } catch (e) { onEnd && onEnd(); return null; }
  return u;
}

export const PREVIEW_TEXT = "Hey! I'm Mira. How can I help you today?";

export function wakeRemainder(text) {
  const t = String(text || '');
  const m = t.match(/\b(?:hey|hi|ok|okay|hello)?\s*mira\b([\s\S]*)/i);
  if (!m) return null;
  return stripWake(m[1]);
}

export function createSpeech(handlers = {}) {
  let mode = 'off';
  let rec = null;
  let stopping = false;
  let silenceTimer = null;
  let maxTimer = null;
  let wakeRestart = null;
  let finalText = '';
  let lastInterim = 0;
  let blocked = null;
  let restarts = 0;

  const emitError = (kind, message) => handlers.onError && handlers.onError(kind, message);
  const setMode = (next) => {
    mode = next;
    handlers.onState && handlers.onState(mode);
  };

  const clearSilence = () => {
    if (silenceTimer) clearTimeout(silenceTimer);
    silenceTimer = null;
  };

  const clearMax = () => {
    if (maxTimer) clearTimeout(maxTimer);
    maxTimer = null;
  };

  function build(lang) {
    const r = new Recognition();
    r.lang = lang || 'en-IN';
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.continuous = false;
    return r;
  }

  function stopRec() {
    if (!rec) return;
    try { rec.onend = null; rec.onerror = null; rec.onresult = null; rec.stop(); } catch (e) {}
    rec = null;
  }

  function startWake(lang = 'en-IN') {
    if (blocked) {
      emitError(blocked === 'network' ? 'network' : 'permission', blocked === 'network'
        ? 'This browser cannot reach a speech service.'
        : 'Microphone permission is blocked.');
      setMode('off');
      return false;
    }
    if (!recognitionSupported) {
      emitError('unsupported', 'This browser has no speech recognition. Use the keyboard instead.');
      return false;
    }
    stopRec();
    clearSilence();
    stopping = false;
    let r;
    try { r = build(lang); } catch (e) { emitError('unsupported', 'Speech recognition could not start.'); return false; }
    rec = r;
    r.continuous = true;
    setMode('wake');
    r.onresult = (ev) => {
      let text = '';
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) text += ev.results[i][0].transcript;
      if (WAKE_RE.test(text) && handlers.onWake) {
        const rest = wakeRemainder(text).trim();
        handlers.onWake(rest);
      }
    };
    r.onerror = (ev) => {
      if (ev.error === 'aborted') return;
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed' || ev.error === 'network') {
        blocked = ev.error;
        clearTimeout(wakeRestart);
        setMode('off');
        stopRec();
        emitError(ev.error === 'network' ? 'network' : 'permission', ev.error === 'network'
          ? 'The browser’s speech service is unreachable. Open Dear Self in Chrome or Edge.'
          : 'Microphone permission is blocked for this site.');
        return;
      }
      if (ev.error === 'no-speech') return;
      emitError(ev.error, 'Wake-word listening paused.');
    };
    r.onend = () => {
      rec = null;
      if (mode === 'wake' && !blocked) {
        clearTimeout(wakeRestart);
        if (restarts >= 4) {
          setMode('off');
          emitError('paused', 'Wake-word listening paused. Tap the orb to start again.');
          return;
        }
        restarts += 1;
        wakeRestart = setTimeout(() => {
          if (mode === 'wake' && !blocked) startWake(lang);
        }, 600);
      }
    };
    try { r.start(); } catch (e) { emitError('start', 'Wake-word listening could not start.'); return false; }
    return true;
  }

  function stopWake() {
    clearTimeout(wakeRestart);
    if (mode === 'wake') setMode('off');
    stopRec();
  }

  function listenOnce(lang = 'en-IN') {
    if (blocked) {
      emitError(blocked === 'network' ? 'network' : 'permission', blocked === 'network'
        ? 'Speech recognition is unavailable in this browser window.'
        : 'Microphone permission is blocked for this site.');
      setMode('off');
      return false;
    }
    if (!recognitionSupported) {
      emitError('unsupported', 'This browser has no speech recognition. Type your command instead.');
      return false;
    }
    stopWake();
    stopRec();
    clearSilence();
    clearMax();
    stopping = false;
    finalText = '';
    let r;
    try { r = build(lang); } catch (e) { emitError('start', 'Microphone could not start.'); return false; }
    rec = r;
    setMode('command');

    const finish = () => {
      if (stopping) return;
      stopping = true;
      clearSilence();
      clearMax();
      const text = finalText.trim();
      try { r.stop(); } catch (e) {}
      setMode('off');
      if (text) handlers.onFinal && handlers.onFinal(text);
      else emitError('no-speech', 'I did not hear anything. Try again.');
    };

    r.onresult = (ev) => {
      let text = '';
      for (let i = 0; i < ev.results.length; i += 1) {
        text += ev.results[i][0].transcript;
      }
      const isFinal = !!(ev.results.length && ev.results[ev.results.length - 1].isFinal);
      finalText = text;
      lastInterim = Date.now();
      handlers.onInterim && handlers.onInterim(text);
      clearSilence();
      silenceTimer = setTimeout(finish, isFinal ? 950 : 1800);
    };
    r.onspeechend = () => {
      clearSilence();
      silenceTimer = setTimeout(finish, 900);
    };
    r.onerror = (ev) => {
      clearSilence();
      clearMax();
      if (ev.error === 'aborted') return;
      if (ev.error === 'network' || ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        blocked = ev.error;
        stopping = true;
        setMode('off');
        emitError(ev.error === 'network' ? 'network' : 'permission', ev.error === 'network'
          ? 'The browser’s speech service is unreachable.'
          : 'Microphone permission is blocked. Allow it in the browser, or type instead.');
        return;
      }
      if (ev.error === 'audio-capture') {
        emitError('audio-capture', 'No working microphone was detected or it is in use by another app.');
      } else if (ev.error === 'language-not-supported') {
        emitError('language', 'Selected speech language is not supported by this browser.');
      } else if (ev.error === 'no-speech') {
        emitError('no-speech', 'I did not hear anything. Try again.');
      } else {
        emitError(ev.error, 'Speech recognition stopped. Try the microphone again.');
      }
      stopping = true;
      setMode('off');
    };
    r.onend = () => {
      if (rec === r) rec = null;
      clearSilence();
      clearMax();
      if (stopping) return;
      finish();
    };
    try { r.start(); } catch (e) { emitError('start', 'Microphone could not start.'); setMode('off'); return false; }
    maxTimer = setTimeout(() => { if (mode === 'command' && rec === r) finish(); }, 15000);
    return true;
  }

  function abort() {
    clearSilence();
    clearMax();
    stopping = true;
    stopRec();
    setMode('off');
  }

  function voicesReady() {
    if (!synthesisSupported) return;
    window.speechSynthesis.getVoices();
  }
  if (synthesisSupported) {
    voicesReady();
    window.speechSynthesis.onvoiceschanged = voicesReady;
  }

  function reset() {
    blocked = null;
    restarts = 0;
  }
  const isBlocked = () => blocked;

  function speak(text, opts = {}) {
    if (!text) return false;
    const handle = speakNow(text, {
      ...opts,
      onStart: () => handlers.onSpeaking && handlers.onSpeaking(true),
      onEnd: () => handlers.onSpeaking && handlers.onSpeaking(false),
      onFallback: (msg) => handlers.onTtsFallback && handlers.onTtsFallback(msg),
    });
    return !!handle;
  }

  function stopSpeaking() {
    stopActiveAudio();
    handlers.onSpeaking && handlers.onSpeaking(false);
  }

  return {
    get mode() { return mode; },
    get blocked() { return blocked; },
    isBlocked,
    reset,
    startWake,
    stopWake,
    listenOnce,
    abort,
    speak,
    stopSpeaking,
    speakLastInterim: () => lastInterim,
  };
}

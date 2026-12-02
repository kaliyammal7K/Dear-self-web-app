/* ============================================================
   Mira — command understanding
   ------------------------------------------------------------
   A local, rule-based parser. No audio or text ever leaves the
   browser for interpretation. It turns one spoken/typed sentence
   into an intent plus slots; actions.js decides what to do.

   Supported input: English, Tanglish (romanised Tamil) and Tamil
   script for the common verbs, dates, amounts and module nouns.
   ============================================================ */
import { iso, shift, todayISO, parseISO } from '../store.js';

export const LANGS = [
  { id: 'en-IN', label: 'English' },
  { id: 'ta-IN', label: 'தமிழ் (Tamil)' },
  { id: 'tanglish', label: 'Tanglish' },
];

/* ---------------- language ---------------- */
const TAMIL_RE = /[\u0B80-\u0BFF]/;
const TANGLISH_WORDS = [
  'inniku', 'naalai', 'naalaikku', 'neettu', 'netru', 'nethu', 'selavu', 'varumanam',
  'kaasu', 'panam', 'pannu', 'pannunga', 'panniten', 'panniten', 'mudinjidhu',
  'mudinchidhu', 'vaanginen', 'vaangiten', 'sapiten', 'enakku', 'ennaoda', 'ennoda',
  'romba', 'konjam', 'venum', 'vendum', 'illa', 'seri', 'sollu', 'kaattu', 'podhu',
];

export function detectLanguage(raw) {
  const text = String(raw || '');
  if (TAMIL_RE.test(text)) return 'ta-IN';
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (words.some((w) => TANGLISH_WORDS.includes(w))) return 'tanglish';
  return 'en-IN';
}

/* ---------------- normalisation ---------------- */
const TANGLISH_MAP = [
  [/\b(hey|hi|ok|okay)?\s*mira\b/gi, ' '],
  [/\binniku\b|\bindaikku\b|\bindru\b/gi, 'today'],
  [/\bnaalai\b|\bnaalaikku\b|\bnaaliku\b|\bnalaiku\b/gi, 'tomorrow'],
  [/\bneettu\b|\bnetru\b|\bnethu\b/gi, 'yesterday'],
  [/\bselavu\b|\bselavugal\b|\bselavana\b/gi, 'expense'],
  [/\bvarumanam\b|\bvarumaanam\b/gi, 'income'],
  [/\bsambalam\b|\bsalaray\b/gi, 'salary'],
  [/\bkaasu\b|\bpanam\b|\bkasu\b/gi, 'money'],
  [/\bmudinjidhu\b|\bmudinchidhu\b|\bmudinjathu\b|\bmudithu\b|\bmudichiten\b/gi, 'completed'],
  [/\bvaanginen\b|\bvaangiten\b|\bvangiten\b|\bvaanginen\b/gi, 'bought'],
  [/\bsapiten\b|\bsaapiten\b|\bsapten\b|\bsaapten\b/gi, 'ate'],
  [/\benakku\b|\benaku\b|\bennaoda\b|\bennoda\b/gi, 'my'],
  [/\bromba\b/gi, 'very'],
  [/\bkonjam\b/gi, 'a little'],
  [/\bvenum\b|\bvendum\b/gi, 'want'],
  [/\billa\b|\billai\b/gi, 'not'],
  [/\bsollu\b|\bsolunga\b/gi, 'tell'],
  [/\bkaattu\b|\bkaattunga\b/gi, 'show'],
  [/\bpanniten\b|\bpanniten\b|\bpanren\b|\bpannu\b|\bpannunga\b|\bsey\b|\bseydu\b/gi, ' '],
  [/\bku\b|\bkku\b|\bkaaga\b/gi, 'for'],
  [/\bla\b|\blae\b/gi, 'in'],
  [/\bpadi\b|\bpadithu\b|\bpadithen\b|\bpadichiten\b/gi, 'studied'],
  [/\bvelai\b|\bvelaigal\b/gi, 'task'],
  [/\bpazhakam\b|\bpazhakkam\b/gi, 'habit'],
  [/\bkurippu\b|\bkுறிப்பு\b/gi, 'note'],
];

/** Tamil script → English intent words. Keeps the sentence readable for rules. */
const TAMIL_WORDS = [
  [/செலவு|செலவுகள்/g, 'expense'],
  [/வருமானம்/g, 'income'],
  [/சம்பளம்/g, 'salary'],
  [/இன்று|இன்னிக்கு/g, 'today'],
  [/நாளை|நாளைக்கு/g, 'tomorrow'],
  [/நேற்று/g, 'yesterday'],
  [/நினைவூட்டு|நினைவுபடுத்து/g, 'remind me'],
  [/குறிப்பு/g, 'note'],
  [/பட்டியல்/g, 'checklist'],
  [/வேலை|பணி/g, 'task'],
  [/பழக்கம்/g, 'habit'],
  [/படித்தேன்|படித்தேன்|படி/g, 'studied'],
  [/முடித்தேன்|முடிந்தது|முடிந்துவிட்டது/g, 'completed'],
  [/ரூபாய்|ரூபா/g, 'rupees'],
  [/மாதம்/g, 'month'],
  [/வாரம்/g, 'week'],
  [/நாள்/g, 'day'],
  [/மணி|நிமிடம்/g, 'minutes'],
  [/காலை/g, 'morning'],
  [/மாலை/g, 'evening'],
  [/இரவு/g, 'night'],
];

export function normalize(raw) {
  let text = String(raw || '').trim();
  TAMIL_WORDS.forEach(([re, word]) => { text = text.replace(re, word); });
  text = text.toLowerCase();
  TANGLISH_MAP.forEach(([re, word]) => { text = text.replace(re, word); });
  // Special Tanglish word order: "shopping note la vegetables add pannu"
  text = text.replace(/\b([a-z ]+?)\s+note\s+in\s+(.+?)\s+add\b/g, 'add $2 to my $1 note');
  text = text.replace(/\b([a-z ]+?)\s+checklist\s+in\s+(.+?)\s+add\b/g, 'add $2 to my $1 checklist');
  return text.replace(/\s+/g, ' ').replace(/[.?!]+$/g, '').trim();
}

export const stripWake = (text) =>
  String(text || '').replace(/^\s*(hey|hi|ok|okay|hello)?\s*mira[\s,.]*/i, '').trim();

/* ---------------- numbers ---------------- */
const WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  hundred: 100, thousand: 1000, lakh: 100000, crore: 10000000,
};

export function extractAmount(text) {
  const src = String(text || '').replace(/,/g, '');
  const cues = '(?:₹|rs\\.?|rupees?|inr|ரூபாய்)';
  const m = src.match(new RegExp(`(?:${cues})\\s*(\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?)\\s*(k|thousand|lakh|lac|cr|crore)?\\s*${cues}`, 'i'));
  if (m) {
    let n = Number(m[1] || m[2]);
    const unit = (m[3] || '').toLowerCase();
    if (unit === 'k' || unit === 'thousand') n *= 1000;
    else if (unit === 'lakh' || unit === 'lac') n *= 100000;
    else if (unit === 'cr' || unit === 'crore') n *= 10000000;
    return Number.isFinite(n) ? n : null;
  }
  // No currency marker: accept a bare number only when the sentence is financial.
  if (/(spend|spent|paid|pay|expense|income|salary|received|earned|cost|bought|add)/.test(src)) {
    const bare = src.match(/\b(\d+(?:\.\d+)?)\b/);
    if (bare) return Number(bare[1]);
  }
  return null;
}

export function extractMinutes(text) {
  const t = String(text || '');
  const h = t.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|hr|மணி)/i);
  const m = t.match(/(\d+)\s*(?:minutes?|mins?|min|நிமிடம்)/i);
  if (h) return Math.round(Number(h[1]) * 60);
  if (m) return Number(m[1]);
  if (/\bhalf an hour\b/.test(t)) return 30;
  return null;
}

/* ---------------- dates ---------------- */
const WEEKDAYS = { sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6 };
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

export function resolveDate(text, base = todayISO()) {
  const t = String(text || '').toLowerCase();
  if (/\bday after tomorrow\b/.test(t)) return { iso: shift(base, 2), label: 'the day after tomorrow' };
  if (/\btomorrow\b/.test(t)) return { iso: shift(base, 1), label: 'tomorrow' };
  if (/\byesterday\b/.test(t)) return { iso: shift(base, -1), label: 'yesterday' };
  if (/\btonight\b/.test(t)) return { iso: base, label: 'tonight' };
  if (/\btoday\b/.test(t)) return { iso: base, label: 'today' };
  if (/\bnext week\b/.test(t)) return { iso: shift(base, 7), label: 'next week' };
  if (/\blast week\b/.test(t)) return { iso: shift(base, -7), label: 'last week' };
  if (/\bnext month\b/.test(t)) {
    const d = parseISO(base);
    return { iso: iso(new Date(d.getFullYear(), d.getMonth() + 1, d.getDate())), label: 'next month' };
  }
  const inDays = t.match(/\bin\s+(\d+)\s+days?\b/);
  if (inDays) return { iso: shift(base, Number(inDays[1])), label: `in ${inDays[1]} days` };
  const monthDay = t.match(/\b(?:on\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/);
  if (monthDay) {
    const d = parseISO(base);
    const y = d.getFullYear();
    const candidate = `${y}-${String(MONTHS[monthDay[2]]).padStart(2, '0')}-${String(monthDay[1]).padStart(2, '0')}`;
    return { iso: candidate < base ? `${y + 1}-${candidate.slice(5)}` : candidate, label: `${monthDay[1]} ${monthDay[2]}` };
  }
  const monthDay2 = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (monthDay2) {
    const d = parseISO(base);
    const y = d.getFullYear();
    const candidate = `${y}-${String(MONTHS[monthDay2[1]]).padStart(2, '0')}-${String(monthDay2[2]).padStart(2, '0')}`;
    return { iso: candidate < base ? `${y + 1}-${candidate.slice(5)}` : candidate, label: candidate };
  }
  for (const [name, day] of Object.entries(WEEKDAYS)) {
    if (new RegExp(`\\b(?:on\\s+|next\\s+)?${name}\\b`).test(t)) {
      const d = parseISO(base);
      let delta = ((day - d.getDay()) + 7) % 7;
      if (delta === 0 || /\bnext\b/.test(t)) delta = delta || 7;
      return { iso: shift(base, delta), label: name.replace(/^\w/, (c) => c.toUpperCase()) };
    }
  }
  const dayOnly = t.match(/\bon\s+the\s+(\d{1,2})(?:st|nd|rd|th)?\b/) || t.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/);
  if (dayOnly) {
    const d = parseISO(base);
    const day = Number(dayOnly[1]);
    let candidate = iso(new Date(d.getFullYear(), d.getMonth(), day));
    if (candidate < base) candidate = iso(new Date(d.getFullYear(), d.getMonth() + 1, day));
    return { iso: candidate, label: `the ${day}${day === 1 ? 'st' : day === 2 ? 'nd' : day === 3 ? 'rd' : 'th'}` };
  }
  return null;
}

export function extractTime(text) {
  const t = String(text || '').toLowerCase();
  const m = t.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (m) {
    let h = Number(m[1]) % 12;
    if (m[3] === 'pm') h += 12;
    return `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
  }
  const h24 = t.match(/\b(?:at\s+)(\d{1,2}):(\d{2})\b/);
  if (h24) return `${String(Number(h24[1])).padStart(2, '0')}:${h24[2]}`;
  if (/\bmorning\b/.test(t)) return '09:00';
  if (/\bafternoon\b/.test(t)) return '14:00';
  if (/\bevening\b/.test(t)) return '18:00';
  if (/\bnight\b/.test(t)) return '21:00';
  return '';
}

/* ---------------- text helpers ---------------- */
const DATE_WORDS = /\b(today|tomorrow|yesterday|tonight|this week|next week|last week|next month|the day after tomorrow|in \d+ days?|on \d{1,2}(?:st|nd|rd|th)?)\b/g;
const POLITE = /^(please |kindly |can you |could you |would you |will you |i want to |i wanna |i need to |i have to |my )/;

export function cleanPhrase(text) {
  let out = stripWake(text);
  out = out.replace(/\b(?:hey|hi|ok|okay)\b/gi, ' ');
  out = out.replace(/\b(?:please|kindly)\b/gi, ' ');
  out = out.replace(/\b(?:for me|to me)\b/gi, ' ');
  out = out.replace(/\b(?:add|create|make|log|record|new|a|an|the)\b/gi, ' ');
  out = out.replace(/\b(?:task|todo|to-do|reminder)\b/gi, ' ');
  out = out.replace(DATE_WORDS, ' ');
  out = out.replace(/\b(?:at|on|by)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/gi, ' ');
  out = out.replace(/\b(?:rupees?|rs\.?|inr|₹)\b/gi, ' ');
  out = out.replace(/\b\d+(?:\.\d+)?\b/g, ' ');
  out = out.replace(/\s+/g, ' ').trim();
  out = out.replace(/^(?:to|for|of|in|about|that)\s+/i, '');
  out = out.replace(/\s+(?:today|tomorrow|yesterday)$/i, '');
  return out.trim();
}

/* Extract "<note> note" / "my <note> checklist" hints */
function noteHint(n) {
  const m = n.match(/\b(?:my|the)\s+([a-z][a-z ]{0,24}?)\s+(?:note|checklist|list)\b/);
  if (m) return m[1].trim();
  const m2 = n.match(/\b([a-z]{2,})\s+(?:note|checklist|list)\b/);
  return m2 ? m2[1] : '';
}

/* Extract the item in "add X to my Y note/checklist" */
function checklistItem(n) {
  const m = n.match(/\badd\s+(.+?)\s+(?:to|in)\s+(?:my|the)?\s*[a-z ]*?(?:note|checklist|list)\b/);
  if (m) return m[1].trim();
  const m2 = n.match(/\b(?:checklist|shopping list|grocery list)\b.*?\badd\s+(.+)$/);
  if (m2) return m2[1].trim();
  return '';
}

/* Extract the content in "append X to my Y note" */
function appendText(n) {
  const m = n.match(/\b(?:append|add)\s+(.+?)\s+(?:to|in)\s+(?:my|the)?\s*[a-z ]*?note\b/);
  return m ? m[1].trim() : '';
}

/* ---------------- the parser ---------------- */
/**
 * parse(text) → { raw, lang, intent, slots, missing }
 * `missing` names a slot the caller should ask for in a follow-up.
 */
export function parse(text, ctx = {}) {
  const raw = String(text || '').trim();
  if (!raw) return { raw, lang: 'en-IN', intent: 'none', slots: {}, missing: null };
  const lang = ctx.lang || detectLanguage(raw);
  const n = normalize(raw);
  const amount = extractAmount(n);
  const minutes = extractMinutes(n);
  const when = resolveDate(n);
  const time = extractTime(n);
  const priority = /\b(urgent|high priority|important|asap)\b/.test(n) ? 'high' : /\blow priority\b/.test(n) ? 'low' : null;
  const base = { raw, lang, n, amount, minutes, date: when?.iso || null, dateLabel: when?.label || '', time, priority };

  // “Hey Mira” / “Hi Mira” on its own is a greeting, not an empty command.
  if (!n) return { ...base, intent: /mira/i.test(raw) ? 'greeting' : 'none', slots: {} };

  /* ---------- period tracker (kept private) ---------- */
  if (/(cramp|period pain|bloating|backache|mood swing|tender breast)/.test(n) && !/\bnote\b|\btask\b/.test(n)) {
    const date = when?.iso || todayISO();
    return { ...base, intent: 'period.symptom', slots: { text: n, date } };
  }
  if (/(period|cycle|menstrual)/.test(n)) {
    if (/(when|next|predict|due|how many days)/.test(n) && !/(started|start|began|log|today)/.test(n)) {
      return { ...base, intent: 'period.info', slots: {} };
    }
    if (/(cramp|headache|fatigue|bloating|backache|nausea|acne|craving|insomnia|dizzy|mood swing|tender|symptom)/.test(n)) {
      return { ...base, intent: 'period.symptom', slots: { text: n, date: when?.iso || todayISO() } };
    }
    if (/(started|start|began|came|log|record|got my)/.test(n)) {
      const flow = /\bheavy\b/.test(n) ? 'heavy' : /\blight\b/.test(n) ? 'light' : 'medium';
      return { ...base, intent: 'period.log', slots: { date: when?.iso || todayISO(), flow } };
    }
    if (/(symptom|flow)/.test(n)) return { ...base, intent: 'period.symptom', slots: { text: n, date: when?.iso || todayISO() } };
  }

  /* ---------- finance summaries ---------- */
  if (/(how much|total|summary|summarise|summarize)/.test(n) && /(spend|spent|expense|income|earn|save|budget)/.test(n)) {
    const range = /last month/.test(n) ? 'last-month' : /last week/.test(n) ? 'last-week' : /this week/.test(n) ? 'week' : /today/.test(n) ? 'today' : 'month';
    return { ...base, intent: 'finance.summary', slots: { range } };
  }
  if (/(spend|spent|expense|expenses)/.test(n) && /(this month|last month|this week|today)/.test(n) && !amount) {
    return { ...base, intent: 'finance.summary', slots: { range: /last month/.test(n) ? 'last-month' : /this week/.test(n) ? 'week' : /today/.test(n) ? 'today' : 'month' } };
  }

  /* ---------- money in ---------- */
  if (amount && /(salary|income|received|received|earned|credited|got paid|freelance)/.test(n)) {
    const note = cleanPhrase(n.replace(/\b(salary|income|received|earned|credited|got|paid|freelance)\b/g, ' '));
    return { ...base, intent: 'finance.income', slots: { amount, note, date: when?.iso || todayISO(), text: n } };
  }

  /* ---------- money out ---------- */
  if (amount && /(spend|spent|expense|paid|pay|bought|buy|cost|ate|food|bill|recharge|petrol|rent|shopping)/.test(n)) {
    let desc = n
      .replace(/(?:₹|rs\.?|rupees?|inr)\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:k|thousand|lakh|lac|cr|crore)?\s*(?:₹|rs\.?|rupees?|inr)?/gi, ' ')
      .replace(/\b(spend|spent|expense|paid|pay|bought|buy|cost|add|of|for|on|i|my|today|yesterday|tomorrow|money|rupees?|a|an|the)\b/gi, ' ')
      .replace(/[^a-z0-9 ]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!desc) desc = /food|lunch|dinner|breakfast/.test(n) ? 'food' : '';
    return { ...base, intent: 'finance.add', slots: { amount, description: desc, text: n, date: when?.iso || todayISO() } };
  }
  if (/(add|log|record|new)\b.*\b(expense|spending)\b/.test(n)) {
    return { ...base, intent: 'finance.add', slots: { amount, description: cleanPhrase(n), text: n, date: when?.iso || todayISO() }, missing: amount ? null : 'amount' };
  }

  /* ---------- learning ---------- */
  if (/(studied|study|read|revised|learned|practised|practiced|watched)/.test(n) && (minutes || /lesson|course|topic|chapter/.test(n))) {
    let subject = n
      .replace(/\b(studied|study|read|revised|learned|practised|practiced|watched|for|about|today|yesterday|minutes?|mins?|hours?|hrs?|ம்|in|on|i|my|a|the)\b/gi, ' ')
      .replace(/\d+(?:\.\d+)?/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { ...base, intent: 'learning.session', slots: { minutes: minutes || 30, subject, date: when?.iso || todayISO(), text: n } };
  }
  if (/(topic|lesson|chapter|module)/.test(n) && /(completed|finished|done)/.test(n)) {
    const subject = cleanPhrase(n.replace(/\b(completed|finished|done|topic|lesson|chapter|module|in|of|the|my)\b/g, ' '));
    return { ...base, intent: 'learning.topic', slots: { subject, text: n } };
  }
  if (/(learning goal|study goal|new course|add course|start learning|learn)\b/.test(n) && /(add|create|start|new|goal|course)/.test(n)) {
    const subject = cleanPhrase(n.replace(/\b(learning|study|goal|course|learn|start|new|add|create|to)\b/g, ' '));
    return { ...base, intent: 'learning.goal', slots: { title: subject, text: n } };
  }

  /* ---------- notes ---------- */
  if (/(check off|tick off|mark|tick)\b/.test(n) && /(item|checklist|list|note|done|complete)/.test(n)) {
    const hint = noteHint(n);
    let item = cleanPhrase(n.replace(/\b(check off|tick off|mark|tick|as|done|completed|complete|item|checklist|list|in|my|the|note)\b/g, ' '));
    if (hint && item.endsWith(hint)) item = item.slice(0, -hint.length).trim();
    return { ...base, intent: 'note.checkDone', slots: { item, noteHint: hint, text: n }, missing: item ? null : 'item' };
  }
  if ((/(checklist|shopping list|grocery list|to-?buy)/.test(n) && /\b(add|put|include|append|tick|check off)\b/.test(n)) || /\badd\b.+\bto\b.+\b(note|list)\b/.test(n)) {
    const item = checklistItem(n) || cleanPhrase(n.replace(/\b(checklist|shopping list|grocery list|note|list|add|to|my|the)\b/g, ' '));
    if (item) {
      return { ...base, intent: 'note.check', slots: { item, noteHint: noteHint(n), text: n }, missing: null };
    }
  }
  if (/(open|find|show|search|where is)/.test(n) && /\bnote\b/.test(n)) {
    const hint = cleanPhrase(n.replace(/\b(open|find|show|search|where|is|note|my|the|about)\b/g, ' '));
    return { ...base, intent: 'note.find', slots: { query: hint, text: n }, missing: hint ? null : 'query' };
  }
  if (/\b(append|add)\b/.test(n) && /\bnote\b/.test(n)) {
    const content = appendText(n) || cleanPhrase(n.replace(/\b(append|add|note|my|the|to|in|about)\b/g, ' '));
    return { ...base, intent: 'note.append', slots: { content, noteHint: noteHint(n), text: n }, missing: content ? null : 'content' };
  }
  if (/\b(note|kurippu)\b/.test(n) && /(create|make|new|add|write)/.test(n)) {
    const title = cleanPhrase(n.replace(/\b(note|create|make|new|add|write|about|on)\b/g, ' ')) || 'Mira note';
    const folder = ['Personal', 'Work', 'Ideas', 'Study'].find((f) => n.includes(f.toLowerCase())) || '';
    return { ...base, intent: 'note.create', slots: { title, folder, text: n } };
  }

  /* ---------- calendar ---------- */
  if (/(meeting|appointment|event|book|schedule)/.test(n) && /(add|create|book|schedule|new|set up|tomorrow|today|at\s+\d)/.test(n)) {
    const title = cleanPhrase(n.replace(/\b(schedule|book|add|create|new|set up|organise|organize)\b/g, ' ')) || 'Event';
    const type = /meeting|appointment|call/.test(n) ? 'meeting' : /focus|deep work/.test(n) ? 'focus' : 'personal';
    return { ...base, intent: 'calendar.create', slots: { title: title.replace(/^\w/, (c) => c.toUpperCase()), date: when?.iso || todayISO(), time: time || '10:00', type, text: n }, missing: null };
  }
  if (/(upcoming|coming up|agenda|calendar)/.test(n) || /\bwhat('s| is)\b.*\bschedule\b/.test(n)) {
    return { ...base, intent: 'calendar.upcoming', slots: {} };
  }

  /* ---------- goals ---------- */
  if (/\b(goal|target)\b/.test(n) && /(add|create|new|set|save)/.test(n) && !/(update|increase|contribute|progress)\b/.test(n)) {
    const title = cleanPhrase(n.replace(/\b(goal|target|add|create|new|set|up|to|a)\b/g, ' ')) || 'New goal';
    return { ...base, intent: 'goal.create', slots: { title, target: amount || 100, text: n }, missing: null };
  }
  if (/\bgoal\b/.test(n) && /(increase|update|progress|add|contribute|reached)/.test(n)) {
    const progress = n.match(/(?:to|by)\s+(\d+(?:\.\d+)?)/);
    return { ...base, intent: 'goal.update', slots: { title: cleanPhrase(n.replace(/\b(goal|increase|update|progress|add|contribute|reached|to|by|my)\b/g, ' ')), value: progress ? Number(progress[1]) : null, text: n } };
  }

  /* ---------- habits ---------- */
  if (/\bhabit\b/.test(n) && /(progress|streak|how|rate|doing)/.test(n)) return { ...base, intent: 'habit.progress', slots: {} };
  if (/\bhabit\b/.test(n) && /(add|create|new|start|track)/.test(n)) {
    const name = cleanPhrase(n.replace(/\b(habit|add|create|new|start|track|daily|to|my)\b/g, ' '));
    return { ...base, intent: 'habit.create', slots: { name, text: n }, missing: name ? null : 'name' };
  }
  if (/(completed|finished|done|did|did my|went for|went to)/.test(n) &&
      /(workout|gym|run|walk|yoga|meditat|read|water|stretch|habit|exercise|skincare|journal)/.test(n) &&
      !/\btask\b/.test(n)) {
    const name = cleanPhrase(n.replace(/\b(completed|finished|done|did|my|the|today|i|a|went|for|to|habit|mark|as)\b/g, ' '));
    if (name) return { ...base, intent: 'habit.done', slots: { name, date: when?.iso || todayISO(), text: n } };
  }

  /* ---------- tasks ---------- */
  if (/(remind me|task|to-?do|need to|have to|remember to)/.test(n)) {
    const title = cleanPhrase(n.replace(/^(remind me to|remind me|add a task to|add a task|add task to|add task|create a task to|create a task|new task|task add|task|remember to|i need to|i have to)\s*/i, ''))
      .replace(/\b(task|todo|to-do|for me)\b/gi, ' ')
      .replace(/\s+/g, ' ').trim();
    const project = ['Product', 'Engineering', 'Design', 'Marketing', 'Growth', 'Finance', 'Personal'].find((p) => n.includes(p.toLowerCase())) || '';
    return { ...base, intent: 'task.create', slots: { title, due: when?.iso || todayISO(), dateLabel: when?.label || 'today', priority: priority || 'medium', project, text: n }, missing: title ? null : 'title' };
  }

  /* ---------- complete something ---------- */
  if (/(completed|finished|done|mark|tick)/.test(n)) {
    const target = cleanPhrase(n.replace(/\b(completed|finished|done|mark|tick|as|the|my|i|have|has|task|already)\b/g, ' '));
    if (target) {
      return { ...base, intent: 'complete', slots: { target, date: when?.iso || todayISO(), text: n }, missing: null };
    }
  }

  /* ---------- misc ---------- */
  if (/(hello|hi|hey)\b/.test(n) && n.length < 30) return { ...base, intent: 'greeting', slots: {} };
  if (/(help|what can you do|commands)/.test(n)) return { ...base, intent: 'help', slots: {} };

  return { ...base, intent: 'unknown', slots: { text: n } };
}

/** Next-step suggestion after a successful action. */
export const EXAMPLES = [
  'Add an expense of 250 rupees for food today',
  'Remind me to finish my design tomorrow',
  'Add milk to my shopping checklist',
  'I completed my workout',
  'I studied for 45 minutes today',
  'How much did I spend this month?',
  'Inniku food ku 150 rupees spend panniten',
  'Ennoda shopping note la vegetables add pannu',
];

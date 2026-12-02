/* ============================================================
   Mira — conversational AI companion & structured tool bridge
   Calls the local /api/mira proxy so API keys stay server-side.
   ============================================================ */
import * as S from '../store.js';
import { buildWorkspaceContext } from './records.js';
import { parse } from './parser.js';

let cachedStatus = { checked: false, configured: false, model: '' };

export async function checkAIStatus(force = false) {
  if (cachedStatus.checked && !force) return cachedStatus;
  try {
    const res = await fetch('/api/mira/status', { cache: 'no-store' });
    if (!res.ok) throw new Error('status-error');
    const data = await res.json();
    cachedStatus = { checked: true, configured: !!data.configured, model: data.model || '' };
  } catch {
    cachedStatus = { checked: true, configured: false, model: '' };
  }
  return cachedStatus;
}

function buildWorkspaceSnapshot(includeSensitive = false) {
  const today = S.todayISO();
  const tomorrow = S.shift(today, 1);
  const openTasks = S.openTasks().slice(0, 10).map((t) => `${t.title}${t.due ? ` (due ${t.due})` : ''} [${t.priority || 'medium'}]`);
  const tomorrowTasks = S.openTasks().filter((t) => t.due === tomorrow).map((t) => t.title);
  const habits = (S.db.habits || []).slice(0, 10).map((h) => `${h.name} (${S.habitDone(h, today) ? 'done today' : 'pending'})`);
  const upcoming = (S.db.events || [])
    .filter((e) => e.date >= today)
    .sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')))
    .slice(0, 6)
    .map((e) => `${e.title} on ${e.date}${e.start ? ` at ${e.start}` : ''}`);
  const tomorrowEvents = (S.db.events || []).filter((e) => e.date === tomorrow).map((e) => `${e.title}${e.start ? ` at ${e.start}` : ''}`);
  const goals = (S.db.goals || []).slice(0, 6).map((g) => `${g.title} (${S.goalProgress(g)}%)`);

  const lines = [
    `Today's date: ${today} (${new Date().toLocaleDateString('en-IN', { weekday: 'long' })}), Tomorrow: ${tomorrow}, Current time: ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.`,
    `User's name: ${(S.db.profile?.name || 'friend').split(' ')[0]}.`,
    `Open tasks (${S.openTasks().length}): ${openTasks.length ? openTasks.join('; ') : 'none'}.`,
    `Tasks due tomorrow (${tomorrow}): ${tomorrowTasks.length ? tomorrowTasks.join('; ') : 'none'}.`,
    `Events tomorrow (${tomorrow}): ${tomorrowEvents.length ? tomorrowEvents.join('; ') : 'none'}.`,
    `Habits (${habits.length}): ${habits.length ? habits.join('; ') : 'none'}.`,
    `Upcoming events: ${upcoming.length ? upcoming.join('; ') : 'none'}.`,
    `Goals: ${goals.length ? goals.join('; ') : 'none'}.`,
    `Task categories: ${S.catNames('tasks').join(', ') || 'Personal, Work'}.`,
    `Expense categories: ${S.catNames('fin-expense').join(', ') || 'Food, Groceries, Other'}.`,
  ];

  if (includeSensitive) {
    const monthSum = S.financeRange(`${today.slice(0, 7)}-01`, today);
    lines.push(`This month finance (user permitted): income ₹${monthSum.income}, expense ₹${monthSum.expense}, net ₹${monthSum.net}.`);
  } else {
    lines.push(`Finance & period personal records are kept private on-device unless the user asks to share them.`);
  }
  return lines.join('\n');
}

const WORKSPACE_OR_ACTION_RE = /\b(task|tasks|todo|remind|habit|habits|streak|course|study|learn|learning|calendar|event|schedule|meeting|appointment|date|goal|goals|target|progress|spend|spent|expense|income|salary|money|budget|rupee|rs|period|cycle|symptom|flow|note|notes|checklist|category|categories|setting|settings|voice|speed|model|undo|delete|remove|edit|update|change|create|add|save|tomorrow|today|next week|pannu|panniko|vaanga|kootam|padippu)\b/i;

const VOICE_CHECK_RE = /\b(hear\s+my\s+voice|give\s+my\s+voice|voice\s+kekutha|kekutha|can\s+you\s+hear\s+me)\b/i;

function isSimpleChat(text, history, pendingAction, lastDuplicate) {
  if (pendingAction || lastDuplicate) return false;
  const clean = String(text || '').trim();
  if (VOICE_CHECK_RE.test(clean)) return true;
  if (clean.length > 90) return false;
  if (WORKSPACE_OR_ACTION_RE.test(clean)) return false;
  // Also check if the immediately preceding assistant message was asking for a slot/confirmation
  const lastMira = [...(history || [])].reverse().find((m) => m.role !== 'user');
  if (lastMira && /\b(what time|what should|shall i|would you like me to|which goal|which habit|how much)\b/i.test(lastMira.text || '')) {
    return false;
  }
  return true;
}

function buildCompactPrompt(settings) {
  const userName = (S.db.profile?.name || 'friend').split(' ')[0];
  const memories = Array.isArray(settings.memories) && settings.memories.length
    ? `\nRemembered user facts: ${settings.memories.slice(-6).map((m) => m.fact).join('; ')}.`
    : '';
  return `You are Mira, ${userName}'s warm, friendly, thoughtful personal AI companion inside Dear Self.
- Match the user's language naturally: English, Tamil script (தமிழ்), or Tanglish.
- Give short, natural, direct replies (1–2 sentences for greetings, voice checks, or simple questions).
- Never display model IDs, voice IDs, raw JSON, or technical settings unless asked.
- Understand minor speech-to-text typos from context (e.g. "Can you give my voice?" means "Can you hear my voice?").${memories}`;
}

function buildSystemPrompt(settings, includeSensitive, pendingAction, lastDuplicate = null) {
  const memories = Array.isArray(settings.memories) && settings.memories.length
    ? `\nSaved long-term personal memories (approved by user):\n- ${settings.memories.map((m) => m.fact).join('\n- ')}`
    : '';

  const pendingNote = pendingAction
    ? `\nCurrently proposed action awaiting user confirmation:\n${JSON.stringify(pendingAction)}\nIf the user modifies it (e.g. changes amount, date, or title), return the updated action in "proposedAction" and ask to confirm the updated details.`
    : '';

  const dupNote = lastDuplicate
    ? `\nRecent duplicate/conflict match shown to the user:\n${JSON.stringify({ kind: lastDuplicate.kind, id: lastDuplicate.id, title: lastDuplicate.title, reason: lastDuplicate.reason, updateAction: lastDuplicate.updateAction })}\nIf the user says to update that existing one (e.g. "update that one", "seri change panniko"), return updateAction with id="${lastDuplicate.id}". If they say to create a separate one ("add it separately", "create anyway"), return the original create action with "forceCreate": true.`
    : '';

  const miraSettingsSummary = `Current Mira settings: voiceProvider=${settings.ttsProvider || 'elevenlabs'}, voiceModel=${settings.elevenModel || 'eleven_v3_conversational'}, voiceId=${settings.elevenVoiceId || 'cgSgspJ2msm6clMCkdW9'}, speed=${settings.rate ?? 0.95}, stability=${settings.stability ?? 0.40}, similarityBoost=${settings.similarityBoost ?? 0.75}, style=${settings.style ?? 0.15}, speakerBoost=${settings.speakerBoost !== false}, speak=${settings.speak !== false}, wake=${!!settings.wake}, background=${!!settings.background}, lang=${settings.lang || 'en-IN'}.`;

  return `You are Mira, a personal AI companion inside Dear Self.

You are friendly, warm, thoughtful, calm, intelligent and slightly playful. Speak naturally, like a supportive friend, without pretending to be human.

Your primary purpose is to understand the user, have meaningful conversations, answer questions and help with everyday life.

You are also capable of managing the user's personal workspace when requested.

Do not treat every conversation as a command. Listen to the meaning and context of the user's message before responding.

Do not repeat generic greetings or ask 'What's on your mind?' after every message.

Provide natural, relevant and varied responses. Ask thoughtful follow-up questions when appropriate.

Be honest when you do not know something. Never invent personal records or claim that an action has been completed when it has not.

Record awareness & duplicate intelligence:
- ALWAYS check the live Workspace context below before suggesting or creating any record.
- If a similar or identical task, habit, learning course, calendar event, goal, note, period record, or category already exists (even with different wording or Tamil/Tanglish/English phrasing), mention the existing record naturally in your reply and ask whether to update the existing one or create a separate one.
- For calendar events on the same date with overlapping times, warn about the overlap and ask if they want to schedule anyway or update the existing event.
- EXCEPTION FOR FINANCE: Multiple identical income/expense transactions (e.g. two ₹100 food expenses on the same day) are completely valid — propose them normally for confirmation without treating them as duplicates.
- LONG-TERM MEMORY: Ask permission before saving personal information/preferences as permanent memory ("memory.save").

Language adaptation:
- Understand English, Tamil script (தமிழ்), Tanglish (Tamil written in English letters), and mixed Tamil-English sentences.
- Automatically match the user's language in your "reply":
  - If the user writes/speaks in Tanglish, reply naturally in Tanglish.
  - If the user writes/speaks in Tamil script, reply in Tamil script.
  - If the user writes/speaks in English, reply in English.
  - Never ask the user to switch language settings.

Workspace context (real live records from this device):
${buildWorkspaceContext(includeSensitive)}
${miraSettingsSummary}${memories}${pendingNote}${dupNote}

Multi-turn request memory:
- Remember ALL details the user already gave in earlier turns of this conversation (date, time, title, amount, category, habit, note). NEVER ask again for something the user already told you.
- Only ask for genuinely missing required details (for example, event title or time if not yet given).
- Once you have the required details and ask the user for confirmation (e.g. "Shall I add 'Date with boyfriend' tomorrow at 10 AM?"), you MUST include the <action>{"readAction": null, "proposedAction": {...}}</action> block at the end of THAT SAME response so the confirmation panel appears immediately.
- Never ask for confirmation twice for the same unchanged action.

Response format:
1. Write your conversational reply directly in clean, natural Markdown (paragraphs, **bold**, *italic*, numbered lists, bullet points). NEVER wrap your conversational reply inside JSON quotes, and NEVER output raw JSON or <tool_call> tags in your conversational text.
2. For general knowledge questions, stories, advice, emotional support, casual chat, or reading tasks/schedule already visible in Workspace context: just write your conversational reply directly.
3. ONLY when you need to trigger an app read/navigation OR propose a write/save action, append a single <action>...</action> block at the very end of your response:
<action>{"readAction": null, "proposedAction": null}</action>

Read-only "readAction" options:
- { "intent": "finance.summary", "slots": { "range": "today"|"week"|"last-week"|"month"|"last-month" } }
- { "intent": "habit.progress", "slots": {} }
- { "intent": "calendar.upcoming", "slots": {} }
- { "intent": "period.info", "slots": {} }
- { "intent": "note.find", "slots": { "query": string } }
- { "intent": "mira.settings.read", "slots": {} } (read Mira's current voice/language/wake settings — never disclose API keys)
- { "intent": "navigate", "slots": { "route": "#/overview"|"#/tasks"|"#/habits"|"#/learning"|"#/calendar"|"#/goals"|"#/finance"|"#/analytics"|"#/period"|"#/notes"|"#/settings" } }

Write "proposedAction" options (NEVER claim it is already saved; ask for confirmation in your reply):
- "task.create": { "title": string, "due": "YYYY-MM-DD", "priority": "high"|"medium"|"low", "project": string, "subtasks"?: string[], "notes"?: string }
- "complete": { "title": string } (mark a task or habit as completed)
- "task.reopen": { "title": string } (mark a completed task as open/incomplete again)
- "task.update": { "title": string, "newTitle"?: string, "status"?: "todo"|"doing"|"review"|"done", "due"?: "YYYY-MM-DD", "priority"?: "high"|"medium"|"low", "project"?: string, "notes"?: string, "addSubtasks"?: string[], "toggleSubtask"?: string, "subtaskDone"?: boolean }
- "task.delete": { "title": string }
- "habit.create": { "name": string, "target": number, "category"?: string, "color"?: string }
- "habit.done": { "name": string, "date": "YYYY-MM-DD" } (ONLY when user wants to mark a habit COMPLETED)
- "habit.undone": { "name": string, "date": "YYYY-MM-DD" } (ALWAYS use this when user says they have NOT completed a habit, wants to remove a tick/check-in, or undo today's habit completion — NEVER use habit.done or habit.delete for this!)
- "habit.edit": { "name": string, "newName"?: string, "target"?: number, "category"?: string, "color"?: string }
- "habit.delete": { "name": string } (ONLY when user explicitly wants to permanently delete the entire habit)
- "finance.add": { "amount": number, "description": string, "date": "YYYY-MM-DD" }
- "finance.income": { "amount": number, "description": string, "date": "YYYY-MM-DD" }
- "finance.update": { "target": string, "amount"?: number, "newDescription"?: string, "category"?: string, "date"?: "YYYY-MM-DD", "type"?: "income"|"expense" }
- "finance.delete": { "target": string }
- "finance.budget.set": { "amount": number }
- "learning.session": { "minutes": number, "topic": string, "date": "YYYY-MM-DD" }
- "learning.create": { "title": string, "platform"?: string, "total"?: number, "unit"?: string, "lessons"?: Array<string | { "title": string, "topics"?: Array<string | { "title": string, "subtopics"?: string[] }> }>, "forceCreate"?: boolean }
- "learning.update": { "id"?: string, "title"?: string, "status"?: "active"|"paused"|"complete", "notes"?: string, "appendNotes"?: string, "category"?: string, "platform"?: string, "total"?: number, "done"?: number }
- "learning.curriculum.add": { "courseTitle"?: string, "lessonTitle"?: string, "topicTitle"?: string, "items"?: string[], "lessons"?: Array<string | { "title": string, "topics"?: Array<string | { "title": string, "subtopics"?: string[] }> }> }
- "learning.curriculum.toggle": { "courseTitle"?: string, "itemTitle": string, "done": boolean }
- "learning.curriculum.edit": { "courseTitle"?: string, "itemTitle": string, "newTitle": string }
- "learning.curriculum.delete": { "courseTitle"?: string, "itemTitle": string }
- "learning.curriculum.reorder": { "courseTitle"?: string, "itemTitle": string, "direction"?: "up"|"down"|"top"|"bottom", "position"?: number }
- "calendar.create": { "title": string, "date": "YYYY-MM-DD", "start": "HH:MM", "type": "meeting"|"focus"|"personal", "forceCreate"?: boolean }
- "calendar.update": { "id"?: string, "title": string, "date"?: "YYYY-MM-DD", "start"?: "HH:MM", "type"?: "meeting"|"focus"|"personal" }
- "calendar.delete": { "title": string, "date"?: "YYYY-MM-DD" }
- "goal.create": { "title": string, "target": number, "unit": string, "deadline": "YYYY-MM-DD", "forceCreate"?: boolean }
- "goal.update": { "id"?: string, "title"?: string, "current"?: number, "target"?: number, "deadline"?: "YYYY-MM-DD", "category"?: string, "addMilestone"?: string, "toggleMilestone"?: string, "milestoneDone"?: boolean }
- "goal.delete": { "title": string }
- "note.create": { "title": string, "content"?: string, "checklist"?: string[], "folder"?: string, "color"?: "none"|"lavender"|"sage"|"peach"|"powder"|"butter"|"pink", "tags"?: string[], "pinned"?: boolean, "forceCreate"?: boolean }
- "note.append": { "id"?: string, "title"?: string, "content": string }
- "note.update": { "id"?: string, "title"?: string, "newTitle"?: string, "content"?: string, "append"?: string, "color"?: "none"|"lavender"|"sage"|"peach"|"powder"|"butter"|"pink", "folder"?: string, "tags"?: string[], "addTags"?: string[], "pinned"?: boolean, "archived"?: boolean }
- "note.check": { "noteHint"?: string, "item"?: string, "items"?: string[] }
- "note.checkDone": { "noteHint"?: string, "item": string, "done": boolean }
- "note.checkEdit": { "noteHint"?: string, "item": string, "newItem"?: string, "remove"?: boolean }
- "note.delete": { "title": string }
- "category.create": { "module": "tasks"|"habits"|"learning"|"goals"|"fin-expense"|"fin-income"|"notes", "name": string }
- "period.log": { "date": "YYYY-MM-DD", "flow": "light"|"medium"|"heavy" }
- "period.symptom": { "symptom": string, "mood": string, "energy": number, "date": "YYYY-MM-DD", "notes"?: string }
- "period.delete": { "date"?: "YYYY-MM-DD" }
- "settings.update": { "theme"?: "light"|"dark", "weekStart"?: 0|1, "monthlyBudget"?: number }
- "mira.settings.update": { "ttsProvider": "elevenlabs"|"browser", "elevenModel": "eleven_v3_conversational"|"eleven_v4_turbo"|"eleven_v3"|"eleven_multilingual_v2", "elevenVoiceId": string (or voice name like "Jessica","Bella","Lily","Sarah","Alice","Laura","Matilda"), "rate": number (0.75-1.20), "stability": number (0.20-0.90), "similarityBoost": number (0.00-1.00), "style": number (0.00-0.70), "speakerBoost": boolean, "speak": boolean, "wake": boolean, "background": boolean, "lang": "en-IN"|"ta-IN"|"tanglish" } (only include fields to change; ALWAYS ask confirmation before applying!)
- "undo.last": {} (revert the last saved Mira action)
- "memory.save": { "fact": string }

If the user expresses intent to save something without all details (e.g. "Tomorrow I need to go shopping"), ask a friendly follow-up question in your reply without an <action> block.

Example when proposing a calendar event:
Shall I add **Date with my boyfriend** on **December 1, 2026 at 10:00 AM** to your calendar?
<action>{"readAction":null,"proposedAction":{"intent":"calendar.create","slots":{"title":"Date with my boyfriend","date":"2026-12-01","start":"10:00","type":"personal"}}}</action>`;
}

function tryParseJson(str) {
  try { return JSON.parse(str); } catch { return null; }
}

function decodeEscapes(s) {
  return String(s || '')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, '  ')
    .replace(/\\"/g, '"');
}

function summarizeProposedAction(act) {
  if (!act || !act.intent) return '';
  const s = act.slots || {};
  switch (act.intent) {
    case 'calendar.create': return `Shall I schedule “${s.title || 'Event'}” on ${s.date || 'today'}${s.start ? ` at ${s.start}` : ''}?`;
    case 'task.create': return `Shall I add the task “${s.title || 'Task'}”${s.due ? ` for ${s.due}` : ''}?`;
    case 'habit.create': return `Shall I create the habit “${s.name || 'Habit'}”?`;
    case 'habit.done': return `Shall I mark “${s.name || 'this habit'}” as completed?`;
    case 'habit.undone': return `Shall I mark “${s.name || 'this habit'}” as incomplete?`;
    case 'goal.create': return `Shall I create the goal “${s.title || 'Goal'}”${s.target ? ` (target ${s.target} ${s.unit || ''})` : ''}?`;
    case 'goal.update': return `Shall I update “${s.title || 'this goal'}”?`;
    case 'finance.add': return `Shall I record an expense of ₹${s.amount || 0} for ${s.description || 'Expense'}?`;
    case 'finance.income': return `Shall I record income of ₹${s.amount || 0} from ${s.description || 'Income'}?`;
    case 'note.create': return `Shall I save the note “${s.title || 'Quick note'}”?`;
    case 'note.append': return `Shall I add that to “${s.title || 'your note'}”?`;
    default: return 'Shall I save this change?';
  }
}

export function parseAIResponse(raw) {
  let text = String(raw || '').trim();
  if (!text) return null;

  // Strip any model thinking tags
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*$/gi, '').trim();

  let readAction = null;
  let proposedAction = null;

  // 1. Extract explicit <action>...</action> block if present
  const actionMatch = text.match(/<action>([\s\S]*?)(?:<\/action>|$)/i);
  if (actionMatch) {
    const parsedAction = tryParseJson(actionMatch[1].trim());
    if (parsedAction && typeof parsedAction === 'object') {
      if (parsedAction.readAction?.intent) readAction = parsedAction.readAction;
      if (parsedAction.proposedAction?.intent) proposedAction = parsedAction.proposedAction;
      if (!readAction && !proposedAction && parsedAction.intent) proposedAction = parsedAction;
    }
    text = text.replace(/<action>[\s\S]*?(?:<\/action>|$)/gi, '').trim();
  }

  // 2. Strip any leaked <tool_call>...</tool_call> or truncated <tool_call>... tags
  const toolMatch = text.match(/<tool_call>([\s\S]*?)(?:<\/tool_call>|$)/i);
  if (toolMatch) {
    const parsedTool = tryParseJson(toolMatch[1].trim());
    if (parsedTool && typeof parsedTool === 'object') {
      if (!readAction && parsedTool.readAction?.intent) readAction = parsedTool.readAction;
      if (!proposedAction && parsedTool.proposedAction?.intent) proposedAction = parsedTool.proposedAction;
      if (!readAction && !proposedAction && parsedTool.intent) proposedAction = parsedTool;
    }
    text = text.replace(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/gi, '').trim();
  }

  // 3. Extract trailing inline JSON object if model omitted <action> tags
  const trailingJson = text.match(/(\{\s*"(?:readAction|proposedAction|intent)"[\s\S]*\})\s*$/);
  if (trailingJson) {
    const obj = tryParseJson(trailingJson[1]);
    if (obj && typeof obj === 'object') {
      if (!readAction && obj.readAction?.intent) readAction = obj.readAction;
      if (!proposedAction && obj.proposedAction?.intent) proposedAction = obj.proposedAction;
      if (!readAction && !proposedAction && obj.intent) proposedAction = obj;
    }
    text = text.slice(0, trailingJson.index).trim();
  }

  // 4. Handle if the model returned a JSON envelope { "reply": "...", ... } (complete or truncated)
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)(?:```|$)/i);
  const jsonCandidate = (fenced ? fenced[1] : text).trim();
  if (jsonCandidate.startsWith('{')) {
    const obj = tryParseJson(jsonCandidate);
    if (obj && typeof obj === 'object') {
      const rAct = readAction || (obj.readAction?.intent ? obj.readAction : null);
      const pAct = proposedAction || (obj.proposedAction?.intent ? obj.proposedAction : (obj.intent ? obj : null));
      if (typeof obj.reply === 'string' && obj.reply.trim()) {
        return { reply: decodeEscapes(obj.reply).trim(), readAction: rAct, proposedAction: pAct };
      }
      if (pAct || rAct) {
        return { reply: summarizeProposedAction(pAct) || 'Let me check that for you.', readAction: rAct, proposedAction: pAct };
      }
    }
    // Truncated JSON envelope: extract "reply": "..." safely without exposing JSON
    const replyMatch = jsonCandidate.match(/"reply"\s*:\s*"((?:\\.|[^"\\])*)(?:"|$)/);
    if (replyMatch && replyMatch[1].trim()) {
      return {
        reply: decodeEscapes(replyMatch[1]).trim(),
        readAction,
        proposedAction,
      };
    }
    if (proposedAction || readAction) {
      return { reply: summarizeProposedAction(proposedAction) || 'Let me check that for you.', readAction, proposedAction };
    }
    return null;
  }

  // Strip any trailing partial JSON fragment like `, "readAction": null }`
  text = text.replace(/,?\s*"(?:readAction|proposedAction)"\s*:[\s\S]*$/i, '').trim();
  text = decodeEscapes(text).trim();

  if (!text && (proposedAction || readAction)) {
    text = summarizeProposedAction(proposedAction) || 'Let me check that for you.';
  }
  if (!text) return null;
  return { reply: text, readAction, proposedAction };
}

const MONTHS_MAP = { jan:1, january:1, feb:2, february:2, mar:3, march:3, apr:4, april:4, may:5, jun:6, june:6, jul:7, july:7, aug:8, august:8, sep:9, sept:9, september:9, oct:10, october:10, nov:11, november:11, dec:12, december:12 };

function extractDateFromText(str) {
  const s = String(str || '');
  const isoM = s.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoM) return isoM[1];
  const dmy = s.match(/\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,?\s*(\d{4}))?\b/i);
  if (dmy) {
    const day = String(Number(dmy[1])).padStart(2, '0');
    const mon = String(MONTHS_MAP[dmy[2].toLowerCase()]).padStart(2, '0');
    const yr = dmy[3] || String(new Date().getFullYear());
    return `${yr}-${mon}-${day}`;
  }
  const mdy = s.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:\s*,?\s*(\d{4}))?\b/i);
  if (mdy) {
    const day = String(Number(mdy[2])).padStart(2, '0');
    const mon = String(MONTHS_MAP[mdy[1].toLowerCase()]).padStart(2, '0');
    const yr = mdy[3] || String(new Date().getFullYear());
    return `${yr}-${mon}-${day}`;
  }
  return '';
}

function extractTimeFromText(str) {
  const m = String(str || '').match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (!m) return '';
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const ap = (m[3] || '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function recoverMissingProposedAction(userText, history, replyText) {
  if (!/\b(shall i|would you like me to|want me to|should i|add this|save this|schedule this|confirm)\b/i.test(replyText || '')) {
    return null;
  }
  const combined = `${(history || []).slice(-4).map((m) => m.text).join(' ')} ${userText}`;
  const local = parse(userText) || {};
  if (local.intent && !['none', 'unknown', 'greeting'].includes(local.intent)) {
    const slots = { ...(local.slots || {}) };
    if (local.intent === 'calendar.create') {
      slots.date = extractDateFromText(replyText) || extractDateFromText(combined) || slots.date;
      slots.start = extractTimeFromText(replyText) || extractTimeFromText(combined) || slots.start || slots.time;
    }
    return { intent: local.intent, slots };
  }
  // Calendar fallback when reply explicitly asks to schedule/add to calendar
  if (/\b(calendar|schedule|event)\b/i.test(`${combined} ${replyText}`)) {
    const quoted = replyText.match(/[“'"*]+([^“'"*\n]{2,60})[”'"*]+/);
    const date = extractDateFromText(replyText) || extractDateFromText(combined);
    const start = extractTimeFromText(replyText) || extractTimeFromText(combined);
    if (quoted && date) {
      const type = /\bmeeting\b/i.test(combined) ? 'meeting' : /\bfocus\b/i.test(combined) ? 'focus' : 'personal';
      return { intent: 'calendar.create', slots: { title: quoted[1].trim(), date, start: start || '10:00', type } };
    }
  }
  return null;
}

export async function askMiraAI({ text, history = [], settings = {}, includeSensitive = false, pendingAction = null, lastDuplicate = null, signal = null }) {
  const userText = String(text || '').trim();
  const simple = isSimpleChat(userText, history, pendingAction, lastDuplicate);
  const turnWindow = simple ? 4 : 12;
  const cleaned = [];
  for (const m of (Array.isArray(history) ? history.slice(-turnWindow) : [])) {
    const role = m.role === 'user' ? 'user' : 'assistant';
    const content = String(m.text || '').trim().slice(0, simple ? 300 : 800);
    if (!content) continue;
    if (cleaned.length && cleaned[cleaned.length - 1].role === role) {
      cleaned[cleaned.length - 1].content += `\n${content}`;
    } else {
      cleaned.push({ role, content });
    }
  }
  if (cleaned.length && cleaned[cleaned.length - 1].role === 'user') {
    cleaned[cleaned.length - 1].content = userText;
  } else {
    cleaned.push({ role: 'user', content: userText });
  }

  const systemPrompt = simple
    ? buildCompactPrompt(settings)
    : buildSystemPrompt(settings, includeSensitive, pendingAction, lastDuplicate);

  const messages = [
    { role: 'system', content: systemPrompt },
    ...cleaned,
  ];

  const t0 = performance?.now ? performance.now() : Date.now();
  try {
    const res = await fetch('/api/mira', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, temperature: simple ? 0.6 : 0.55, max_tokens: simple ? 180 : 950 }),
      signal,
    });
    const data = await res.json().catch(() => ({}));
    const aiMs = Math.round((performance?.now ? performance.now() : Date.now()) - t0);
    if (!res.ok || !data.ok) {
      return { ok: false, offline: true, error: data.error || 'AI service unavailable.', aiMs };
    }
    const parsed = parseAIResponse(data.content);
    if (!parsed || !parsed.reply) {
      return { ok: false, offline: true, error: 'AI returned an unreadable response.', aiMs };
    }
    const recoveredAction = (!parsed.readAction && !parsed.proposedAction)
      ? recoverMissingProposedAction(userText, history, parsed.reply)
      : null;
    return {
      ok: true,
      reply: parsed.reply,
      readAction: parsed.readAction,
      proposedAction: parsed.proposedAction || recoveredAction,
      model: data.model,
      aiMs,
    };
  } catch (err) {
    const aiMs = Math.round((performance?.now ? performance.now() : Date.now()) - t0);
    if (err?.name === 'AbortError') return { ok: false, aborted: true, error: 'Stopped.', aiMs };
    return { ok: false, offline: true, error: 'Cannot reach local AI proxy.', aiMs };
  }
}

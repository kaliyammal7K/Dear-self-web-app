/* ============================================================
   Mira — intelligent & deterministic bulk syllabus parser
   Separates user instructions, course metadata, and actual
   Lesson -> Topic -> Subtopic curriculum without AI truncation.
   ============================================================ */
import * as S from '../store.js';

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0B80-\u0BFF ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const INSTRUCTION_RE = /^(?:hey\s+mira[,\s]*)?(?:please\s+)?(?:add|import|update|put|append|load|create)\s+(?:this\s+|the\s+)?(?:syllabus|curriculum|outline|lessons?|topics?|content)?\s*(?:to|into|for|in)\s+(?:my\s+|the\s+)?["“]?([^"”:\n]+?)["”]?\s*(?:course)?\s*:?\s*$/i;
const SYLLABUS_TITLE_RE = /^(?:here\s+is\s+(?:my|the)\s+)?["“]?([^"”:\n]{2,60}?)["”]?\s+(?:syllabus|curriculum|outline)\s*:?\s*$/i;

const BOUNDARY_RE = /^(?:here\s+is\s+(?:my|the)\s+(?:complete\s+|full\s+)?(?:course\s+)?(?:syllabus|curriculum|outline)|(?:course\s+)?(?:syllabus|curriculum|outline)(?:\s+starts?\s+below)?|below\s+is\s+(?:my|the)\s+(?:complete\s+)?(?:syllabus|curriculum))\s*:?\s*$/i;
const PREAMBLE_SECTION_RE = /^(?:requirements?|instructions?|rules?|guidelines?|import\s+requirements?|formatting\s+rules?)\s*:?\s*$/i;
const CONVERSATIONAL_PREAMBLE_RE = /^(?:i\s+will\s+provide|i['’]m\s+providing|create\s+a\s+new\s+course|update\s+my\s+course|please\s+(?:create|import|add|maintain|preserve|keep|show|calculate|do\s+not)|do\s+not\s+(?:skip|summarize|rename|omit|add\s+instructions)|maintain\s+the\s+exact|preserve\s+all|add\s+individual\s+completion|keep\s+all\s+items|calculate\s+course\s+progress|show\s+the\s+total|import\s+everything)\b/i;

const META_PATTERNS = [
  { key: 'courseQuery', re: /^(?:course(?:\s+name|\s+title)?|subject|title)\s*:\s*(.+)$/i },
  { key: 'category', re: /^category\s*:\s*(.+)$/i },
  { key: 'provider', re: /^(?:provider|platform|author|instructor)\s*:\s*(.+)$/i },
  { key: 'learningType', re: /^(?:learning\s+type|type|format)\s*:\s*(.+)$/i },
  { key: 'status', re: /^status\s*:\s*(.+)$/i },
  { key: 'description', re: /^description\s*:\s*(.+)$/i },
  { key: 'notes', re: /^(?:course\s+)?notes?\s*:\s*(.+)$/i },
];

function normalizeStatus(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (/complete|done|finished/.test(s)) return 'complete';
  if (/pause|hold/.test(s)) return 'paused';
  return 'active';
}

function stripBullet(line) {
  return line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^[-*•–—]\s+/, '')
    .replace(/^\[\s*[xX ]?\s*\]\s+/, '')
    .trim();
}

function matchMetadataLine(cleanLine) {
  for (const { key, re } of META_PATTERNS) {
    const m = cleanLine.match(re);
    if (m) {
      let val = m[1].trim().replace(/^["“]|["”]$/g, '').trim();
      if (key === 'status') val = normalizeStatus(val);
      return { key, value: val };
    }
  }
  return null;
}

function isExplicitCurriculumStart(trimmed, clean) {
  if (/^(?:#{1,6})\s+/.test(trimmed)) return true;
  if (/^(?:lesson|chapter|module|unit|section|part)\s*(?::\s*)?\d+/i.test(clean)) return true;
  if (/^(?:lesson|chapter|module|unit)\s*:/i.test(clean)) return true;
  if (/^(?:topic|subtopic)\s*(?::\s*)?\d+/i.test(clean)) return true;
  if (/^\d+\.\d+(?:\.\d+)?\b/.test(clean)) return true;
  return false;
}

function classifyCurriculumLine(rawLine, indentStack) {
  const expanded = rawLine.replace(/\t/g, '  ');
  const indent = expanded.search(/\S/);
  const trimmed = expanded.trim();
  const clean = stripBullet(trimmed);
  if (!clean) return null;

  // 1. Explicit level keywords (supports "Lesson 1:", "Lesson: 1.", "Chapter 1:", "Module 1:", "Topic 1.1:", "Topic: 1.1", "Subtopic 1.1.1:")
  if (/^(?:lesson|chapter|module|unit|section|part)\b/i.test(clean)) {
    return { level: 0, indent, title: clean, explicit: true };
  }
  if (/^topic\b/i.test(clean)) {
    return { level: 1, indent, title: clean, explicit: true };
  }
  if (/^subtopic\b/i.test(clean)) {
    return { level: 2, indent, title: clean, explicit: true };
  }

  // 2. Markdown headings
  const mdMatch = trimmed.match(/^(#{1,6})\s+/);
  if (mdMatch) {
    const h = mdMatch[1].length;
    return { level: h <= 2 ? 0 : h === 3 ? 1 : 2, indent, title: clean, explicit: true };
  }

  // 3. Multi-level numbering (e.g. 1.1.1, 1.1, 1.)
  if (/^\d+\.\d+\.\d+\b/.test(clean)) return { level: 2, indent, title: clean, explicit: true };
  if (/^\d+\.\d+\b/.test(clean)) return { level: 1, indent, title: clean, explicit: true };
  if (/^\d+[.)]\s+/.test(clean) && indent === 0) return { level: 0, indent, title: clean, explicit: true };

  // 4. Indentation stack fallback
  while (indentStack.length && indent < indentStack[indentStack.length - 1]) {
    indentStack.pop();
  }
  if (!indentStack.length || indent > indentStack[indentStack.length - 1]) {
    indentStack.push(indent);
  }
  const level = Math.min(2, indentStack.length - 1);
  return { level, indent, title: clean, explicit: false };
}

function tryParseJsonSyllabus(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  if (!candidate.startsWith('{') && !candidate.startsWith('[')) return null;
  let obj;
  try { obj = JSON.parse(candidate); } catch { return null; }
  const rawLessons = Array.isArray(obj) ? obj : (Array.isArray(obj?.lessons) ? obj.lessons : null);
  if (!rawLessons || !rawLessons.length) return null;

  const lessons = rawLessons.map((l) => {
    if (typeof l === 'string') return { title: l.trim(), topics: [] };
    const title = String(l?.title || l?.name || '').trim();
    if (!title) return null;
    const topics = Array.isArray(l.topics) ? l.topics.map((t) => {
      if (typeof t === 'string') return { title: t.trim(), subtopics: [] };
      const tt = String(t?.title || t?.name || '').trim();
      if (!tt) return null;
      const subtopics = Array.isArray(t.subtopics)
        ? t.subtopics.map((s) => {
            const st = typeof s === 'string' ? s.trim() : String(s?.title || s?.name || '').trim();
            return st ? { title: st } : null;
          }).filter(Boolean)
        : [];
      return { title: tt, subtopics };
    }).filter(Boolean) : [];
    return { title, topics };
  }).filter(Boolean);

  if (!lessons.length) return null;
  const metadata = {
    courseQuery: String(obj?.course || obj?.courseName || obj?.title || '').trim(),
    category: String(obj?.category || '').trim(),
    provider: String(obj?.provider || obj?.platform || '').trim(),
    learningType: String(obj?.learningType || obj?.type || '').trim(),
    status: obj?.status ? normalizeStatus(obj.status) : 'active',
    description: String(obj?.description || '').trim(),
    notes: String(obj?.notes || '').trim(),
  };
  return { courseQuery: metadata.courseQuery, lessons, metadata, excludedCount: 0, ambiguousItems: [] };
}

/**
 * Detects & parses a structured syllabus (JSON, Markdown, numbered, or indented).
 * Separates User Instructions, Course Metadata, and Actual Curriculum.
 */
export function parseBulkSyllabus(rawText) {
  const text = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!text) return null;

  const jsonParsed = tryParseJsonSyllabus(text);
  if (jsonParsed) return jsonParsed;

  const lines = text.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim().length > 0);
  if (lines.length < 3) return null;

  const metadata = {
    courseQuery: '',
    category: '',
    provider: '',
    learningType: '',
    status: 'active',
    description: '',
    notes: '',
  };

  let excludedCount = 0;

  // Pre-scan for an explicit syllabus boundary marker (e.g., "Here is my complete syllabus:")
  let boundaryIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const clean = stripBullet(lines[i].trim());
    if (BOUNDARY_RE.test(clean)) {
      boundaryIdx = i;
      break;
    }
  }

  let startIdx = 0;
  if (boundaryIdx >= 0) {
    // Everything up to and including the boundary marker is preamble/metadata/instructions
    for (let i = 0; i <= boundaryIdx; i++) {
      const trimmed = lines[i].trim();
      const clean = stripBullet(trimmed);
      const instr = trimmed.match(INSTRUCTION_RE);
      if (instr && !metadata.courseQuery) metadata.courseQuery = instr[1].trim();
      const meta = matchMetadataLine(clean);
      if (meta && meta.value) metadata[meta.key] = meta.value;
      excludedCount += 1;
    }
    startIdx = boundaryIdx + 1;
  } else {
    // No explicit boundary marker: inspect leading instruction / metadata / requirement lines
    const first = lines[0].trim();
    const instr = first.match(INSTRUCTION_RE);
    const syl = first.match(SYLLABUS_TITLE_RE);
    if (instr) {
      metadata.courseQuery = instr[1].trim();
      excludedCount += 1;
      startIdx = 1;
    } else if (syl) {
      metadata.courseQuery = syl[1].trim();
      excludedCount += 1;
      startIdx = 1;
    }
  }

  const remaining = lines.slice(startIdx);
  if (remaining.length < 2) return null;

  const indentStack = [];
  const lessons = [];
  const ambiguousItems = [];
  let curLesson = null;
  let curTopic = null;
  let inSyllabus = boundaryIdx >= 0;
  let inRequirements = false;

  for (let i = 0; i < remaining.length; i++) {
    const rawLine = remaining[i];
    const trimmed = rawLine.trim();
    const clean = stripBullet(trimmed);
    if (!clean) continue;

    // Metadata lines before curriculum items start (e.g. "Course: Modern Frontend Development" right after boundary)
    if (!curLesson) {
      const meta = matchMetadataLine(clean);
      if (meta) {
        if (meta.value) metadata[meta.key] = meta.value;
        excludedCount += 1;
        continue;
      }
      if (BOUNDARY_RE.test(clean)) {
        inSyllabus = true;
        inRequirements = false;
        excludedCount += 1;
        continue;
      }
      if (PREAMBLE_SECTION_RE.test(clean)) {
        inRequirements = true;
        excludedCount += 1;
        continue;
      }
    }

    const explicitStart = isExplicitCurriculumStart(trimmed, clean);

    if (!inSyllabus) {
      if (explicitStart) {
        inSyllabus = true;
        inRequirements = false;
      } else if (inRequirements || CONVERSATIONAL_PREAMBLE_RE.test(clean)) {
        excludedCount += 1;
        continue;
      } else {
        // Check if this looks like the start of a structural list (followed by indented children)
        const nextLine = remaining[i + 1] || '';
        const curIndent = rawLine.replace(/\t/g, '  ').search(/\S/);
        const nextIndent = nextLine.replace(/\t/g, '  ').search(/\S/);
        if (nextIndent > curIndent && !CONVERSATIONAL_PREAMBLE_RE.test(clean)) {
          inSyllabus = true;
        } else {
          excludedCount += 1;
          continue;
        }
      }
    }

    // Even inside syllabus, catch standalone metadata lines if they appear before any lesson
    if (!curLesson && matchMetadataLine(clean)) {
      const meta = matchMetadataLine(clean);
      if (meta.value) metadata[meta.key] = meta.value;
      excludedCount += 1;
      continue;
    }

    const parsed = classifyCurriculumLine(rawLine, indentStack);
    if (!parsed) continue;

    // Flag suspicious unnumbered conversational/instructional sentences as ambiguous for review
    if (!parsed.explicit && CONVERSATIONAL_PREAMBLE_RE.test(parsed.title)) {
      ambiguousItems.push(parsed.title);
      excludedCount += 1;
      continue;
    }

    if (parsed.level === 0 || !curLesson) {
      curLesson = { title: parsed.title, topics: [] };
      lessons.push(curLesson);
      curTopic = null;
    } else if (parsed.level === 1 || !curTopic) {
      curTopic = { title: parsed.title, subtopics: [] };
      curLesson.topics.push(curTopic);
    } else {
      curTopic.subtopics.push({ title: parsed.title });
    }
  }

  const counts = countCurriculumItems(lessons);
  if (lessons.length === 0 || counts.total < 2) return null;

  return {
    courseQuery: metadata.courseQuery,
    metadata,
    lessons,
    excludedCount,
    ambiguousItems,
  };
}

export function countCurriculumItems(lessons) {
  let lessonCount = 0;
  let topicCount = 0;
  let subtopicCount = 0;
  for (const l of (lessons || [])) {
    lessonCount += 1;
    for (const t of (l.topics || [])) {
      topicCount += 1;
      subtopicCount += (t.subtopics || []).length;
    }
  }
  return {
    lessons: lessonCount,
    topics: topicCount,
    subtopics: subtopicCount,
    total: lessonCount + topicCount + subtopicCount,
  };
}

export function buildTreePreviewHtml(lessons, ambiguousItems = []) {
  const esc = (s) => S.escapeHtml(String(s || ''));
  const maxLessons = 30;
  const slice = (lessons || []).slice(0, maxLessons);
  const itemsHtml = slice.map((l) => {
    const topics = l.topics || [];
    const topicsHtml = topics.slice(0, 15).map((t) => {
      const subs = t.subtopics || [];
      const subsHtml = subs.slice(0, 12).map((s) => `<li>${esc(s.title)}</li>`).join('');
      const moreSubs = subs.length > 12 ? `<li class="faint">… +${subs.length - 12} more subtopics</li>` : '';
      return `<li><span class="mira-pt-topic">${esc(t.title)}</span>${subs.length ? `<ul>${subsHtml}${moreSubs}</ul>` : ''}</li>`;
    }).join('');
    const moreTopics = topics.length > 15 ? `<li class="faint">… +${topics.length - 15} more topics</li>` : '';
    return `<li><b>${esc(l.title)}</b>${topics.length ? `<ul>${topicsHtml}${moreTopics}</ul>` : ''}</li>`;
  }).join('');
  const moreLessons = (lessons || []).length > maxLessons ? `<li class="faint">… +${lessons.length - maxLessons} more lessons</li>` : '';
  const ambHtml = ambiguousItems.length
    ? `<div class="mira-pt-amb"><b>Excluded ambiguous lines (${ambiguousItems.length}):</b><ul>${ambiguousItems.slice(0, 5).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`
    : '';
  const counts = countCurriculumItems(lessons);
  return `
    <details class="mira-preview-tree">
      <summary>Inspect parsed curriculum (${counts.lessons} lessons · ${counts.topics} topics · ${counts.subtopics} subtopics)</summary>
      <ul class="mira-pt-root">${itemsHtml}${moreLessons}</ul>
      ${ambHtml}
    </details>
  `;
}

/**
 * Computes what will be added vs matched/skipped against an existing course.
 */
export function planBulkImport(course, parsedLessons) {
  const existingLessons = Array.isArray(course?.lessons) ? course.lessons : [];
  let lessonsToAdd = 0;
  let topicsToAdd = 0;
  let subtopicsToAdd = 0;
  let existingMatches = 0;
  let duplicatesSkipped = 0;

  for (const l of (parsedLessons || [])) {
    const exL = existingLessons.find((x) => norm(x.title) === norm(l.title));
    if (exL) {
      existingMatches += 1;
      if (!(l.topics || []).length) duplicatesSkipped += 1;
    } else {
      lessonsToAdd += 1;
    }

    const exTopics = exL && Array.isArray(exL.topics) ? exL.topics : [];
    for (const t of (l.topics || [])) {
      const exT = exTopics.find((x) => norm(x.title) === norm(t.title));
      if (exT) {
        existingMatches += 1;
        if (!(t.subtopics || []).length) duplicatesSkipped += 1;
      } else {
        topicsToAdd += 1;
      }

      const exSubs = exT && Array.isArray(exT.subtopics) ? exT.subtopics : [];
      for (const s of (t.subtopics || [])) {
        const exS = exSubs.find((x) => norm(x.title) === norm(s.title));
        if (exS) {
          existingMatches += 1;
          duplicatesSkipped += 1;
        } else {
          subtopicsToAdd += 1;
        }
      }
    }
  }

  return {
    lessonsToAdd,
    topicsToAdd,
    subtopicsToAdd,
    existingMatches,
    duplicatesSkipped,
    totalToAdd: lessonsToAdd + topicsToAdd + subtopicsToAdd,
  };
}

/**
 * Merges parsed lessons into course.lessons preserving existing IDs,
 * checkboxes, notes, and study sessions. Returns exact added/skipped counts.
 */
export function applyBulkImport(course, parsedLessons) {
  course.lessons = Array.isArray(course.lessons) ? course.lessons : [];
  const collapseNew = countCurriculumItems(parsedLessons).total > 50;
  let addedLessons = 0;
  let addedTopics = 0;
  let addedSubtopics = 0;
  let skippedDuplicates = 0;

  for (const l of (parsedLessons || [])) {
    const lTitle = String(l.title || '').trim();
    if (!lTitle) continue;
    let targetLesson = course.lessons.find((x) => norm(x.title) === norm(lTitle));
    if (!targetLesson) {
      targetLesson = { id: S.uid('lesson'), title: lTitle, done: false, collapsed: collapseNew, topics: [] };
      course.lessons.push(targetLesson);
      addedLessons += 1;
    } else if (!(l.topics || []).length) {
      skippedDuplicates += 1;
    }
    targetLesson.topics = Array.isArray(targetLesson.topics) ? targetLesson.topics : [];

    for (const t of (l.topics || [])) {
      const tTitle = String(t.title || '').trim();
      if (!tTitle) continue;
      let targetTopic = targetLesson.topics.find((x) => norm(x.title) === norm(tTitle));
      if (!targetTopic) {
        targetTopic = { id: S.uid('topic'), title: tTitle, done: false, collapsed: collapseNew, subtopics: [] };
        targetLesson.topics.push(targetTopic);
        addedTopics += 1;
      } else if (!(t.subtopics || []).length) {
        skippedDuplicates += 1;
      }
      targetTopic.subtopics = Array.isArray(targetTopic.subtopics) ? targetTopic.subtopics : [];

      for (const s of (t.subtopics || [])) {
        const sTitle = String(s.title || '').trim();
        if (!sTitle) continue;
        const exists = targetTopic.subtopics.some((x) => norm(x.title) === norm(sTitle));
        if (!exists) {
          targetTopic.subtopics.push({ id: S.uid('sub'), title: sTitle, done: false });
          addedSubtopics += 1;
        } else {
          skippedDuplicates += 1;
        }
      }
    }
  }

  S.syncCourseDerived(course);
  course.updatedAt = S.todayISO();
  return {
    addedLessons,
    addedTopics,
    addedSubtopics,
    skippedDuplicates,
    totalAdded: addedLessons + addedTopics + addedSubtopics,
  };
}

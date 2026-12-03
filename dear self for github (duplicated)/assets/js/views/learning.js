import * as S from '../store.js';
import {
  icon, esc, progress, emptyState, statRow, pageHead, openModal, closeModal, toast,
  field, input, select, textarea, toneFor, sampleTag,
} from '../ui.js';
import { lineChart } from '../charts.js';
import * as DR from '../daterange.js';
import * as C from '../cats.js';

let filter = 'all';
let selectedCourseId = null;
// inlineForm: { mode: 'add-lesson' | 'add-topic' | 'add-sub' | 'edit-lesson' | 'edit-topic' | 'edit-sub', lessonId?, topicId?, subId?, value? }
let inlineForm = null;

const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));

const TONE_MAP = { Engineering: 'powder', Product: 'lavender', Design: 'pink', Finance: 'sage', Marketing: 'peach', Personal: 'butter', Other: 'lavender' };
const catTone = (c) => TONE_MAP[c] || toneFor(c || 'Other');
const catIcon = (c) => C.iconOf('learning', c, 'book');

const statusChip = (status) => {
  if (status === 'complete') return `<span class="chip chip-green">${icon('check')}Completed</span>`;
  if (status === 'paused') return '<span class="chip chip-amber">Paused</span>';
  return '<span class="chip chip-blue">In progress</span>';
};

const fmtDuration = (mins) => {
  const m = Math.max(0, Number(mins) || 0);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
};

const checkGlyph = (done, indeterminate) => {
  if (done) return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>`;
  if (indeterminate) return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M6 12h12"/></svg>`;
  return '';
};

const upGlyph = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';
const downGlyph = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';

function focusInlineInput() {
  requestAnimationFrame(() => {
    const el = document.getElementById('curr-inline-input');
    if (el) {
      el.focus();
      el.select?.();
    }
  });
}

export function openCourseDetail(id) {
  selectedCourseId = id || null;
  inlineForm = null;
  rerender();
}

function renderInlineForm(levelClass, placeholder, submitLabel) {
  return `
    <form class="curr-inline-form ${levelClass}" data-inline="curr-inline">
      <input id="curr-inline-input" class="input" type="text" value="${esc(inlineForm?.value || '')}" placeholder="${esc(placeholder)}" maxlength="160" required>
      <button type="submit" class="btn btn-primary btn-sm">${esc(submitLabel)}</button>
      <button type="button" class="btn btn-sm" data-act="curr-inline-cancel">Cancel</button>
    </form>
  `;
}

function renderCourseDetail(c) {
  const st = S.courseStats(c);
  const lessons = Array.isArray(c.lessons) ? c.lessons : [];
  const r = DR.range('learning');
  const rangeMin = S.courseMinutes(c, r.from, r.to);
  const totalMin = S.courseMinutes(c);

  const renderSubtopicRow = (l, t, sub, si, subLen) => {
    if (inlineForm?.mode === 'edit-sub' && inlineForm.lessonId === l.id && inlineForm.topicId === t.id && inlineForm.subId === sub.id) {
      return renderInlineForm('lvl-subtopic', 'Subtopic name', 'Save');
    }
    return `
      <div class="curr-row curr-row-subtopic">
        <span class="curr-expand-spacer"></span>
        <button type="button" class="curr-chk ${sub.done ? 'is-done' : ''}" role="checkbox" aria-checked="${sub.done ? 'true' : 'false'}" aria-label="Toggle subtopic ${esc(sub.title)}" data-act="curr-toggle-sub" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}" data-sid="${sub.id}">
          ${checkGlyph(sub.done, false)}
        </button>
        <span class="curr-title ${sub.done ? 'is-done' : ''}">${esc(sub.title)}</span>
        <div class="curr-row-actions">
          <button type="button" class="curr-icon-btn" data-act="curr-move-sub" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}" data-sid="${sub.id}" data-dir="-1" ${si === 0 ? 'disabled' : ''} title="Move up" aria-label="Move subtopic up">${upGlyph}</button>
          <button type="button" class="curr-icon-btn" data-act="curr-move-sub" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}" data-sid="${sub.id}" data-dir="1" ${si === subLen - 1 ? 'disabled' : ''} title="Move down" aria-label="Move subtopic down">${downGlyph}</button>
          <button type="button" class="curr-icon-btn" data-act="curr-edit-sub" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}" data-sid="${sub.id}" title="Edit subtopic" aria-label="Edit subtopic">${icon('edit')}</button>
          <button type="button" class="curr-icon-btn" data-act="curr-del-sub" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}" data-sid="${sub.id}" title="Delete subtopic" aria-label="Delete subtopic">${icon('trash')}</button>
        </div>
      </div>`;
  };

  const renderTopicBlock = (l, t, ti, topicLen) => {
    const tState = S.topicCheckState(t);
    const subs = Array.isArray(t.subtopics) ? t.subtopics : [];
    const isEditing = inlineForm?.mode === 'edit-topic' && inlineForm.lessonId === l.id && inlineForm.topicId === t.id;
    const isAddingSub = inlineForm?.mode === 'add-sub' && inlineForm.lessonId === l.id && inlineForm.topicId === t.id;

    return `
      <div class="curr-topic">
        ${isEditing ? renderInlineForm('lvl-topic', 'Topic name', 'Save') : `
          <div class="curr-row curr-row-topic">
            ${subs.length ? `<button type="button" class="curr-expand ${t.collapsed ? 'is-collapsed' : ''}" data-act="curr-collapse-topic" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}" aria-label="${t.collapsed ? 'Expand' : 'Collapse'} topic">${icon('down')}</button>` : '<span class="curr-expand-spacer"></span>'}
            <button type="button" class="curr-chk ${tState.done ? 'is-done' : tState.indeterminate ? 'is-partial' : ''}" role="checkbox" aria-checked="${tState.indeterminate ? 'mixed' : tState.done ? 'true' : 'false'}" aria-label="Toggle topic ${esc(t.title)}" data-act="curr-toggle-topic" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}">
              ${checkGlyph(tState.done, tState.indeterminate)}
            </button>
            <span class="curr-title ${tState.done ? 'is-done' : ''}">${esc(t.title)}</span>
            ${subs.length ? `<span class="curr-count">${tState.doneCount}/${tState.totalCount} subtopics</span>` : ''}
            <div class="curr-row-actions">
              <button type="button" class="curr-mini-btn" data-act="curr-add-sub" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}">${icon('plus')} Subtopic</button>
              <button type="button" class="curr-icon-btn" data-act="curr-move-topic" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}" data-dir="-1" ${ti === 0 ? 'disabled' : ''} title="Move up" aria-label="Move topic up">${upGlyph}</button>
              <button type="button" class="curr-icon-btn" data-act="curr-move-topic" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}" data-dir="1" ${ti === topicLen - 1 ? 'disabled' : ''} title="Move down" aria-label="Move topic down">${downGlyph}</button>
              <button type="button" class="curr-icon-btn" data-act="curr-edit-topic" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}" title="Edit topic" aria-label="Edit topic">${icon('edit')}</button>
              <button type="button" class="curr-icon-btn" data-act="curr-del-topic" data-cid="${c.id}" data-lid="${l.id}" data-tid="${t.id}" title="Delete topic" aria-label="Delete topic">${icon('trash')}</button>
            </div>
          </div>`}
        ${!t.collapsed ? subs.map((s, si) => renderSubtopicRow(l, t, s, si, subs.length)).join('') : ''}
        ${isAddingSub ? renderInlineForm('lvl-subtopic', 'New subtopic title…', 'Add subtopic') : ''}
      </div>`;
  };

  const renderLessonBlock = (l, li, lessonLen) => {
    const lState = S.lessonCheckState(l);
    const topics = Array.isArray(l.topics) ? l.topics : [];
    const isEditing = inlineForm?.mode === 'edit-lesson' && inlineForm.lessonId === l.id;
    const isAddingTopic = inlineForm?.mode === 'add-topic' && inlineForm.lessonId === l.id;

    return `
      <div class="curr-lesson">
        ${isEditing ? renderInlineForm('lvl-lesson', 'Lesson name', 'Save') : `
          <div class="curr-row curr-row-lesson">
            ${topics.length ? `<button type="button" class="curr-expand ${l.collapsed ? 'is-collapsed' : ''}" data-act="curr-collapse-lesson" data-cid="${c.id}" data-lid="${l.id}" aria-label="${l.collapsed ? 'Expand' : 'Collapse'} lesson">${icon('down')}</button>` : '<span class="curr-expand-spacer"></span>'}
            <button type="button" class="curr-chk ${lState.done ? 'is-done' : lState.indeterminate ? 'is-partial' : ''}" role="checkbox" aria-checked="${lState.indeterminate ? 'mixed' : lState.done ? 'true' : 'false'}" aria-label="Toggle lesson ${esc(l.title)}" data-act="curr-toggle-lesson" data-cid="${c.id}" data-lid="${l.id}">
              ${checkGlyph(lState.done, lState.indeterminate)}
            </button>
            <span class="curr-title ${lState.done ? 'is-done' : ''}">${esc(l.title)}</span>
            ${topics.length ? `<span class="curr-count">${lState.doneCount}/${lState.totalCount} topics</span>` : ''}
            <div class="curr-row-actions">
              <button type="button" class="curr-mini-btn" data-act="curr-add-topic" data-cid="${c.id}" data-lid="${l.id}">${icon('plus')} Topic</button>
              <button type="button" class="curr-icon-btn" data-act="curr-move-lesson" data-cid="${c.id}" data-lid="${l.id}" data-dir="-1" ${li === 0 ? 'disabled' : ''} title="Move up" aria-label="Move lesson up">${upGlyph}</button>
              <button type="button" class="curr-icon-btn" data-act="curr-move-lesson" data-cid="${c.id}" data-lid="${l.id}" data-dir="1" ${li === lessonLen - 1 ? 'disabled' : ''} title="Move down" aria-label="Move lesson down">${downGlyph}</button>
              <button type="button" class="curr-icon-btn" data-act="curr-edit-lesson" data-cid="${c.id}" data-lid="${l.id}" title="Edit lesson" aria-label="Edit lesson">${icon('edit')}</button>
              <button type="button" class="curr-icon-btn" data-act="curr-del-lesson" data-cid="${c.id}" data-lid="${l.id}" title="Delete lesson" aria-label="Delete lesson">${icon('trash')}</button>
            </div>
          </div>`}
        ${!l.collapsed ? topics.map((t, ti) => renderTopicBlock(l, t, ti, topics.length)).join('') : ''}
        ${isAddingTopic ? renderInlineForm('lvl-topic', 'New topic title…', 'Add topic') : ''}
      </div>`;
  };

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - (Math.max(0, Math.min(100, st.percent)) / 100));

  return `
    <div class="course-detail-wrap">
      <div>
        <button type="button" class="btn btn-sm" data-act="course-back">${icon('left')} Back to Learning hub</button>
      </div>

      <div class="course-detail-top">
        <div class="course-detail-left">
          <span class="course-icon tone-${catTone(c.category)}">${icon(catIcon(c.category))}</span>
          <div style="min-width:0;flex:1">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h1 class="course-detail-title">${esc(c.title)}</h1>
              ${statusChip(c.status)}${sampleTag(c.sample)}
            </div>
            <div class="course-detail-meta">
              <span>${esc(c.provider || 'Self paced')}</span>
              <span>·</span>
              <span>${esc(c.category || 'General')}</span>
              <span>·</span>
              <span>${fmtDuration(totalMin)} lifetime (${rangeMin}m in range)</span>
            </div>
          </div>
        </div>
        <div class="course-detail-actions">
          <button type="button" class="btn btn-sm" data-act="log-study" data-id="${c.id}">+30 min</button>
          <button type="button" class="btn btn-sm" data-act="edit-course" data-id="${c.id}">${icon('edit')} Edit</button>
          <button type="button" class="btn btn-sm btn-danger" data-act="delete-course" data-id="${c.id}">${icon('trash')} Delete</button>
        </div>
      </div>

      <div class="course-detail-grid">
        <div class="course-detail-main">
          <section class="panel">
            <div class="panel-head">
              <h2>Course curriculum</h2>
              <span class="sub">${st.hasCurriculum ? `${st.leafDone} of ${st.leafTotal} trackable items complete` : 'Empty curriculum'}</span>
              <div class="curr-head-actions">
                ${lessons.length ? `
                  <button type="button" class="btn btn-sm" data-act="curr-expand-all" data-cid="${c.id}">Expand all</button>
                  <button type="button" class="btn btn-sm" data-act="curr-collapse-all" data-cid="${c.id}">Collapse all</button>
                ` : ''}
                <button type="button" class="btn btn-primary btn-sm" data-act="curr-add-lesson" data-cid="${c.id}">${icon('plus')} Add lesson</button>
              </div>
            </div>

            <div class="curr-tree">
              ${lessons.length
                ? lessons.map((l, li) => renderLessonBlock(l, li, lessons.length)).join('')
                : (inlineForm?.mode === 'add-lesson' ? '' : emptyState('No lessons yet', 'Add lessons, topics, and subtopics to track detailed progress.', `<button type="button" class="btn btn-primary btn-sm" data-act="curr-add-lesson" data-cid="${c.id}">${icon('plus')} Add first lesson</button>`, 'book'))}
              ${inlineForm?.mode === 'add-lesson' ? renderInlineForm('lvl-lesson', 'New lesson title…', 'Add lesson') : ''}
            </div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <h2>Course notes</h2>
              <div class="end"><button type="button" class="btn btn-sm" data-act="edit-course" data-id="${c.id}">${icon('edit')} Edit notes</button></div>
            </div>
            <div class="panel-body">
              ${c.notes ? `<p class="course-notes-text">${esc(c.notes)}</p>` : '<p class="small faint" style="margin:0">No notes added yet.</p>'}
            </div>
          </section>
        </div>

        <aside class="course-detail-side">
          <section class="panel course-progress-card">
            <div class="panel-head">
              <h2>Progress</h2>
            </div>
            <div class="course-progress-body">
              <div class="course-ring-wrap">
                <svg class="course-ring" viewBox="0 0 108 108" aria-label="Course completion ${st.percent}%">
                  <circle class="course-ring-track" cx="54" cy="54" r="${radius}" />
                  <circle class="course-ring-fill ${c.status === 'complete' ? 'is-complete' : ''}" cx="54" cy="54" r="${radius}"
                    stroke-dasharray="${circumference.toFixed(2)}"
                    stroke-dashoffset="${dashOffset.toFixed(2)}" />
                </svg>
                <div class="course-ring-label">${st.percent}%</div>
              </div>

              <div class="course-stat-list">
                <div class="course-stat-item">
                  <span class="course-stat-ic tone-lavender">${icon('book')}</span>
                  <span class="course-stat-k">Lessons</span>
                  <span class="course-stat-v">${st.lessonsDone} / ${st.lessonsTotal}</span>
                </div>
                <div class="course-stat-item">
                  <span class="course-stat-ic tone-lavender">${icon('layers')}</span>
                  <span class="course-stat-k">Topics</span>
                  <span class="course-stat-v">${st.topicsDone} / ${st.topicsTotal}</span>
                </div>
                <div class="course-stat-item">
                  <span class="course-stat-ic tone-pink">${icon('list')}</span>
                  <span class="course-stat-k">Subtopics</span>
                  <span class="course-stat-v">${st.subtopicsDone} / ${st.subtopicsTotal}</span>
                </div>
                <div class="course-stat-item">
                  <span class="course-stat-ic tone-peach">${icon('clock')}</span>
                  <span class="course-stat-k">Study duration</span>
                  <span class="course-stat-v">${fmtDuration(totalMin)}</span>
                </div>
              </div>

              <button type="button" class="btn course-study-btn" data-act="log-study" data-id="${c.id}">${icon('plus')} 30 min</button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  `;
}

export function render() {
  const courses = S.db.courses;
  if (selectedCourseId) {
    const selected = courses.find((c) => c.id === selectedCourseId);
    if (selected) return renderCourseDetail(selected);
    selectedCourseId = null;
  }

  const active = courses.filter((c) => c.status === 'active').length;
  let lessonsDone = 0;
  let lessonsTotal = 0;
  let leafDone = 0;
  let leafTotal = 0;
  courses.forEach((c) => {
    const st = S.courseStats(c);
    lessonsDone += st.lessonsDone;
    lessonsTotal += st.lessonsTotal;
    leafDone += st.leafDone;
    leafTotal += st.leafTotal;
  });

  const r = DR.range('learning');
  const minutes = S.studyMinutes(r.from, r.to);
  const sessions = courses.reduce((a, c) => a + (c.sessions || []).filter((x) => S.inRange(x.date, r)).length, 0);
  const lifetimeMinutes = S.studyMinutes();
  const completed = courses.filter((c) => c.status === 'complete').length;
  const visible = courses.filter((c) => filter === 'all' || c.status === filter);
  const trend = S.studyBuckets(r.from, r.to);

  const byCategory = {};
  courses.forEach((c) => {
    const k = c.category || 'Other';
    const st = S.courseStats(c);
    byCategory[k] = byCategory[k] || { done: 0, total: 0, leafDone: 0, leafTotal: 0, minutes: 0 };
    byCategory[k].done += st.lessonsDone;
    byCategory[k].total += st.lessonsTotal;
    byCategory[k].leafDone += st.leafDone;
    byCategory[k].leafTotal += st.leafTotal;
    byCategory[k].minutes += S.courseMinutes(c, r.from, r.to);
  });

  return `
    ${pageHead('Learning hub', `${courses.length} courses · ${lessonsDone} of ${lessonsTotal} lessons complete`, `${DR.dateRange('learning')}<button class="btn btn-primary" data-act="new-course">${icon('plus')} New course</button>`)}
    ${statRow([
      { icon: 'book', label: 'Active courses', value: active, meta: `${completed} completed lifetime` },
      { icon: 'check', label: 'Lessons completed', value: lessonsDone, meta: `of ${lessonsTotal} lifetime lessons` },
      { icon: 'clock', label: 'Study in range', value: fmtDuration(minutes), meta: `${esc(r.label)} · ${sessions} sessions · ${lifetimeMinutes} min lifetime` },
      { icon: 'trend', label: 'Completion rate', value: `${S.pct(leafDone, leafTotal)}%`, meta: `${courses.length - completed} still in progress` },
    ])}
    <div class="learning-page">
      <section class="panel">
        <div class="panel-head">
          <h2>Courses</h2><span class="sub">${visible.length} shown</span>
          <div class="end"><div class="seg">
            ${['all', 'active', 'paused', 'complete'].map((f) => `<button class="${filter === f ? 'active' : ''}" data-act="course-filter" data-f="${f}">${f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)}</button>`).join('')}
          </div></div>
        </div>
        <div class="list${visible.length > 6 ? ' list-scroll' : ''}">
          ${visible.length ? visible.map((c) => {
            const st = S.courseStats(c);
            const p = st.percent;
            const detailSummary = st.hasCurriculum && (st.topicsTotal || st.subtopicsTotal)
              ? ` · ${st.topicsDone}/${st.topicsTotal} topics${st.subtopicsTotal ? ` · ${st.subtopicsDone}/${st.subtopicsTotal} subtopics` : ''}`
              : '';
            return `<div class="course-row">
              <span class="course-icon tone-${catTone(c.category)}">${icon(catIcon(c.category))}</span>
              <div class="course-main course-main-click" data-act="open-course" data-id="${c.id}">
                <div class="course-top">
                  <h4>${esc(c.title)}</h4>
                  ${statusChip(c.status)}${sampleTag(c.sample)}
                </div>
                <div class="course-meta">${esc(c.provider || 'Self paced')} · ${esc(c.category || 'General')} · ${S.courseMinutes(c, r.from, r.to)} min in range · ${S.courseMinutes(c)} lifetime</div>
                <div class="course-progress">
                  ${progress(p, c.status === 'complete' ? 'green' : '')}
                  <span>${st.lessonsDone}/${st.lessonsTotal} lessons · ${p}%${detailSummary}</span>
                </div>
              </div>
              <div class="course-actions">
                ${!st.hasCurriculum ? `
                  <div class="lessons-control" aria-label="Lessons completed">
                    <button data-act="course-lesson" data-id="${c.id}" data-n="-1" aria-label="Remove a lesson">${icon('left')}</button>
                    <span>${st.lessonsDone}/${st.lessonsTotal}</span>
                    <button data-act="course-lesson" data-id="${c.id}" data-n="1" aria-label="Add a lesson">${icon('right')}</button>
                  </div>
                ` : ''}
                <button class="btn btn-sm" data-act="open-course" data-id="${c.id}">Curriculum</button>
                <button class="btn btn-sm" data-act="log-study" data-id="${c.id}" title="Log 30 minutes of study">+30 min</button>
                <button class="icon-btn" data-act="edit-course" data-id="${c.id}" aria-label="Edit course">${icon('edit')}</button>
                <button class="icon-btn" data-act="delete-course" data-id="${c.id}" aria-label="Delete course">${icon('trash')}</button>
              </div>
            </div>`;
          }).join('') : emptyState('No courses here', filter === 'all' ? 'Add a course you want to finish.' : 'No courses with this status.', `<button class="btn btn-sm" data-act="new-course">${icon('plus')} New course</button>`, 'book')}
        </div>
      </section>

      <div class="grid g-2 learning-analytics">
        <section class="panel">
          <div class="panel-head"><h2>Study time</h2><span class="sub">Minutes · ${esc(r.label)}</span></div>
          <div class="panel-body">${lineChart(trend, { height: 168, format: (v) => `${v}m`, suffix: ' min', label: 'Study minutes in the selected range' })}</div>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>By category</h2><span class="sub">Lifetime progress</span></div>
          <div class="panel-body learning-side">
            ${Object.keys(byCategory).length ? Object.entries(byCategory).map(([name, v]) => `
              <div class="cat-row">
                <span class="cat-ic tone-${catTone(name)}">${icon(catIcon(name))}</span>
                <span class="cat-main"><b>${esc(name)}</b>${progress(S.pct(v.leafDone, v.leafTotal), '', true)}<small class="small faint">${v.minutes} min in range</small></span>
                <span class="cat-count">${v.done}/${v.total}</span>
              </div>`).join('') : '<p class="small faint">No courses yet.</p>'}
          </div>
        </section>
      </div>
    </div>`;
}

export function openCourseModal(id) {
  const existing = id ? S.db.courses.find((c) => c.id === id) : null;
  const usesCurriculum = existing ? S.hasCurriculum(existing) : false;
  const c = existing || { title: '', provider: '', category: 'Engineering', total: 0, done: 0, status: 'active', notes: '' };

  const body = `
    ${field('Course title', input('title', c.title, 'placeholder="e.g. Advanced React Patterns" required maxlength="120"'))}
    <div class="row-2">
      ${field('Provider', input('provider', c.provider || '', 'placeholder="Platform or author"'))}
      ${field('Category', C.catSelect('category', 'learning', c.category))}
    </div>
    ${existing && !usesCurriculum ? `
      <div class="row-3">
        ${field('Total lessons', `<input class="input" type="number" name="total" min="0" max="999" value="${Number(c.total) || 0}">`)}
        ${field('Completed', `<input class="input" type="number" name="done" min="0" max="999" value="${Number(c.done) || 0}">`)}
        ${field('Status', select('status', [{ value: 'active', label: 'In progress' }, { value: 'paused', label: 'Paused' }, { value: 'complete', label: 'Completed' }], c.status))}
      </div>
    ` : `
      ${field('Status', select('status', [{ value: 'active', label: 'In progress' }, { value: 'paused', label: 'Paused' }, { value: 'complete', label: 'Completed' }], c.status))}
    `}
    ${field('Notes', textarea('notes', c.notes || '', 'placeholder="Key takeaways, links, next lesson…" rows="3"'))}
  `;
  openModal({
    title: existing ? 'Edit course' : 'New course',
    subtitle: existing
      ? `${existing.provider || 'Self paced'} · ${S.courseMinutes(existing)} minutes logged${usesCurriculum ? ` · ${S.courseStats(existing).percent}% curriculum complete` : ''}`
      : 'Create a course and build its lessons, topics, and subtopics.',
    body,
    submitLabel: existing ? 'Save course' : 'Add course',
    extraFoot: existing ? `<button type="button" class="btn btn-danger left" id="delete-course">${icon('trash')} Delete</button>` : '',
    onSubmit(form) {
      const f = form.elements;
      const title = f.title.value.trim();
      if (!title) {
        toast('Give the course a title.', 'error');
        f.title.focus();
        return false;
      }
      let total = Number(c.total) || 0;
      let done = Number(c.done) || 0;
      let status = f.status.value;
      if (existing && !usesCurriculum && f.total && f.done) {
        total = Math.max(0, Number(f.total.value) || 0);
        done = Math.min(total, Math.max(0, Number(f.done.value) || 0));
        if (total > 0 && done >= total) status = 'complete';
      }
      const payload = {
        title, provider: f.provider.value.trim(), category: f.category.value,
        total, done, status, notes: f.notes.value.trim(),
        updatedAt: S.todayISO(),
      };
      if (existing) {
        Object.assign(existing, payload);
        S.syncCourseDerived(existing);
      } else {
        const created = { id: S.uid('course'), ...payload, lessons: [], sessions: [], createdAt: S.todayISO() };
        S.db.courses.unshift(created);
        selectedCourseId = created.id;
      }
      S.save('course');
      toast(existing ? 'Course updated' : 'Course added');
    },
  });
  const del = document.getElementById('delete-course');
  if (del) del.onclick = () => {
    if (!confirm(`Delete “${existing.title}” and its sessions?`)) return;
    S.db.courses = S.db.courses.filter((x) => x.id !== existing.id);
    if (selectedCourseId === existing.id) selectedCourseId = null;
    S.save('course');
    closeModal();
    toast('Course deleted');
  };
}

function getLesson(cid, lid) {
  const c = S.db.courses.find((x) => x.id === cid);
  const l = c?.lessons?.find((x) => x.id === lid);
  return { c, l };
}

function getTopic(cid, lid, tid) {
  const { c, l } = getLesson(cid, lid);
  const t = l?.topics?.find((x) => x.id === tid);
  return { c, l, t };
}

function moveItem(arr, index, dir) {
  const next = index + dir;
  if (!Array.isArray(arr) || index < 0 || next < 0 || next >= arr.length) return false;
  const [item] = arr.splice(index, 1);
  arr.splice(next, 0, item);
  return true;
}

function commitCurriculumChange(c, msg) {
  S.syncCourseDerived(c);
  c.updatedAt = S.todayISO();
  S.save('course');
  if (msg) toast(msg);
}

export const ACTIONS = {
  'new-course': () => openCourseModal(),
  'open-course': (el) => openCourseDetail(el.dataset.id),
  'course-back': () => {
    selectedCourseId = null;
    inlineForm = null;
    rerender();
  },
  'edit-course': (el) => openCourseModal(el.dataset.id),
  'delete-course': (el) => {
    const c = S.db.courses.find((x) => x.id === el.dataset.id);
    if (!c) return;
    if (!confirm(`Delete “${c.title}”?`)) return;
    S.db.courses = S.db.courses.filter((x) => x.id !== c.id);
    if (selectedCourseId === c.id) selectedCourseId = null;
    S.save('course');
    toast('Course deleted');
  },
  'course-filter': (el) => {
    filter = el.dataset.f;
    rerender();
  },
  'course-lesson': (el) => {
    const c = S.db.courses.find((x) => x.id === el.dataset.id);
    if (!c || S.hasCurriculum(c)) return;
    const next = Math.max(0, Math.min(Number(c.total) || 0, (Number(c.done) || 0) + Number(el.dataset.n)));
    c.done = next;
    if (c.total > 0 && next >= c.total) c.status = 'complete';
    else if (c.status === 'complete') c.status = 'active';
    c.updatedAt = S.todayISO();
    S.save('course');
    if (c.total > 0 && next >= c.total) toast(`“${c.title}” completed`);
  },
  'log-study': (el) => {
    const c = S.db.courses.find((x) => x.id === el.dataset.id);
    if (!c) return;
    c.sessions = c.sessions || [];
    c.sessions.push({ date: S.todayISO(), minutes: 30 });
    c.updatedAt = S.todayISO();
    S.save('course');
    toast(`30 minutes logged for ${c.title}`);
  },

  /* ---------- Curriculum Expand / Collapse ---------- */
  'curr-expand-all': (el) => {
    const c = S.db.courses.find((x) => x.id === el.dataset.cid);
    if (!c) return;
    (c.lessons || []).forEach((l) => {
      l.collapsed = false;
      (l.topics || []).forEach((t) => { t.collapsed = false; });
    });
    S.save('course');
  },
  'curr-collapse-all': (el) => {
    const c = S.db.courses.find((x) => x.id === el.dataset.cid);
    if (!c) return;
    (c.lessons || []).forEach((l) => {
      l.collapsed = true;
      (l.topics || []).forEach((t) => { t.collapsed = true; });
    });
    S.save('course');
  },
  'curr-collapse-lesson': (el) => {
    const { c, l } = getLesson(el.dataset.cid, el.dataset.lid);
    if (!l) return;
    l.collapsed = !l.collapsed;
    S.save('course');
  },
  'curr-collapse-topic': (el) => {
    const { c, t } = getTopic(el.dataset.cid, el.dataset.lid, el.dataset.tid);
    if (!t) return;
    t.collapsed = !t.collapsed;
    S.save('course');
  },

  /* ---------- Curriculum Checkboxes ---------- */
  'curr-toggle-lesson': (el) => {
    const { c, l } = getLesson(el.dataset.cid, el.dataset.lid);
    if (!l) return;
    const st = S.lessonCheckState(l);
    S.setLessonDone(l, !st.done);
    commitCurriculumChange(c);
  },
  'curr-toggle-topic': (el) => {
    const { c, t } = getTopic(el.dataset.cid, el.dataset.lid, el.dataset.tid);
    if (!t) return;
    const st = S.topicCheckState(t);
    S.setTopicDone(t, !st.done);
    commitCurriculumChange(c);
  },
  'curr-toggle-sub': (el) => {
    const { c, t } = getTopic(el.dataset.cid, el.dataset.lid, el.dataset.tid);
    const sub = t?.subtopics?.find((x) => x.id === el.dataset.sid);
    if (!sub) return;
    sub.done = !sub.done;
    commitCurriculumChange(c);
  },

  /* ---------- Curriculum Add / Edit Triggers ---------- */
  'curr-add-lesson': () => {
    inlineForm = { mode: 'add-lesson', value: '' };
    rerender();
    focusInlineInput();
  },
  'curr-add-topic': (el) => {
    const { l } = getLesson(el.dataset.cid, el.dataset.lid);
    if (l) l.collapsed = false;
    inlineForm = { mode: 'add-topic', lessonId: el.dataset.lid, value: '' };
    rerender();
    focusInlineInput();
  },
  'curr-add-sub': (el) => {
    const { l, t } = getTopic(el.dataset.cid, el.dataset.lid, el.dataset.tid);
    if (l) l.collapsed = false;
    if (t) t.collapsed = false;
    inlineForm = { mode: 'add-sub', lessonId: el.dataset.lid, topicId: el.dataset.tid, value: '' };
    rerender();
    focusInlineInput();
  },
  'curr-edit-lesson': (el) => {
    const { l } = getLesson(el.dataset.cid, el.dataset.lid);
    if (!l) return;
    inlineForm = { mode: 'edit-lesson', lessonId: l.id, value: l.title };
    rerender();
    focusInlineInput();
  },
  'curr-edit-topic': (el) => {
    const { t } = getTopic(el.dataset.cid, el.dataset.lid, el.dataset.tid);
    if (!t) return;
    inlineForm = { mode: 'edit-topic', lessonId: el.dataset.lid, topicId: t.id, value: t.title };
    rerender();
    focusInlineInput();
  },
  'curr-edit-sub': (el) => {
    const { t } = getTopic(el.dataset.cid, el.dataset.lid, el.dataset.tid);
    const sub = t?.subtopics?.find((x) => x.id === el.dataset.sid);
    if (!sub) return;
    inlineForm = { mode: 'edit-sub', lessonId: el.dataset.lid, topicId: t.id, subId: sub.id, value: sub.title };
    rerender();
    focusInlineInput();
  },
  'curr-inline-cancel': () => {
    inlineForm = null;
    rerender();
  },
  'curr-inline-submit': (el) => {
    const c = S.db.courses.find((x) => x.id === selectedCourseId);
    if (!c || !inlineForm) return;
    const inputEl = el.querySelector('input');
    const title = (inputEl?.value || '').trim();
    if (!title) {
      toast('Enter a name first.', 'error');
      inputEl?.focus();
      return;
    }
    c.lessons = Array.isArray(c.lessons) ? c.lessons : [];
    const { mode, lessonId, topicId, subId } = inlineForm;
    if (mode === 'add-lesson') {
      c.lessons.push({ id: S.uid('lesson'), title, done: false, collapsed: false, topics: [] });
      inlineForm = null;
      commitCurriculumChange(c, 'Lesson added');
    } else if (mode === 'add-topic') {
      const l = c.lessons.find((x) => x.id === lessonId);
      if (l) {
        l.topics = Array.isArray(l.topics) ? l.topics : [];
        l.topics.push({ id: S.uid('topic'), title, done: false, collapsed: false, subtopics: [] });
      }
      inlineForm = null;
      commitCurriculumChange(c, 'Topic added');
    } else if (mode === 'add-sub') {
      const l = c.lessons.find((x) => x.id === lessonId);
      const t = l?.topics?.find((x) => x.id === topicId);
      if (t) {
        t.subtopics = Array.isArray(t.subtopics) ? t.subtopics : [];
        t.subtopics.push({ id: S.uid('sub'), title, done: false });
      }
      inlineForm = null;
      commitCurriculumChange(c, 'Subtopic added');
    } else if (mode === 'edit-lesson') {
      const l = c.lessons.find((x) => x.id === lessonId);
      if (l) l.title = title;
      inlineForm = null;
      commitCurriculumChange(c, 'Lesson updated');
    } else if (mode === 'edit-topic') {
      const l = c.lessons.find((x) => x.id === lessonId);
      const t = l?.topics?.find((x) => x.id === topicId);
      if (t) t.title = title;
      inlineForm = null;
      commitCurriculumChange(c, 'Topic updated');
    } else if (mode === 'edit-sub') {
      const l = c.lessons.find((x) => x.id === lessonId);
      const t = l?.topics?.find((x) => x.id === topicId);
      const s = t?.subtopics?.find((x) => x.id === subId);
      if (s) s.title = title;
      inlineForm = null;
      commitCurriculumChange(c, 'Subtopic updated');
    }
  },

  /* ---------- Curriculum Reorder & Delete ---------- */
  'curr-move-lesson': (el) => {
    const c = S.db.courses.find((x) => x.id === el.dataset.cid);
    if (!c?.lessons) return;
    const idx = c.lessons.findIndex((x) => x.id === el.dataset.lid);
    if (moveItem(c.lessons, idx, Number(el.dataset.dir))) commitCurriculumChange(c);
  },
  'curr-move-topic': (el) => {
    const { c, l } = getLesson(el.dataset.cid, el.dataset.lid);
    if (!l?.topics) return;
    const idx = l.topics.findIndex((x) => x.id === el.dataset.tid);
    if (moveItem(l.topics, idx, Number(el.dataset.dir))) commitCurriculumChange(c);
  },
  'curr-move-sub': (el) => {
    const { c, t } = getTopic(el.dataset.cid, el.dataset.lid, el.dataset.tid);
    if (!t?.subtopics) return;
    const idx = t.subtopics.findIndex((x) => x.id === el.dataset.sid);
    if (moveItem(t.subtopics, idx, Number(el.dataset.dir))) commitCurriculumChange(c);
  },
  'curr-del-lesson': (el) => {
    const { c, l } = getLesson(el.dataset.cid, el.dataset.lid);
    if (!l) return;
    if (!confirm(`Delete lesson “${l.title}” and all its topics?`)) return;
    c.lessons = c.lessons.filter((x) => x.id !== l.id);
    commitCurriculumChange(c, 'Lesson deleted');
  },
  'curr-del-topic': (el) => {
    const { c, l, t } = getTopic(el.dataset.cid, el.dataset.lid, el.dataset.tid);
    if (!t) return;
    if (!confirm(`Delete topic “${t.title}” and all its subtopics?`)) return;
    l.topics = l.topics.filter((x) => x.id !== t.id);
    commitCurriculumChange(c, 'Topic deleted');
  },
  'curr-del-sub': (el) => {
    const { c, t } = getTopic(el.dataset.cid, el.dataset.lid, el.dataset.tid);
    const sub = t?.subtopics?.find((x) => x.id === el.dataset.sid);
    if (!sub) return;
    if (!confirm(`Delete subtopic “${sub.title}”?`)) return;
    t.subtopics = t.subtopics.filter((x) => x.id !== sub.id);
    commitCurriculumChange(c, 'Subtopic deleted');
  },
};

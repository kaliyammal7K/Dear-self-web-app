import * as S from '../store.js';
import {
  icon, esc, toast, pageHead, openModal, closeModal, field, input,
  emptyState, sampleTag, toneFor,
} from '../ui.js';
import * as DR from '../daterange.js';
import * as C from '../cats.js';
import * as IMG from '../noteimg.js';

/* ---------------- state ---------------- */
const filters = { q: '', folder: 'all', tag: 'all', archived: false };
let view = 'grid';
let autosaveTimer = null;

const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));
const notes = () => (Array.isArray(S.db.notes) ? S.db.notes : []);

const NOTE_COLORS = [
  { id: 'none', label: 'None', bg: 'transparent' },
  { id: 'lavender', label: 'Lavender', bg: 'var(--lav)' },
  { id: 'sage', label: 'Sage', bg: 'var(--sage)' },
  { id: 'peach', label: 'Peach', bg: 'var(--peach)' },
  { id: 'powder', label: 'Powder', bg: 'var(--powder)' },
  { id: 'butter', label: 'Butter', bg: 'var(--butter)' },
  { id: 'pink', label: 'Pink', bg: 'var(--pink)' },
];

const folders = () => {
  const cats = S.catNames('notes');
  const used = notes().map((n) => n.folder).filter(Boolean);
  return [...new Set([...cats, ...(S.db.notesFolders || []), ...used])];
};

const allTags = () => {
  const set = new Set();
  notes().forEach((n) => (n.tags || []).forEach((t) => t && set.add(t)));
  return Array.from(set).sort();
};

/* ---------------- body helpers ---------------- */
const imageIds = (html) => [...String(html || '').matchAll(/data-img="([^"]+)"/g)].map((m) => m[1]);
const count = (html, re) => (String(html || '').match(re) || []).length;

/* ---------------- filtering ---------------- */
function filtered() {
  const q = filters.q.trim().toLowerCase();
  const r = DR.range('notes');
  return notes()
    .filter((n) => {
      if (!!n.archived !== filters.archived) return false;
      if (r.preset !== 'all' && !S.inRange(n.date, r) && !S.inRange(n.updatedAt, r)) return false;
      if (filters.folder !== 'all' && n.folder !== filters.folder) return false;
      if (filters.tag !== 'all' && !(n.tags || []).includes(filters.tag)) return false;
      if (q) {
        const hay = `${n.title || ''} ${S.stripHtml(n.body)} ${(n.tags || []).join(' ')} ${n.folder || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return (b.updatedAt || b.date || '') < (a.updatedAt || a.date || '') ? -1 : 1;
    });
}

/* ---------------- card ---------------- */
function noteCard(n) {
  const plain = S.stripHtml(n.body);
  const snippet = plain.slice(0, 180);
  const bg = n.color && n.color !== 'none' ? `style="background:${NOTE_COLORS.find((c) => c.id === n.color)?.bg || 'transparent'}"` : '';
  const checks = count(n.body, /class="note-check"/g);
  const done = count(n.body, /data-done="1"/g);
  const photos = count(n.body, /data-img="/g);
  const meta = [
    checks ? `<span class="nc-pill">${icon('check')}${done}/${checks}</span>` : '',
    photos ? `<span class="nc-pill">${icon('image')}${photos}</span>` : '',
  ].join('');
  return `<article class="note-card${n.pinned ? ' pinned' : ''}" ${bg} data-act="edit-note" data-id="${n.id}" tabindex="0" role="button" aria-label="Open note ${esc(n.title || 'Untitled')}">
    <div class="nc-head">
      <b class="nc-title">${esc(n.title || 'Untitled note')}</b>
      ${n.pinned ? `<span class="nc-pin" title="Pinned">${icon('flag')}</span>` : ''}
    </div>
    ${snippet ? `<p class="nc-snippet">${esc(snippet)}${plain.length > 180 ? '…' : ''}</p>` : photos ? '<p class="nc-snippet faint">Image note</p>' : '<p class="nc-snippet faint">Empty note</p>'}
    <div class="nc-tags">
      ${n.folder ? `<span class="tag">${icon('folder')} ${esc(n.folder)}</span>` : ''}
      ${(n.tags || []).slice(0, 3).map((t) => `<span class="tag tag-${toneFor(t)}">${esc(t)}</span>`).join('')}
      ${sampleTag(n.sample)}
      ${meta ? `<span class="nc-meta">${meta}</span>` : ''}
    </div>
    <div class="nc-foot">
      <span class="small faint">${S.fmtDate(n.updatedAt || n.date, { day: 'numeric', month: 'short' })}</span>
      <span class="nc-actions">
        <button class="icon-btn" data-act="pin-note" data-id="${n.id}" aria-label="${n.pinned ? 'Unpin note' : 'Pin note'}">${icon('flag')}</button>
        <button class="icon-btn" data-act="archive-note" data-id="${n.id}" aria-label="${n.archived ? 'Restore note' : 'Archive note'}">${icon('folder')}</button>
        <button class="icon-btn" data-act="delete-note" data-id="${n.id}" aria-label="Delete note">${icon('trash')}</button>
      </span>
    </div>
  </article>`;
}

/* ---------------- toolbar ---------------- */
const svg = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const LINK_ICON = svg('<path d="M10.5 13.5a4.5 4.5 0 0 0 6.4 0l2.1-2.1a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M13.5 10.5a4.5 4.5 0 0 0-6.4 0l-2.1 2.1a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>');
const IMAGE_ICON = svg('<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.6" cy="10" r="1.6"/><path d="m4 17.5 4.6-4.6 3.4 3.4 3-3 5 5"/>');
const CHECK_ICON = svg('<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="m8 12 2.4 2.4L16 9"/>');
const BULLET_ICON = svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.1" fill="currentColor" stroke="none"/>');
const NUMBER_ICON = svg('<path d="M10 6h10M10 12h10M10 18h10M4 5.5h1.4V9M3.6 15h2.2L3.6 18h2.2"/>');
const UNDO_ICON = svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h9a6 6 0 0 1 0 12H8"/>');
const REDO_ICON = svg('<path d="m15 14 5-5-5-5"/><path d="M20 9h-9a6 6 0 0 0 0 12h5"/>');

const TOOLBAR = [
  { cmd: 'undo', icon: UNDO_ICON, title: 'Undo' },
  { cmd: 'redo', icon: REDO_ICON, title: 'Redo' },
  { sep: true },
  { cmd: 'formatBlock', arg: '<h2>', label: 'H2', title: 'Heading' },
  { cmd: 'formatBlock', arg: '<h3>', label: 'H3', title: 'Subheading' },
  { cmd: 'formatBlock', arg: '<p>', label: 'P', title: 'Body text' },
  { sep: true },
  { cmd: 'bold', label: 'B', title: 'Bold', cls: 'is-b' },
  { cmd: 'italic', label: 'I', title: 'Italic', cls: 'is-i' },
  { cmd: 'underline', label: 'U', title: 'Underline', cls: 'is-u' },
  { cmd: 'strikeThrough', label: 'S', title: 'Strikethrough', cls: 'is-s' },
  { sep: true },
  { cmd: 'insertUnorderedList', icon: BULLET_ICON, title: 'Bullet list' },
  { cmd: 'insertOrderedList', icon: NUMBER_ICON, title: 'Numbered list' },
  { cmd: 'checklist', icon: CHECK_ICON, title: 'Checklist' },
  { cmd: 'link', icon: LINK_ICON, title: 'Insert link' },
  { cmd: 'image', icon: IMAGE_ICON, title: 'Insert image' },
];

const toolbarHtml = () => TOOLBAR.map((t) => (t.sep
  ? '<span class="rte-sep" aria-hidden="true"></span>'
  : `<button type="button" class="rte-btn ${t.cls || ''}" data-cmd="${t.cmd}"${t.arg ? ` data-arg="${esc(t.arg)}"` : ''} title="${t.title}" aria-label="${t.title}">${t.icon || t.label}</button>`)).join('');

/* ---------------- editor ---------------- */
export function openNoteModal(id) {
  const existing = id ? notes().find((n) => n.id === id) : null;
  const draft = !existing ? S.noteDraft() : null;
  const n = existing || {
    id: S.uid('note'),
    title: draft?.title || '',
    body: draft?.body || '',
    folder: draft?.folder || folders()[0],
    tags: [],
    color: 'none',
    pinned: false,
    archived: false,
    date: S.todayISO(),
    updatedAt: S.todayISO(),
  };

  const body = `
    ${field('Title', input('title', n.title, 'placeholder="Untitled note" maxlength="140"'))}
    <div class="field">
      <label>Note</label>
      <div class="rte note-editor">
        <div class="rte-bar" role="toolbar" aria-label="Formatting">${toolbarHtml()}</div>
        <div class="rte-area rte-note" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Note content" data-rte-area>${n.body || ''}</div>
        <div class="note-drop" data-drop-hint>Drop or paste an image to add it</div>
      </div>
      <span class="hint">Text, headings, lists, checklists and images can all live in one note.</span>
    </div>
    <input type="file" accept="image/*" multiple hidden data-img-input>
    <div class="row-2">
      ${field('Folder', C.catSelect('folder', 'notes', n.folder))}
      ${field('Tags', input('tags', (n.tags || []).join(', '), 'placeholder="ideas, reading"'), 'Comma separated')}
    </div>
    ${field('Colour', `<div class="swatches" role="group" aria-label="Note colour">${NOTE_COLORS.map((c) => `<button type="button" class="swatch${n.color === c.id ? ' active' : ''}" data-color="${c.id}" title="${c.label}" aria-label="${c.label}" style="background:${c.bg};${c.id === 'none' ? 'border-style:dashed' : ''}">${n.color === c.id ? icon('check') : ''}</button>`).join('')}</div>`)}
    <div class="note-options-row">
      <label class="switch"><input type="checkbox" name="pinned" ${n.pinned ? 'checked' : ''}><span class="track"></span><span>Pin to top</span></label>
      <label class="switch"><input type="checkbox" name="archived" ${n.archived ? 'checked' : ''}><span class="track"></span><span>Archived</span></label>
    </div>
  `;

  openModal({
    title: existing ? 'Edit note' : 'New note',
    subtitle: existing ? `Updated ${S.fmtDate(existing.updatedAt || existing.date)}` : 'Mix text, checklists and images in one note.',
    body,
    wide: true,
    submitLabel: existing ? 'Save note' : 'Create note',
    extraFoot: existing ? `<button type="button" class="btn btn-danger left" id="note-delete">${icon('trash')} Delete</button>` : '',
    onSubmit(form) {
      const area = form.querySelector('[data-rte-area]');
      const html = serialize(area);
      const plain = S.stripHtml(html).trim();
      const title = form.elements.title.value.trim();
      const empty = !plain && !/data-img=/.test(html);
      if (!title && empty) {
        toast('Add a title or some content.', 'error');
        return false;
      }
      const payload = {
        title: title || plain.split('\n')[0].slice(0, 60) || 'Untitled note',
        body: empty ? '' : html,
        folder: form.elements.folder.value,
        tags: form.elements.tags.value.split(',').map((t) => t.trim()).filter(Boolean),
        color: form.querySelector('.swatch.active')?.dataset.color || 'none',
        pinned: form.elements.pinned.checked,
        archived: form.elements.archived.checked,
        updatedAt: S.todayISO(),
      };
      if (existing) Object.assign(existing, payload);
      else S.db.notes.unshift({ id: S.uid('note'), date: S.todayISO(), ...payload });
      S.clearNoteDraft();
      S.save('notes');
      toast(existing ? 'Note saved' : 'Note created');
      return true;
    },
  });

  const root = document.getElementById('modal-root');
  if (!root) return;
  const area = root.querySelector('[data-rte-area]');
  const fileInput = root.querySelector('[data-img-input]');
  const urls = [];

  /* --- image storage --- */
  const track = (blob) => {
    const url = URL.createObjectURL(blob);
    urls.push(url);
    return url;
  };

  function makeFigure(id, url, name = 'Note image') {
    const fig = document.createElement('figure');
    fig.className = 'note-img';
    fig.dataset.img = id;
    fig.setAttribute('contenteditable', 'false');
    const img = document.createElement('img');
    img.src = url;
    img.alt = name;
    img.loading = 'lazy';
    fig.append(img);
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'ni-x';
    x.setAttribute('aria-label', 'Remove image');
    x.setAttribute('title', 'Remove image');
    x.textContent = '×';
    fig.append(x);
    return fig;
  }

  const blockAt = () => {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    let node = sel.anchorNode;
    if (!node || !area.contains(node)) return null;
    while (node && node.parentNode !== area) node = node.parentNode;
    return node && node.parentNode === area ? node : null;
  };

  const caretTo = (node, atEnd = true) => {
    if (!node) return;
    const target = node.matches?.('.note-check') ? node.querySelector('span') || node : node;
    const range = document.createRange();
    if (target.nodeType === 3) {
      range.setStart(target, atEnd ? target.length : 0);
    } else if (target.childNodes.length) {
      const last = target.lastChild;
      if (last.nodeType === 3) range.setStart(last, atEnd ? last.length : 0);
      else range.selectNodeContents(target);
    } else {
      range.selectNodeContents(target);
    }
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    area.focus();
  };

  const insertAfterCaret = (node) => {
    const ref = blockAt();
    if (ref) ref.after(node);
    else area.appendChild(node);
    return node;
  };

  const placeAfter = (node) => {
    const range = document.createRange();
    range.setStartAfter(node);
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const makeCheck = (text = '') => {
    const row = document.createElement('div');
    row.className = 'note-check';
    row.dataset.check = '1';
    row.dataset.done = '0';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.setAttribute('contenteditable', 'false');
    box.setAttribute('aria-label', 'Toggle item');
    const span = document.createElement('span');
    span.textContent = text;
    row.append(box, span);
    return row;
  };

  async function addFiles(files) {
    const list = [...(files || [])].filter((f) => f && /^image\//.test(f.type || ''));
    if (!list.length) return;
    const ref = blockAt();
    let anchor = ref;
    for (const file of list) {
      if (file.size > 8 * 1024 * 1024) {
        toast(`${file.name || 'That image'} is larger than 8 MB.`, 'error');
        continue;
      }
      const id = `img_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      try {
        await IMG.putImage(id, file);
      } catch (err) {
        toast('Could not store that image in this browser.', 'error');
        continue;
      }
      const fig = makeFigure(id, track(file), file.name);
      if (anchor) anchor.after(fig);
      else area.appendChild(fig);
      anchor = fig;
      placeAfter(fig);
    }
    queueDraft();
  }

  /* --- hydrate stored images --- */
  (async () => {
    const figs = [...area.querySelectorAll('figure[data-img]')];
    for (const fig of figs) {
      const id = fig.dataset.img;
      const img = fig.querySelector('img');
      if (!img) continue;
      if (img.getAttribute('src')) continue;
      try {
        const blob = await IMG.getImage(id);
        if (!blob) throw new Error('missing');
        img.src = track(blob);
      } catch (err) {
        img.remove();
        fig.classList.add('missing');
        const note = document.createElement('span');
        note.className = 'ni-missing';
        note.textContent = 'Image not available';
        fig.append(note);
      }
      if (!fig.querySelector('.ni-x')) {
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'ni-x';
        x.setAttribute('aria-label', 'Remove image');
        x.textContent = '×';
        fig.append(x);
      }
    }
  })();

  /* --- colour swatches --- */
  root.querySelectorAll('.swatch').forEach((b) => {
    b.onclick = () => {
      root.querySelectorAll('.swatch').forEach((x) => {
        x.classList.remove('active');
        x.innerHTML = '';
      });
      b.classList.add('active');
      b.innerHTML = icon('check');
      queueDraft();
    };
  });

  /* --- toolbar --- */
  const restoreCaret = () => {
    area.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount && area.contains(sel.anchorNode)) return;
    const range = document.createRange();
    range.selectNodeContents(area);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  };

  root.querySelectorAll('.rte-btn').forEach((b) => {
    b.onmousedown = (ev) => ev.preventDefault();
    b.onclick = () => {
      const cmd = b.dataset.cmd;
      if (cmd === 'image') {
        if (fileInput) fileInput.click();
        return;
      }
      if (cmd === 'checklist') {
        const row = makeCheck('');
        insertAfterCaret(row);
        caretTo(row);
        queueDraft();
        return;
      }
      if (cmd === 'link') {
        const sel = window.getSelection();
        const selected = sel && !sel.isCollapsed ? String(sel).trim() : '';
        const href = prompt('Link address', selected.startsWith('http') ? selected : 'https://');
        if (!href) return;
        const url = /^(https?:\/\/|mailto:|#|\/)/i.test(href) ? href : `https://${href}`;
        if (selected) {
          restoreCaret();
          document.execCommand('createLink', false, url);
        } else {
          const a = document.createElement('a');
          a.href = url;
          a.textContent = url.replace(/^https?:\/\//, '').slice(0, 60);
          insertAfterCaret(a);
          placeAfter(a);
        }
        queueDraft();
        return;
      }
      restoreCaret();
      if (cmd === 'formatBlock') document.execCommand('formatBlock', false, b.dataset.arg);
      else document.execCommand(cmd, false, null);
      queueDraft();
    };
  });

  if (fileInput) {
    fileInput.onchange = () => {
      addFiles(fileInput.files);
      fileInput.value = '';
    };
  }

  if (area) {
    area.addEventListener('input', queueDraft);

    area.addEventListener('click', (ev) => {
      const del = ev.target.closest('.ni-x');
      if (del) {
        ev.preventDefault();
        const fig = del.closest('figure[data-img]');
        if (fig) {
          IMG.deleteImage(fig.dataset.img);
          fig.remove();
          queueDraft();
        }
        return;
      }
      const box = ev.target.closest('.note-check input');
      if (box) {
        const row = box.closest('.note-check');
        if (row) {
          row.dataset.done = box.checked ? '1' : '0';
          row.classList.toggle('done', box.checked);
          queueDraft();
        }
      }
    });

    // Enter inside a checklist starts the next item; Backspace on an empty
    // item removes it, so lists stay editable without extra controls.
    area.addEventListener('keydown', (ev) => {
      const row = ev.target.closest?.('.note-check');
      if (!row) return;
      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        const next = makeCheck('');
        row.after(next);
        caretTo(next);
        queueDraft();
      } else if (ev.key === 'Backspace') {
        const span = row.querySelector('span');
        if (span && !span.textContent.trim()) {
          ev.preventDefault();
          const prev = row.previousElementSibling;
          row.remove();
          if (prev) caretTo(prev); else { area.focus(); }
          queueDraft();
        }
      }
    });

    area.addEventListener('paste', (ev) => {
      const dt = ev.clipboardData;
      if (!dt) return;
      const files = [...(dt.files || [])].filter((f) => /^image\//.test(f.type || ''));
      if (files.length) {
        ev.preventDefault();
        addFiles(files);
        return;
      }
      const html = dt.getData('text/html');
      if (html) {
        ev.preventDefault();
        document.execCommand('insertHTML', false, html);
        queueDraft();
      }
    });

    area.addEventListener('dragover', (ev) => {
      if (![...(ev.dataTransfer?.items || [])].some((i) => i.kind === 'file')) return;
      ev.preventDefault();
      area.classList.add('dragging');
    });
    area.addEventListener('dragleave', () => area.classList.remove('dragging'));
    area.addEventListener('drop', (ev) => {
      const files = [...(ev.dataTransfer?.files || [])].filter((f) => /^image\//.test(f.type || ''));
      area.classList.remove('dragging');
      if (!files.length) return;
      ev.preventDefault();
      addFiles(files);
    });
  }

  function queueDraft() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      const form = document.getElementById('modal-form');
      if (!form) return;
      const a = form.querySelector('[data-rte-area]');
      if (!a) return;
      S.saveNoteDraft({
        id: existing ? existing.id : n.id,
        title: form.elements.title.value,
        body: serialize(a),
        folder: form.elements.folder.value,
      });
    }, 900);
  }

  // Object URLs live only as long as this editor is open.
  const cleanup = () => urls.forEach((u) => URL.revokeObjectURL(u));
  const closeButtons = root.querySelectorAll('[data-close-modal]');
  closeButtons.forEach((b) => {
    const prev = b.onclick;
    b.onclick = (ev) => {
      cleanup();
      if (prev) prev(ev);
    };
  });

  const del = root.querySelector('#note-delete');
  if (del) del.onclick = () => {
    if (!confirm('Delete this note? This cannot be undone.')) return;
    imageIds(existing.body).forEach((iid) => IMG.deleteImage(iid));
    S.db.notes = notes().filter((x) => x.id !== existing.id);
    S.save('notes');
    cleanup();
    closeModal();
    toast('Note deleted');
  };
}

/** Turn the live editor DOM into stored HTML: images keep only their id. */
function serialize(area) {
  if (!area) return '';
  const clone = area.cloneNode(true);
  clone.querySelectorAll('.ni-x').forEach((x) => x.remove());
  clone.querySelectorAll('figure[data-img] img').forEach((img) => img.removeAttribute('src'));
  clone.querySelectorAll('.note-check').forEach((row) => {
    const box = row.querySelector('input');
    const done = box ? box.checked : row.dataset.done === '1';
    row.dataset.done = done ? '1' : '0';
    row.classList.toggle('done', done);
    if (box) {
      if (done) box.setAttribute('checked', 'checked');
      else box.removeAttribute('checked');
    }
  });
  clone.querySelectorAll('a').forEach((a) => {
    if (!a.getAttribute('href')) return;
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
  return clone.innerHTML.trim();
}

/* ---------------- page ---------------- */
export function render(routeView) {
  if (routeView === 'grid' || routeView === 'list') view = routeView;
  else if ((location.hash || '').replace(/^#\/?/, '') === 'notes') view = 'grid';

  const r = DR.range('notes');
  const rows = filtered();
  const activeCount = notes().filter((n) => !n.archived).length;
  const archivedCount = notes().filter((n) => n.archived).length;
  const sub = `${activeCount} note${activeCount === 1 ? '' : 's'}${archivedCount ? ` · ${archivedCount} archived` : ''} · ${r.preset === 'all' ? 'all dates' : r.label}`;

  const toolbar = `<div class="toolbar">
    <div class="search" style="max-width:250px;margin:0;flex:1">
      ${icon('search')}
      <input id="notes-q" type="text" placeholder="Search notes…" value="${esc(filters.q)}" aria-label="Search notes">
    </div>
    <select class="select" data-nf="folder" aria-label="Filter by folder">
      <option value="all">All folders</option>
      ${folders().map((f) => `<option value="${esc(f)}"${filters.folder === f ? ' selected' : ''}>${esc(f)}</option>`).join('')}
    </select>
    <select class="select" data-nf="tag" aria-label="Filter by tag">
      <option value="all">All tags</option>
      ${allTags().map((t) => `<option value="${esc(t)}"${filters.tag === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}
    </select>
    <button class="chip ${filters.archived ? 'chip-accent' : ''}" data-act="toggle-archive-view" aria-pressed="${filters.archived}">${icon('folder')} ${filters.archived ? 'Archived' : 'Active'}</button>
    <span class="spacer"></span>
    <span class="small faint" id="notes-count">${rows.length} shown</span>
    <div class="seg">
      <a href="#/notes/grid" class="${view === 'grid' ? 'active' : ''}" aria-label="Grid view">${icon('grid')}Grid</a>
      <a href="#/notes/list" class="${view === 'list' ? 'active' : ''}" aria-label="List view">${icon('list')}List</a>
    </div>
  </div>`;

  return `
    ${pageHead('Notes', sub, `<button class="btn btn-sm" data-act="new-note-folder" title="Add a folder">${icon('plus')} Folder</button>${DR.dateRange('notes')}<button class="btn btn-primary" data-act="new-note">${icon('plus')} New note</button>`)}
    ${toolbar}
    <div id="notes-results">${resultsHtml()}</div>
  `;
}

function resultsHtml() {
  const rows = filtered();
  if (rows.length) return `<div class="notes-${view}">${rows.map(noteCard).join('')}</div>`;
  return `<div class="panel">${emptyState(
    filters.archived ? 'Nothing archived' : 'No notes yet',
    filters.archived ? 'Notes you archive will wait here.' : 'Capture a thought, a list or a snippet worth keeping.',
    `<button class="btn btn-sm btn-primary" data-act="new-note">${icon('plus')} New note</button>`,
    'folder',
  )}</div>`;
}

/* ---------------- events ---------------- */
document.addEventListener('input', (e) => {
  const el = e.target.closest('#notes-q');
  if (!el) return;
  filters.q = el.value;
  const host = document.getElementById('notes-results');
  if (!host) return;
  host.innerHTML = resultsHtml();
  const countEl = document.querySelector('#notes-count');
  if (countEl) countEl.textContent = `${filtered().length} shown`;
});

document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-nf]');
  if (!el) return;
  filters[el.dataset.nf] = el.value;
  rerender();
});

document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('note-card')) {
    e.preventDefault();
    openNoteModal(e.target.dataset.id);
  }
});

export const ACTIONS = {
  'new-note': () => openNoteModal(),
  'edit-note': (el) => openNoteModal(el.dataset.id),
  'pin-note': (el) => {
    const n = notes().find((x) => x.id === el.dataset.id);
    if (!n) return;
    n.pinned = !n.pinned;
    n.updatedAt = S.todayISO();
    S.save('notes');
    toast(n.pinned ? 'Note pinned' : 'Note unpinned');
  },
  'archive-note': (el) => {
    const n = notes().find((x) => x.id === el.dataset.id);
    if (!n) return;
    n.archived = !n.archived;
    if (n.archived) n.pinned = false;
    n.updatedAt = S.todayISO();
    S.save('notes');
    toast(n.archived ? 'Note archived' : 'Note restored');
  },
  'delete-note': (el) => {
    const n = notes().find((x) => x.id === el.dataset.id);
    if (!n) return;
    if (!confirm(`Delete “${n.title || 'this note'}”? This cannot be undone.`)) return;
    imageIds(n.body).forEach((iid) => IMG.deleteImage(iid));
    S.db.notes = notes().filter((x) => x.id !== n.id);
    S.save('notes');
    toast('Note deleted');
  },
  'toggle-archive-view': () => {
    filters.archived = !filters.archived;
    rerender();
  },
  'new-note-folder': () => C.openQuickAdd('notes'),
};

/* Central category configuration: storage helpers, dropdown builders and the
   Settings management UI. Records keep the category name (events keep the
   stable id), so renames are cascaded onto existing records here. */
import * as S from './store.js';
import { icon, esc, toast, openModal, closeModal, field, input } from './ui.js';
import { EVENT_EMOJIS } from './calemoji.js';

const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));
const moduleOf = (id) => S.CATEGORY_MODULES.find((m) => m.id === id) || S.CATEGORY_MODULES[0];
let activeModule = 'tasks';

export const list = (moduleId) => S.catList(moduleId);
export const names = (moduleId) => S.catNames(moduleId);
export const find = (moduleId, name) => S.catByName(moduleId, name);
export const colorOf = (moduleId, name, fallback) => S.catColor(moduleId, name, fallback);
export const iconOf = (moduleId, name, fallback) => S.catIcon(moduleId, name, fallback);
export const keyOf = (moduleId) => moduleOf(moduleId).key || 'name';

const slug = (name, taken) => {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'category';
  let id = base;
  let n = 2;
  while (taken.includes(id)) id = `${base}-${n++}`;
  return id;
};

/* ---------------- usage + cascades ---------------- */
const inUse = (moduleId) => (v) => v;

export function usage(moduleId, cat) {
  const m = moduleOf(moduleId);
  const hit = (v) => (m.key === 'id' ? v === cat.id : v === cat.name);
  switch (moduleId) {
    case 'tasks': return S.db.tasks.filter((t) => hit(t.project)).length;
    case 'habits': return S.db.habits.filter((h) => hit(h.category)).length;
    case 'learning': return S.db.courses.filter((c) => hit(c.category)).length;
    case 'events': return S.db.events.filter((e) => hit(e.type)).length;
    case 'goals': return S.db.goals.filter((g) => hit(g.category)).length;
    case 'fin-expense': return S.db.transactions.filter((t) => (t.type === 'income' ? false : hit(t.category))).length;
    case 'fin-income': return S.db.transactions.filter((t) => (t.type === 'income' ? hit(t.category) : false)).length;
    case 'notes': return S.db.notes.filter((n) => hit(n.folder)).length;
    case 'period': return Object.values(S.db.periodDays || {}).filter((d) => Array.isArray(d.symptoms) && d.symptoms.includes(cat.name)).length;
    default: return 0;
  }
}

function assign(moduleId, from, to) {
  const m = moduleOf(moduleId);
  const swipe = (arr, fieldName) => arr.forEach((r) => {
    if ((m.key === 'id' ? r[fieldName] === from.id : r[fieldName] === from.name)) r[fieldName] = m.key === 'id' ? to.id : to.name;
  });
  if (moduleId === 'tasks') swipe(S.db.tasks, 'project');
  if (moduleId === 'habits') swipe(S.db.habits, 'category');
  if (moduleId === 'learning') swipe(S.db.courses, 'category');
  if (moduleId === 'events') swipe(S.db.events, 'type');
  if (moduleId === 'goals') swipe(S.db.goals, 'category');
  if (moduleId === 'notes') {
    swipe(S.db.notes, 'folder');
    S.db.notesFolders = (S.db.notesFolders || []).map((f) => (f === from.name ? to.name : f));
  }
  if (moduleId === 'fin-expense' || moduleId === 'fin-income') {
    const type = moduleId === 'fin-income' ? 'income' : 'expense';
    S.db.transactions.forEach((t) => {
      const tType = t.type === 'income' ? 'income' : 'expense';
      if (tType === type && t.category === from.name) t.category = to.name;
    });
  }
  if (moduleId === 'period') {
    Object.values(S.db.periodDays || {}).forEach((d) => {
      if (Array.isArray(d.symptoms)) d.symptoms = d.symptoms.map((s) => (s === from.name ? to.name : s));
    });
    S.db.periodSettings.symptoms = (S.db.periodSettings.symptoms || []).map((s) => (s === from.name ? to.name : s));
  }
}

function syncPeriod() {
  const names = S.catNames('period');
  S.db.periodSettings.symptoms = names;
}

/* ---------------- mutations ---------------- */
export function addCategory(moduleId, values) {
  const name = (values.name || '').trim().slice(0, 40);
  if (!name) return { error: 'Give the category a name.' };
  const all = S.db.categories[moduleId] || (S.db.categories[moduleId] = []);
  if (all.some((c) => c.name.toLowerCase() === name.toLowerCase())) return { error: 'That category already exists.' };
  const cat = {
    id: slug(name, all.map((c) => c.id)),
    name,
    color: values.color || S.CAT_PALETTE[all.length % S.CAT_PALETTE.length],
    icon: values.icon || 'grid',
    ...(values.emoji ? { emoji: String(values.emoji) } : {}),
    archived: false,
    order: all.length,
  };
  all.push(cat);
  if (moduleId === 'period') syncPeriod();
  S.save('categories');
  return { cat };
}

export function updateCategory(moduleId, id, values) {
  const all = S.db.categories[moduleId] || [];
  const cat = all.find((c) => c.id === id);
  if (!cat) return { error: 'Category not found.' };
  const name = (values.name || '').trim().slice(0, 40);
  if (!name) return { error: 'Give the category a name.' };
  if (all.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) return { error: 'Another category already uses that name.' };
  if (name !== cat.name) {
    assign(moduleId, cat, { ...cat, name });
    cat.name = name;
  }
  if (values.color) cat.color = values.color;
  if (values.icon) cat.icon = values.icon;
  if (values.emoji !== undefined) {
    if (values.emoji) cat.emoji = String(values.emoji);
    else delete cat.emoji;
  }
  if (typeof values.archived === 'boolean') cat.archived = values.archived;
  if (moduleId === 'period') syncPeriod();
  S.save('categories');
  return { cat };
}

export function setArchived(moduleId, id, archived) {
  const cat = (S.db.categories[moduleId] || []).find((c) => c.id === id);
  if (!cat) return;
  cat.archived = archived;
  if (moduleId === 'period') syncPeriod();
  S.save('categories');
  toast(archived ? `“${cat.name}” archived — hidden from new entries` : `“${cat.name}” restored`);
}

export function moveCategory(moduleId, id, dir) {
  const all = (S.db.categories[moduleId] || []).slice().sort((a, b) => a.order - b.order);
  const i = all.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= all.length) return;
  all.forEach((c, k) => { c.order = k; });
  const [a, b] = [all[i], all[j]];
  const tmp = a.order;
  a.order = b.order;
  b.order = tmp;
  S.save('categories');
}

export function deleteCategory(moduleId, id, reassignTo) {
  const all = S.db.categories[moduleId] || [];
  const cat = all.find((c) => c.id === id);
  if (!cat) return { error: 'Category not found.' };
  const used = usage(moduleId, cat);
  if (used && !reassignTo) return { error: `“${cat.name}” is used by ${used} record${used === 1 ? '' : 's'}. Reassign them or archive it instead.` };
  if (used && reassignTo) {
    const target = all.find((c) => c.name === reassignTo && c.id !== id);
    if (!target) return { error: 'Pick a category to move those records to.' };
    assign(moduleId, cat, target);
  }
  S.db.categories[moduleId] = all.filter((c) => c.id !== id).map((c, k) => ({ ...c, order: k }));
  if (moduleId === 'period') syncPeriod();
  S.save('categories');
  return { ok: true };
}

/* ---------------- dropdowns ---------------- */
export function optionsHtml(moduleId, selected) {
  const m = moduleOf(moduleId);
  const cats = S.catList(moduleId, true).filter((c) => !c.archived || (m.key === 'id' ? c.id === selected : c.name === selected));
  return cats.map((c) => {
    const val = m.key === 'id' ? c.id : c.name;
    return `<option value="${esc(val)}"${String(val) === String(selected) ? ' selected' : ''}>${esc(c.name)}${c.archived ? ' (archived)' : ''}</option>`;
  }).join('');
}

export function catSelect(name, moduleId, selected, attrs = '') {
  const m = moduleOf(moduleId);
  return `<select class="select" name="${name}" data-cat-add="${moduleId}" ${attrs}>${optionsHtml(moduleId, selected)}<option value="__add__">+ Add category</option></select>`;
}

/* ---------------- quick add / edit modal ---------------- */
function colorPicker(selected) {
  return `<div class="cat-swatches" role="group" aria-label="Category colour">${S.CAT_PALETTE.map((c) => `
    <label class="cat-swatch" style="--c:${c}"><input type="radio" name="color" value="${c}"${c === selected ? ' checked' : ''}><span></span></label>`).join('')}</div>`;
}

function iconPicker(selected) {
  return `<div class="cat-icons" role="group" aria-label="Category icon">${S.CAT_ICONS.map((n) => `
    <label class="cat-icon-opt" title="${n}"><input type="radio" name="icon" value="${n}"${n === selected ? ' checked' : ''}><span>${icon(n)}</span></label>`).join('')}</div>`;
}

function emojiPicker(selected = '') {
  return `<div class="cat-icons" role="group" aria-label="Default emoji">
    <label class="cat-icon-opt" title="None"><input type="radio" name="emoji" value=""${!selected ? ' checked' : ''}><span>—</span></label>
    ${EVENT_EMOJIS.slice(0, 14).map((it) => `
      <label class="cat-icon-opt" title="${esc(it.label)}"><input type="radio" name="emoji" value="${it.emoji}"${it.emoji === selected ? ' checked' : ''}><span>${it.emoji}</span></label>`).join('')}
  </div>`;
}

export function openCategoryModal(moduleId, id, onDone) {
  const m = moduleOf(moduleId);
  const cat = id ? (S.db.categories[moduleId] || []).find((c) => c.id === id) : null;
  openModal({
    title: cat ? 'Edit category' : 'New category',
    subtitle: `${m.label} · ${m.hint}`,
    body: `
      ${field('Name', input('name', cat?.name || '', 'maxlength="40" required placeholder="e.g. Wellness"'))}
      ${field('Colour', colorPicker(cat?.color || S.CAT_PALETTE[(S.db.categories[moduleId] || []).length % S.CAT_PALETTE.length]))}
      ${moduleId === 'events' ? field('Default emoji', emojiPicker(cat?.emoji || '')) : ''}
      ${field('Icon', iconPicker(cat?.icon || 'grid'))}
      ${cat ? `<label class="switch"><input type="checkbox" name="archived" ${cat.archived ? 'checked' : ''}><span class="track"></span><span>Archived (hidden from new entries)</span></label>` : ''}`,
    submitLabel: cat ? 'Save changes' : 'Add category',
    onSubmit: (form) => {
      const data = {
        name: form.name.value,
        color: (form.querySelector('input[name="color"]:checked') || {}).value,
        icon: (form.querySelector('input[name="icon"]:checked') || {}).value,
        ...(moduleId === 'events' ? { emoji: (form.querySelector('input[name="emoji"]:checked') || {}).value || '' } : {}),
      };
      if (cat) data.archived = form.archived.checked;
      const res = cat ? updateCategory(moduleId, id, data) : addCategory(moduleId, data);
      if (res.error) {
        toast(res.error, 'error');
        return false;
      }
      toast(cat ? 'Category updated' : `“${data.name}” added`);
      rerender();
      if (onDone) onDone(res.cat);
      return true;
    },
  });
}

export function openQuickAdd(moduleId, onDone) {
  openCategoryModal(moduleId, null, onDone);
}

document.addEventListener('focusin', (e) => {
  const sel = e.target.closest?.('select[data-cat-add]');
  if (sel) sel.dataset.prev = sel.value;
});

/* A small floating panel, not a modal: the module form underneath must keep
   its values while a category is added from inside it. */
let quickPanel = null;
function closeQuickPanel() {
  if (quickPanel) quickPanel.remove();
  quickPanel = null;
}

function openQuickPanel(moduleId, select) {
  closeQuickPanel();
  const m = moduleOf(moduleId);
  const rect = select.getBoundingClientRect();
  const panel = document.createElement('div');
  panel.className = 'cat-quick';
  panel.style.top = `${Math.min(window.innerHeight - 220, rect.bottom + 6)}px`;
  panel.style.left = `${Math.max(8, Math.min(window.innerWidth - 260, rect.left))}px`;
  panel.innerHTML = `<b>New ${esc(m.label.toLowerCase())} category</b>
    <input class="input" maxlength="40" placeholder="Category name" aria-label="New category name">
    <div class="cat-swatches">${S.CAT_PALETTE.slice(0, 8).map((c, i) => `<label class="cat-swatch" style="--c:${c}"><input type="radio" name="qcolor" value="${c}"${i === 0 ? ' checked' : ''}><span></span></label>`).join('')}</div>
    <div class="cat-quick-foot"><button type="button" class="btn btn-sm" data-cancel>Cancel</button><button type="button" class="btn btn-sm btn-primary" data-save>Add</button></div>`;
  document.body.appendChild(panel);
  quickPanel = panel;
  const input = panel.querySelector('input');
  setTimeout(() => input.focus(), 20);
  const save = () => {
    const name = input.value.trim();
    if (!name) return input.focus();
    const color = (panel.querySelector('input[name="qcolor"]:checked') || {}).value;
    const res = addCategory(moduleId, { name, color });
    if (res.error) {
      toast(res.error, 'error');
      return;
    }
    if (![...select.options].some((o) => o.value === res.cat.name)) {
      const opt = document.createElement('option');
      opt.value = res.cat.name;
      opt.textContent = res.cat.name;
      select.insertBefore(opt, select.lastElementChild);
    }
    select.value = m.key === 'id' ? res.cat.id : res.cat.name;
    closeQuickPanel();
    select.dispatchEvent(new Event('change', { bubbles: true }));
    toast(`“${name}” added`);
  };
  panel.querySelector('[data-save]').onclick = save;
  panel.querySelector('[data-cancel]').onclick = closeQuickPanel;
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      save();
    }
    if (e.key === 'Escape') closeQuickPanel();
  });
  setTimeout(() => {
    const off = (ev) => {
      if (!panel.contains(ev.target)) {
        closeQuickPanel();
        document.removeEventListener('mousedown', off);
      }
    };
    document.addEventListener('mousedown', off);
  }, 10);
}

document.addEventListener('change', (e) => {
  const sel = e.target.closest?.('select[data-cat-add]');
  if (!sel || sel.value !== '__add__') return;
  const moduleId = sel.dataset.catAdd;
  const prev = sel.dataset.prev && sel.dataset.prev !== '__add__' ? sel.dataset.prev : '';
  sel.value = prev || (S.catNames(moduleId)[0] || '');
  openQuickPanel(moduleId, sel);
});

/* ---------------- settings section ---------------- */
export function section() {
  const m = moduleOf(activeModule);
  const all = S.catList(activeModule, true).slice().sort((a, b) => a.order - b.order);
  const rows = all.map((c, i) => {
    const used = usage(activeModule, c);
    return `<tr class="${c.archived ? 'is-archived' : ''}">
      <td class="cat-order">
        <button class="icon-btn" data-act="cat-up" data-id="${c.id}" ${i === 0 ? 'disabled' : ''} aria-label="Move up" title="Move up">${icon('arrow', 'style="transform:rotate(-90deg)"')}</button>
        <button class="icon-btn" data-act="cat-down" data-id="${c.id}" ${i === all.length - 1 ? 'disabled' : ''} aria-label="Move down" title="Move down">${icon('arrow', 'style="transform:rotate(90deg)"')}</button>
      </td>
      <td><span class="cat-dot" style="--c:${c.color}">${c.emoji ? `<span>${c.emoji}</span>` : icon(c.icon || 'grid')}</span>
        <b>${esc(c.name)}</b>${c.archived ? '<span class="cat-arch">Archived</span>' : ''}</td>
      <td class="cat-color-cell"><span class="cat-chip" style="--c:${c.color}" title="${esc(c.color)}"><i></i>${esc(c.color)}</span></td>
      <td class="cat-used">${used ? `${used} record${used === 1 ? '' : 's'}` : '—'}</td>
      <td class="cat-actions">
        <button class="icon-btn" data-act="cat-edit" data-id="${c.id}" aria-label="Edit ${esc(c.name)}" title="Edit">${icon('pen')}</button>
        <button class="icon-btn" data-act="cat-archive" data-id="${c.id}" aria-label="${c.archived ? 'Restore' : 'Archive'} ${esc(c.name)}" title="${c.archived ? 'Restore' : 'Archive'}">${icon(c.archived ? 'refresh' : 'folder')}</button>
        <button class="icon-btn danger" data-act="cat-del" data-id="${c.id}" aria-label="Delete ${esc(c.name)}" title="Delete">${icon('trash')}</button>
      </td>
    </tr>`;
  }).join('');
  return `<section class="panel settings-section" id="set-categories">
    <div class="panel-head">
      <div class="panel-head-text">
        <h2>Category configuration</h2>
        <span class="sub">Every dropdown, filter and chart reads these lists</span>
      </div>
    </div>
    <div class="cat-cfg">
      <nav class="cat-tabs" aria-label="Category modules">
        ${S.CATEGORY_MODULES.map((x) => `<button class="${x.id === activeModule ? 'active' : ''}" data-act="cat-tab" data-module="${x.id}">${icon(x.icon)}<span>${esc(x.label)}</span><small>${S.catList(x.id).length}</small></button>`).join('')}
      </nav>
      <div class="cat-pane">
        <div class="cat-pane-head">
          <div><b>${esc(m.label)}</b><small>${esc(m.hint)} · ${all.length} categor${all.length === 1 ? 'y' : 'ies'}</small></div>
          <button class="btn btn-primary" data-act="cat-new">${icon('plus')} Add category</button>
        </div>
        <div class="cat-table-wrap">
          <table class="cat-table">
            <thead><tr><th></th><th>Name</th><th>Colour</th><th>Used by</th><th></th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5" class="small faint" style="padding:14px">No categories yet — add one to get started.</td></tr>'}</tbody>
          </table>
        </div>
        <p class="small faint" style="margin:10px 0 0">Archiving hides a category from new entries but keeps it on existing records. Deleting asks you to move its records first.</p>
      </div>
    </div>
  </section>`;
}

export const ACTIONS = {
  'cat-tab': (el) => {
    activeModule = el.dataset.module;
    rerender();
  },
  'cat-new': () => openCategoryModal(activeModule),
  'cat-edit': (el) => openCategoryModal(activeModule, el.dataset.id),
  'cat-up': (el) => moveCategory(activeModule, el.dataset.id, -1),
  'cat-down': (el) => moveCategory(activeModule, el.dataset.id, 1),
  'cat-archive': (el) => {
    const cat = (S.db.categories[activeModule] || []).find((c) => c.id === el.dataset.id);
    if (cat) setArchived(activeModule, cat.id, !cat.archived);
  },
  'cat-del': (el) => {
    const cat = (S.db.categories[activeModule] || []).find((c) => c.id === el.dataset.id);
    if (!cat) return;
    const used = usage(activeModule, cat);
    if (!used) {
      if (!confirm(`Delete “${cat.name}”? No records use it.`)) return;
      deleteCategory(activeModule, cat.id);
      toast('Category deleted');
      return;
    }
    const others = S.catList(activeModule).filter((c) => c.id !== cat.id);
    openModal({
      title: 'Category in use',
      subtitle: `“${cat.name}” is used by ${used} record${used === 1 ? '' : 's'}.`,
      body: `<p class="small">Move those records to another category, or archive this one so the records keep their label.</p>
        ${field('Move records to', `<select class="select" name="to">${others.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('')}</select>`)}`,
      submitLabel: 'Move & delete',
      extraFoot: `<button type="button" class="btn" data-act="cat-archive-instead">Archive instead</button>`,
      onSubmit: (form) => {
        const res = deleteCategory(activeModule, cat.id, form.to.value);
        if (res.error) {
          toast(res.error, 'error');
          return false;
        }
        toast(`Records moved to “${form.to.value}”`);
        rerender();
        return true;
      },
    });
    setTimeout(() => {
      const btn = document.querySelector('[data-act="cat-archive-instead"]');
      if (btn) btn.onclick = () => {
        closeModal();
        setArchived(activeModule, cat.id, true);
      };
    }, 30);
  },
};

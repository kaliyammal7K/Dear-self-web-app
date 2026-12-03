import * as S from '../store.js';
import { icon, esc, progress, pageHead, toast, field, select, openModal } from '../ui.js';
import { section as categoriesSection, ACTIONS as CATEGORY_ACTIONS } from '../cats.js';
import { section as miraSection } from '../mira/settings.js';

const rerender = () => document.dispatchEvent(new CustomEvent('lt:rerender'));
let lastBackupLoaded = false;
const TABS = [
  ['profile', 'Profile'],
  ['categories', 'Categories'],
  ['prefs', 'Preferences'],
  ['finance', 'Finance'],
  ['mira', 'Mira'],
  ['data', 'Data & backup'],
  ['about', 'About'],
];
let tab = 'profile';

function counts() {
  return [
    ['Tasks', S.db.tasks.length],
    ['Habits', S.db.habits.length],
    ['Courses', S.db.courses.length],
    ['Events', S.db.events.length],
    ['Goals', S.db.goals.length],
    ['Transactions', S.db.transactions.length],
  ];
}

export function render() {
  const p = S.db.profile;
  const size = S.storageSize();
  const sampleTotal = S.sampleCount();
  const quota = 5 * 1024 * 1024;
  const lastBackup = (() => {
    try {
      const raw = localStorage.getItem(S.BACKUP_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed.exportedAt ? new Date(parsed.exportedAt) : null;
    } catch (e) {
      return null;
    }
  })();

  return `
    ${pageHead('Settings', 'Your profile, preferences and local data', `<button class="btn" data-act="export-data">${icon('download')} Export backup</button>`)}
    <div class="settings-layout">
      <nav class="settings-nav" aria-label="Settings sections" role="tablist">
        ${TABS.map(([id, label]) => `<button class="${tab === id ? 'active' : ''}" role="tab" aria-selected="${tab === id}" data-act="settings-tab" data-tab="${id}">${label}</button>`).join('')}
      </nav>

      <div>
        ${tab === 'categories' ? categoriesSection() : ''}
        ${tab === 'mira' ? miraSection() : ''}
        ${tab === 'profile' ? `
        <section class="panel settings-section" id="set-profile">
          <div class="panel-head">
            <div class="panel-head-text">
              <h2>Profile</h2>
              <span class="sub">Shown across the workspace</span>
            </div>
          </div>
          <form data-inline="settings-profile">
            <div class="form-row">
              <div class="fr-label"><b>Name</b><small>Used in the greeting and sidebar.</small></div>
              <div class="fr-body"><input class="input" name="name" value="${esc(p.name || '')}" maxlength="60" required></div>
            </div>
            <div class="form-row">
              <div class="fr-label"><b>Email</b><small>Only stored on this device.</small></div>
              <div class="fr-body"><input class="input" type="email" name="email" value="${esc(p.email || '')}" placeholder="you@example.com"></div>
            </div>
            <div class="form-row">
              <div class="fr-label"><b>Role</b><small>A short line under your name.</small></div>
              <div class="fr-body"><input class="input" name="role" value="${esc(p.role || '')}" placeholder="e.g. Product designer" maxlength="60"></div>
            </div>
            <div class="form-row">
              <div class="fr-label"></div>
              <div class="fr-body"><button class="btn btn-primary" type="submit">Save profile</button></div>
            </div>
          </form>
        </section>` : ''}

        ${tab === 'prefs' ? `
        <section class="panel settings-section" id="set-prefs">
          <div class="panel-head">
            <div class="panel-head-text">
              <h2>Preferences</h2>
              <span class="sub">How the workspace behaves</span>
            </div>
          </div>
          <form data-inline="settings-prefs">
            <div class="form-row">
              <div class="fr-label"><b>Week starts on</b><small>Affects calendars and weekly charts.</small></div>
              <div class="fr-body">${select('weekStart', [{ value: 1, label: 'Monday' }, { value: 0, label: 'Sunday' }], p.weekStart, 'style="max-width:220px"')}</div>
            </div>
            <div class="form-row">
              <div class="fr-label"><b>Theme</b><small>Light is the default for daytime planning.</small></div>
              <div class="fr-body">${select('theme', [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }], p.theme, 'style="max-width:220px"')}</div>
            </div>
            <div class="form-row">
              <div class="fr-label"></div>
              <div class="fr-body"><button class="btn btn-primary" type="submit">Save preferences</button></div>
            </div>
          </form>
        </section>` : ''}

        ${tab === 'finance' ? `
        <section class="panel settings-section" id="set-finance">
          <div class="panel-head">
            <div class="panel-head-text">
              <h2>Finance</h2>
              <span class="sub">Amounts are displayed in INR</span>
            </div>
          </div>
          <form data-inline="settings-finance">
            <div class="form-row">
              <div class="fr-label"><b>Currency</b><small>Dear Self records money in Indian rupees.</small></div>
              <div class="fr-body"><input class="input" value="INR — Indian Rupee (₹)" readonly></div>
            </div>
            <div class="form-row">
              <div class="fr-label"><b>Monthly budget</b><small>Used for the budget panel and spending alerts.</small></div>
              <div class="fr-body">
                <div style="display:flex;align-items:center;gap:8px;max-width:260px">
                  <span class="faint">₹</span>
                  <input class="input" type="number" name="monthlyBudget" min="0" step="500" value="${S.monthBudget()}">
                </div>
                <span class="small faint">Currently ${S.inr(S.monthBudget())} per month.</span>
              </div>
            </div>
            <div class="form-row">
              <div class="fr-label"></div>
              <div class="fr-body"><button class="btn btn-primary" type="submit">Save finance settings</button></div>
            </div>
          </form>
        </section>` : ''}

        ${tab === 'data' ? `
        <section class="panel settings-section" id="set-data">
          <div class="panel-head">
            <div class="panel-head-text">
              <h2>Data & backup</h2>
              <span class="sub">Everything stays in this browser</span>
            </div>
          </div>
          <div class="form-row">
            <div class="fr-label"><b>Storage status</b><small>Local persistence health and automatic versioned snapshots.</small></div>
            <div class="fr-body">
              ${(() => {
                const st = S.getSaveStatus();
                const savedTxt = st.lastSavedAt ? new Date(st.lastSavedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Not yet';
                const bkTxt = st.lastBackupAt ? new Date(st.lastBackupAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Not yet';
                return `<div class="small" style="color:${st.state === 'error' ? 'var(--red)' : 'var(--ink-2)'}">${st.state === 'error' ? `Save failed: ${esc(st.error || 'Storage error')}` : 'All changes saved locally'}</div>
                <div class="small faint">Last saved: ${esc(savedTxt)} · Last auto-backup: ${esc(bkTxt)}</div>`;
              })()}
            </div>
          </div>
          <div class="form-row">
            <div class="fr-label"><b>Export backup</b><small>Download a JSON file with every task, habit, course, goal, event, transaction, note and period record.</small></div>
            <div class="fr-body"><button class="btn" data-act="export-data">${icon('download')} Download JSON backup</button></div>
          </div>
          <div class="form-row">
            <div class="fr-label"><b>Import or restore backup</b><small>Import a Dear Self JSON backup (merge or replace) or restore an automatic local snapshot.</small></div>
            <div class="fr-body">
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button class="btn" data-act="trigger-import">${icon('upload')} Choose backup file</button>
                <button class="btn" data-act="restore-snapshot" ${lastBackup ? '' : 'disabled title="No snapshot saved yet"'}>Restore latest snapshot</button>
              </div>
              <input type="file" id="import-file" accept=".json,application/json" hidden>
              <span class="small faint">${lastBackup ? `Last backup: ${lastBackup.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'No backup snapshot saved yet.'}</span>
              ${(() => {
                const snaps = S.listBackups().slice(0, 5);
                if (!snaps.length) return '';
                return `<div style="display:grid;gap:6px;margin-top:10px;">
                  ${snaps.map((b) => `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);font-size:12px;">
                      <div>
                        <b>${esc(new Date(b.savedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</b>
                        <div class="small faint">${esc(b.summary || b.reason || 'Snapshot')}</div>
                      </div>
                      <button class="btn btn-sm" type="button" data-act="restore-backup" data-id="${esc(b.id)}">Restore</button>
                    </div>`).join('')}
                </div>`;
              })()}
            </div>
          </div>
          ${S.diaryArchive()?.entries?.length ? `<div class="form-row">
            <div class="fr-label"><b>Archived diary entries</b><small>${S.diaryArchive().entries.length} entr${S.diaryArchive().entries.length === 1 ? 'y was' : 'ies were'} saved before the Diary module was removed. Download them to keep your words.</small></div>
            <div class="fr-body"><button class="btn" data-act="export-diary-archive">${icon('download')} Download diary archive</button></div>
          </div>` : ''}
          <div class="form-row">
            <div class="fr-label"><b>Storage used</b><small>Browser local storage limit is roughly 5 MB.</small></div>
            <div class="fr-body">
              <div class="storage-bar" style="max-width:320px"><i style="width:${Math.max(2, Math.min(100, (size / quota) * 100))}%"></i></div>
              <span class="small faint">${S.bytes(size)} used · ${S.bytes(Math.max(0, quota - size))} available</span>
              <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:10px">
                ${counts().map(([k, v]) => `<span class="small faint">${k}: <b style="color:var(--ink-2);font-weight:500">${v}</b></span>`).join('')}
              </div>
            </div>
          </div>
          <div class="form-row">
            <div class="fr-label"><b>Sample data</b><small>${sampleTotal ? `${sampleTotal} sample ${sampleTotal === 1 ? 'entry' : 'entries'} left. Clear them when you no longer need the examples.` : 'No sample entries left — the workspace is your own data only.'}</small></div>
            <div class="fr-body"><button class="btn" data-act="clear-sample" ${sampleTotal ? '' : 'disabled'}>${icon('trash')} Clear sample data</button></div>
          </div>
          <div class="form-row">
            <div class="fr-label"><b>Reload sample data</b><small>Replace everything with one fresh sample entry per module.</small></div>
            <div class="fr-body"><button class="btn" data-act="reset-demo">${icon('refresh')} Load sample data</button></div>
          </div>
          <div class="form-row">
            <div class="fr-label"><b style="color:var(--red)">Clear all data</b><small>Removes every record from this browser. Export a backup first.</small></div>
            <div class="fr-body"><button class="btn btn-danger" data-act="clear-data">${icon('trash')} Clear all data</button></div>
          </div>
        </section>` : ''}

        ${tab === 'about' ? `
        <section class="panel settings-section" id="set-about">
          <div class="panel-head">
            <div class="panel-head-text">
              <h2>About Dear Self</h2>
              <span class="sub">Version 1.0 · local-first personal workspace</span>
            </div>
          </div>
          <div class="form-row">
            <div class="fr-label"><b>Workspace info</b><small>Local architecture & privacy</small></div>
            <div class="fr-body">
              <span class="small muted">Tasks, habits, learning, goals, calendar and finance in one place. No account, no server — your data never leaves this browser unless you export it.</span>
              <span class="small faint">Last updated ${new Date(S.db.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          </div>
        </section>` : ''}
      </div>
    </div>`;
}

export function submitInline(form) {
  const kind = form.dataset.inline;
  const f = form.elements;
  if (kind === 'settings-profile') {
    const name = f.name.value.trim();
    if (!name) {
      toast('Name cannot be empty.', 'error');
      return false;
    }
    S.db.profile.name = name;
    S.db.profile.email = f.email.value.trim();
    S.db.profile.role = f.role.value.trim();
    S.save('settings');
    toast('Profile saved');
    return true;
  }
  if (kind === 'settings-prefs') {
    S.db.profile.weekStart = Number(f.weekStart.value) === 0 ? 0 : 1;
    S.db.profile.theme = f.theme.value === 'dark' ? 'dark' : 'light';
    S.applyTheme();
    S.save('settings');
    toast('Preferences saved');
    return true;
  }
  if (kind === 'settings-finance') {
    const budget = Number(f.monthlyBudget.value);
    if (!Number.isFinite(budget) || budget < 0) {
      toast('Enter a valid budget.', 'error');
      return false;
    }
    S.db.profile.monthlyBudget = budget;
    delete S.db.profile.sampleBudget;
    S.save('settings');
    toast('Finance settings saved');
    return true;
  }
  return false;
}

async function downloadBackup() {
  const payload = await S.exportData();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `dear-self-backup-${S.todayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  lastBackupLoaded = true;
  toast('Backup downloaded');
  rerender();
}

function openImportPreviewModal(text) {
  const info = S.inspectBackup(text);
  if (!info.ok) {
    toast(info.error || 'That file is not a valid Dear Self backup.', 'error');
    return;
  }
  const c = info.counts;
  const hasExisting = (S.db.tasks.length + S.db.habits.length + S.db.courses.length + S.db.events.length + S.db.goals.length + S.db.transactions.length + S.db.notes.length + S.db.periods.length) > 0;
  const defaultMode = hasExisting ? 'merge' : 'replace';

  const summaryRows = [
    ['Tasks', c.tasks],
    ['Habits', c.habits],
    ['Courses', c.courses],
    ['Events', c.events],
    ['Goals', c.goals],
    ['Transactions', c.transactions],
    ['Period records', c.periods],
    ['Notes', c.notes],
  ];

  const subtitleParts = [];
  if (info.profileName) subtitleParts.push(`Profile: ${info.profileName}`);
  if (info.exportedAt) subtitleParts.push(`Exported ${new Date(info.exportedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`);

  const curriculumNote = (c.lessons || c.topics || c.subtopics)
    ? `<div class="small faint" style="margin-top:6px">Includes ${c.lessons} lessons, ${c.topics} topics, ${c.subtopics} subtopics${c.noteImages ? ` and ${c.noteImages} note image${c.noteImages === 1 ? '' : 's'}` : ''}.</div>`
    : (c.noteImages ? `<div class="small faint" style="margin-top:6px">Includes ${c.noteImages} note image${c.noteImages === 1 ? '' : 's'}.</div>` : '');

  const body = `
    <div style="border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--surface-2);margin-bottom:14px">
      <div class="small" style="font-weight:600;margin-bottom:8px;color:var(--ink)">Records found in backup</div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 16px">
        ${summaryRows.map(([label, val]) => `<div style="display:flex;justify-content:space-between;font-size:12.5px"><span class="muted">${label}</span><b>${val}</b></div>`).join('')}
      </div>
      ${curriculumNote}
    </div>
    <div style="display:grid;gap:8px">
      <label style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;cursor:pointer">
        <input type="radio" name="importMode" value="merge" ${defaultMode === 'merge' ? 'checked' : ''} style="margin-top:3px">
        <span>
          <b style="display:block;font-size:13px">Merge with existing data</b>
          <small class="faint">Keeps your current workspace and adds non-duplicate records from the backup.</small>
        </span>
      </label>
      <label style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;cursor:pointer">
        <input type="radio" name="importMode" value="replace" ${defaultMode === 'replace' ? 'checked' : ''} style="margin-top:3px">
        <span>
          <b style="display:block;font-size:13px">Replace entire workspace</b>
          <small class="faint">Replaces all current data in this browser with the backup.</small>
        </span>
      </label>
    </div>
  `;

  openModal({
    title: 'Import Dear Self backup',
    subtitle: subtitleParts.join(' · ') || 'Review records before importing',
    body,
    submitLabel: 'Import backup',
    async onSubmit(form) {
      const mode = form.elements.importMode?.value === 'merge' ? 'merge' : 'replace';
      const result = await S.importData(text, { mode });
      if (!result.ok) {
        toast(result.error || 'Import failed.', 'error');
        return false;
      }
      toast(result.message || 'Backup imported');
      rerender();
      return true;
    },
  });
}

document.addEventListener('change', (e) => {
  if (e.target.id !== 'import-file') return;
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (file.size > 32 * 1024 * 1024) {
    toast('That file is too large for browser storage.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    openImportPreviewModal(String(reader.result || ''));
  };
  reader.onerror = () => toast('Could not read that file.', 'error');
  reader.readAsText(file);
});

export const ACTIONS = {
  ...CATEGORY_ACTIONS,
  'export-data': () => downloadBackup(),
  'export-diary-archive': () => {
    const archive = S.diaryArchive();
    if (!archive?.entries?.length) {
      toast('No archived diary entries.', 'error');
      return;
    }
    const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dear-self-diary-archive-${S.todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('Diary archive downloaded');
  },
  'trigger-import': () => document.getElementById('import-file')?.click(),
  'restore-snapshot': async () => {
    let raw = null;
    try {
      raw = localStorage.getItem(S.BACKUP_KEY);
    } catch (e) {}
    if (!raw) {
      toast('No snapshot saved on this device yet.', 'error');
      return;
    }
    openImportPreviewModal(raw);
  },
  'restore-backup': async (el) => {
    const id = el?.dataset?.id;
    if (!id) return;
    if (!confirm('Restore this local backup snapshot? Current data since that snapshot will be replaced.')) return;
    const result = await S.restoreBackupById(id);
    if (!result.ok) {
      toast(result.error, 'error');
      return;
    }
    toast(result.message || 'Backup restored');
    rerender();
  },
  'reset-demo': () => {
    if (!confirm('Replace all current data with one fresh sample entry per module?')) return;
    S.resetAll(true);
    toast('Sample data loaded');
  },
  'clear-sample': () => {
    const total = S.sampleCount();
    if (!total) {
      toast('No sample data left.');
      return;
    }
    if (!confirm(`Remove the ${total} remaining sample ${total === 1 ? 'entry' : 'entries'}? Your own records stay untouched.`)) return;
    const removed = S.clearSampleData();
    const count = Object.values(removed).reduce((a, n) => a + n, 0);
    toast(`${count} sample ${count === 1 ? 'entry' : 'entries'} removed`);
    rerender();
  },
  'clear-data': () => {
    if (!confirm('Delete every task, habit, course, event, goal and transaction from this browser?')) return;
    if (!confirm('This cannot be undone. Download a backup first — continue?')) return;
    S.resetAll(false);
    toast('All data cleared');
  },
  'settings-tab': (el) => {
    tab = el.dataset.tab;
    rerender();
    window.scrollTo({ top: 0, behavior: 'instant' });
  },
};

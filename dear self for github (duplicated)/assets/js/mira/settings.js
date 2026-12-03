/* Mira tab inside Settings. Static GitHub Pages edition. */
import { icon, toast } from '../ui.js';
import { getSettings, saveSettings, clearHistory, updateMemory, removeMemory, clearMemories, MIRA_DEFAULTS } from './config.js';
import { recognitionSupported, synthesisSupported, listVoices, embeddedRuntime, speakNow, PREVIEW_TEXT } from './speech.js';
import { LANGS } from './parser.js';
import { OFFLINE_BACKEND_MSG } from './ai.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function section() {
  const m = getSettings();
  const voices = listVoices()
    .filter((v) => /^(en|ta|hi)/i.test(v.lang || ''))
    .sort((a, b) => Number(b.female) - Number(a.female) || String(a.lang).localeCompare(String(b.lang)));
  const voiceOptions = [`<option value="">Soft female (auto)</option>`]
    .concat(voices.map((v) => `<option value="${esc(v.name)}"${m.voice === v.name ? ' selected' : ''}>${v.female ? '♀ ' : ''}${esc(v.name)} · ${esc(v.lang)}</option>`))
    .join('');

  const toggle = (key, label, hint, value = m[key]) => `
    <div class="form-row form-row-toggle">
      <div class="fr-label"><b>${label}</b><small>${hint}</small></div>
      <div class="fr-body fr-body-toggle">
        <button class="switch ${value ? 'on' : ''}" type="button" role="switch" aria-checked="${!!value}" data-mira-toggle="${key}">
          <span class="track"></span><em>${value ? 'On' : 'Off'}</em>
        </button>
      </div>
    </div>`;

  return `
    <section class="panel settings-section" id="set-mira">
      <div class="panel-head">
        <div class="panel-head-text">
          <h2>Mira</h2>
          <span class="sub">Your local assistant</span>
        </div>
      </div>

      <div class="mira-about">
        <span class="mira-about-mark">✦</span>
        <div>
          <b>Mira listens, then acts inside Dear Self.</b>
          <p>Understands local rule-based commands and bulk curriculum imports on this device without a server. ${esc(OFFLINE_BACKEND_MSG)}</p>
          ${embeddedRuntime ? `<p class="mira-badge warn" style="display:block;margin-top:6px">This preview is an Electron window: it denies microphone access and has no speech service. Voice input works when you open <b>${esc(location.origin)}</b> in Chrome or Edge. Typing works here.</p>` : ''}
          <div class="mira-badges">
            <span class="mira-badge ${recognitionSupported ? 'ok' : 'warn'}">${recognitionSupported ? 'Speech input supported' : 'Speech input unavailable'}</span>
            <span class="mira-badge ${synthesisSupported ? 'ok' : 'warn'}">${synthesisSupported ? 'Browser voice supported' : 'Voice replies unavailable'}</span>
            <span class="mira-badge warn" id="mira-ai-status">Online AI & ElevenLabs · Offline (static hosting)</span>
          </div>
        </div>
      </div>

      ${toggle('enabled', 'Enable Mira', 'Shows the floating assistant on every page.')}
      ${toggle('wake', '“Hey Mira” wake word', 'Browser tabs only. Chrome/Edge listen in this tab; it stops when the tab is closed.')}
      ${toggle('background', 'Background listening', 'Keeps wake-word detection running while this tab is open in the background. Browsers may pause it; it is not system-wide.')}
      ${toggle('speak', 'Voice responses', 'Mira speaks short confirmations through your browser’s speech synthesis.')}
      ${toggle('confirmSensitive', 'Confirm money & period records', 'Shows a compact preview before saving financial or private entries.')}
      ${toggle('muted', 'Mute microphone and voice', 'Stops listening immediately. The floating button stays available for typing.')}

      <div class="form-row">
        <div class="fr-label"><b>Preferred language</b><small>Tanglish uses Indian English recognition, which handles mixed Tamil best.</small></div>
        <div class="fr-body">
          <select class="select" data-mira="lang" style="max-width:240px">
            ${LANGS.map((l) => `<option value="${l.id}"${m.lang === l.id ? ' selected' : ''}>${l.label}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="form-row">
        <div class="fr-label"><b>Voice output</b><small>${esc(OFFLINE_BACKEND_MSG)} Using browser SpeechSynthesis.</small></div>
        <div class="fr-body">
          <select class="select" data-mira="voice" style="max-width:280px">${voiceOptions}</select>
          <button class="btn btn-sm" type="button" data-mira-act="preview-voice">${icon('play')} Preview voice</button>
        </div>
      </div>

      <div class="form-row">
        <div class="fr-label"><b>Speaking speed</b><small>${Number(m.rate || 0.95).toFixed(2)}×</small></div>
        <div class="fr-body">
          <input type="range" min="0.75" max="1.20" step="0.05" value="${Number(m.rate) || 0.95}" data-mira="rate" class="mira-range">
        </div>
      </div>

      <div class="form-row">
        <div class="fr-label"><b>Microphone access</b><small>Checked by the browser each time. Mira never records or uploads raw audio.</small></div>
        <div class="fr-body">
          <div class="mira-row">
            <button class="btn btn-sm" type="button" data-mira-act="test-mic">${icon('droplet')} Test microphone</button>
            <span class="small faint" id="mira-mic-state">Not tested in this session</span>
          </div>
        </div>
      </div>

      <div class="form-row">
        <div class="fr-label"><b>Personal memories</b><small>${(m.memories || []).length} saved preference${(m.memories || []).length === 1 ? '' : 's'} (separate from chat history).</small></div>
        <div class="fr-body">
          ${(m.memories || []).length ? `<div class="mira-mem-list" style="display:grid;gap:6px;margin-bottom:8px;">
            ${(m.memories || []).map((mem) => `
              <div class="mira-mem-item" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:10px;border:1px solid var(--line);background:var(--surface-2);font-size:12px;">
                <span>${esc(mem.fact)}</span>
                <span style="display:inline-flex;gap:4px;flex:none;">
                  <button class="btn btn-sm" type="button" data-mira-mem-edit="${esc(mem.id)}" title="Edit memory">Edit</button>
                  <button class="btn btn-sm" type="button" data-mira-mem-del="${esc(mem.id)}" title="Delete memory">${icon('trash')}</button>
                </span>
              </div>`).join('')}
          </div>` : '<div class="small faint" style="margin-bottom:8px;">No personal memories saved yet.</div>'}
          <div class="mira-row">
            <button class="btn btn-sm" type="button" data-mira-act="clear-memories" ${(m.memories || []).length ? '' : 'disabled'}>${icon('trash')} Clear memories</button>
          </div>
        </div>
      </div>

      <div class="form-row">
        <div class="fr-label"><b>Conversation history</b><small>${m.history.length} active message${m.history.length === 1 ? '' : 's'} · ${(m.sessions || []).length} archived session${(m.sessions || []).length === 1 ? '' : 's'} stored locally.</small></div>
        <div class="fr-body">
          <div class="mira-row">
            <button class="btn btn-sm" type="button" data-mira-act="clear-history">${icon('trash')} Clear history</button>
            <button class="btn btn-sm" type="button" data-mira-act="reset-defaults">${icon('refresh')} Reset Mira settings</button>
          </div>
        </div>
      </div>

      <div class="mira-privacy">
        <b>${icon('lock')} Privacy & limitations</b>
        <ul>
          <li>${esc(OFFLINE_BACKEND_MSG)}</li>
          <li>Local deterministic commands, conversation history, and bulk syllabus parsing work completely offline in your browser.</li>
          <li>Audio is processed by your browser’s speech service while the microphone is on. Dear Self stores all records locally in your browser.</li>
        </ul>
      </div>
    </section>`;
}

document.addEventListener('click', async (e) => {
  const toggleEl = e.target.closest('[data-mira-toggle]');
  if (toggleEl) {
    const key = toggleEl.dataset.miraToggle;
    const current = getSettings()[key];
    const next = !current;
    if (key === 'background' && next && !getSettings().wake) saveSettings({ background: true, wake: true });
    else saveSettings({ [key]: next });
    toast(`Mira ${key} ${next ? 'on' : 'off'}`);
    return;
  }
  const editMem = e.target.closest('[data-mira-mem-edit]');
  if (editMem) {
    const id = editMem.dataset.miraMemEdit;
    const cur = (getSettings().memories || []).find((m) => m.id === id);
    if (cur) {
      const next = window.prompt('Edit personal memory:', cur.fact);
      if (next !== null && next.trim()) {
        updateMemory(id, next.trim());
        toast('Memory updated');
        document.dispatchEvent(new CustomEvent('lt:rerender'));
      }
    }
    return;
  }
  const delMem = e.target.closest('[data-mira-mem-del]');
  if (delMem) {
    removeMemory(delMem.dataset.miraMemDel);
    toast('Memory removed');
    document.dispatchEvent(new CustomEvent('lt:rerender'));
    return;
  }
  const act = e.target.closest('[data-mira-act]');
  if (!act) return;
  const kind = act.dataset.miraAct;
  if (kind === 'clear-history') {
    if (!window.confirm('Clear the active Mira conversation? Your personal memories will not be deleted.')) return;
    clearHistory();
    toast('Mira history cleared');
  } else if (kind === 'clear-memories') {
    if (!window.confirm('Clear all saved personal memories? Your conversation history will not be deleted.')) return;
    clearMemories();
    toast('Mira personal memories cleared');
    document.dispatchEvent(new CustomEvent('lt:rerender'));
  } else if (kind === 'reset-defaults') {
    saveSettings({ ...MIRA_DEFAULTS, history: [] });
    toast('Mira settings reset');
  } else if (kind === 'preview-voice') {
    const m = getSettings();
    const ta = m.lang === 'ta-IN' ? 'வணக்கம்! நான் மீரா. எப்படி உதவலாம்?' : null;
    const u = speakNow(ta || PREVIEW_TEXT, {
      lang: m.lang === 'tanglish' ? 'en-IN' : m.lang,
      ttsProvider: 'browser',
      voice: m.voice, rate: m.rate, pitch: m.pitch, volume: m.volume,
    });
    if (!u) toast('Voice playback is unavailable in this browser.', 'error');
  } else if (kind === 'test-mic') {
    const stateEl = document.getElementById('mira-mic-state');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      if (stateEl) stateEl.textContent = 'Microphone allowed';
      toast('Microphone works');
    } catch (err) {
      if (stateEl) stateEl.textContent = 'Microphone blocked';
      toast('Microphone permission was denied.', 'error');
    }
  }
});

document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-mira]');
  if (!el) return;
  const key = el.dataset.mira;
  if (key === 'rate') {
    const val = Number(el.value);
    saveSettings({ [key]: Number.isFinite(val) ? val : 0.95 });
    const hint = el.closest('.form-row')?.querySelector('.fr-label small');
    if (hint) hint.textContent = `${(val || 0.95).toFixed(2)}×`;
    return;
  }
  saveSettings({ [key]: el.value });
});

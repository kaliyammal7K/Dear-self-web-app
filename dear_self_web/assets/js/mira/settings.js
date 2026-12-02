/* Mira tab inside Settings. Renders only its own panel when selected. */
import * as S from '../store.js';
import { icon, toast } from '../ui.js';
import { getSettings, saveSettings, clearHistory, updateMemory, removeMemory, clearMemories, MIRA_DEFAULTS } from './config.js';
import { recognitionSupported, synthesisSupported, listVoices, embeddedRuntime, speakNow, PREVIEW_TEXT, voiceRuntimeStatus } from './speech.js';
import { LANGS } from './parser.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const DEFAULT_ELEVEN_VOICES = [
  { id: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica (Young, Warm, Playful)' },
  { id: 'hpp4J3VqNfWAUOO0d1Us', name: 'Bella (Warm, Bright)' },
  { id: 'pFZP5JQG7iQjIQuC4Bku', name: 'Lily (Soft, Velvety)' },
  { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah (Reassuring, Clear)' },
  { id: 'Xb7hH8MSUJpSbSDYk0k2', name: 'Alice (Clear, Gentle)' },
  { id: 'FGY2WhTYpPnrIDTdsKH5', name: 'Laura (Warm, Expressive)' },
  { id: 'XrExE9yKIg1WjnnlVkGX', name: 'Matilda (Calm, Friendly)' },
];
const ELEVEN_MODELS = [
  { id: 'eleven_v3_conversational', label: 'Eleven v3 Conversational (Recommended · Tamil + English)' },
  { id: 'eleven_v4_turbo', label: 'Eleven v4 Turbo (Fast · Tamil + English)' },
  { id: 'eleven_v3', label: 'Eleven v3 (Expressive · Tamil + English)' },
  { id: 'eleven_multilingual_v2', label: 'Eleven Multilingual v2 (English / Hindi)' },
];
let elevenMeta = { loaded: false, configured: true, voices: DEFAULT_ELEVEN_VOICES, quota: null, aiModel: 'minimaxai/minimax-m3.1-flash', aiConfigured: true };

async function loadElevenMeta() {
  if (elevenMeta.loaded) return;
  elevenMeta.loaded = true;
  try {
    const [vRes, stRes] = await Promise.all([
      fetch('/api/mira/voices', { cache: 'no-store' }),
      fetch('/api/mira/status', { cache: 'no-store' }),
    ]);
    const data = vRes.ok ? await vRes.json() : {};
    const stData = stRes.ok ? await stRes.json() : {};
    elevenMeta = {
      loaded: true,
      configured: !!data.configured,
      voices: Array.isArray(data.voices) && data.voices.length ? data.voices : DEFAULT_ELEVEN_VOICES,
      quota: data.quota || null,
      aiModel: stData.model || 'minimaxai/minimax-m3.1-flash',
      aiConfigured: stData.configured !== false,
    };
    const aiBadge = document.getElementById('mira-ai-status');
    if (aiBadge) {
      aiBadge.textContent = elevenMeta.aiConfigured ? `NVIDIA AI · ${elevenMeta.aiModel}` : 'NVIDIA AI · Not configured';
      aiBadge.className = `mira-badge ${elevenMeta.aiConfigured ? 'ok' : 'warn'}`;
    }
    const quotaEl = document.getElementById('mira-eleven-quota');
    if (quotaEl && elevenMeta.quota) {
      quotaEl.textContent = `ElevenLabs: ${elevenMeta.quota.used.toLocaleString()} / ${elevenMeta.quota.limit.toLocaleString()} chars`;
      quotaEl.hidden = false;
    }
    const sel = document.getElementById('mira-eleven-voice');
    if (sel && elevenMeta.voices.length) {
      const cur = getSettings().elevenVoiceId || 'cgSgspJ2msm6clMCkdW9';
      sel.innerHTML = elevenMeta.voices.map((v) => {
        const shortName = String(v.name || '').split(' - ')[0].trim();
        const desc = v.description || (String(v.name || '').split(' - ')[1] || '');
        const label = desc ? `${shortName} (${desc})` : shortName;
        return `<option value="${esc(v.id)}"${cur === v.id ? ' selected' : ''}>${esc(label)}</option>`;
      }).join('');
    }
  } catch {}
}

export function section() {
  const m = getSettings();
  const provider = m.ttsProvider || 'elevenlabs';
  const curModel = m.elevenModel || 'eleven_v3_conversational';
  const voices = listVoices()
    .filter((v) => /^(en|ta|hi)/i.test(v.lang || ''))
    .sort((a, b) => Number(b.female) - Number(a.female) || String(a.lang).localeCompare(String(b.lang)));
  const voiceOptions = [`<option value="">Soft female (auto)</option>`]
    .concat(voices.map((v) => `<option value="${esc(v.name)}"${m.voice === v.name ? ' selected' : ''}>${v.female ? '♀ ' : ''}${esc(v.name)} · ${esc(v.lang)}</option>`))
    .join('');
  const elevenOptions = (elevenMeta.voices || DEFAULT_ELEVEN_VOICES)
    .map((v) => {
      const shortName = String(v.name || '').split(' - ')[0].trim();
      const desc = v.description || (String(v.name || '').split(' - ')[1] || '');
      const label = desc ? `${shortName} (${desc})` : v.name;
      return `<option value="${esc(v.id)}"${(m.elevenVoiceId || 'cgSgspJ2msm6clMCkdW9') === v.id ? ' selected' : ''}>${esc(label)}</option>`;
    })
    .join('');
  const activeStatus = voiceRuntimeStatus.fallbackActive
    ? `Fallback active (${voiceRuntimeStatus.lastError || 'ElevenLabs unavailable'})`
    : provider === 'elevenlabs'
      ? `ElevenLabs (${ELEVEN_MODELS.find((x) => x.id === curModel)?.id || curModel})`
      : 'Browser SpeechSynthesis';
  loadElevenMeta();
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
          <span class="sub">Your local voice assistant</span>
        </div>
      </div>

      <div class="mira-about">
        <span class="mira-about-mark">✦</span>
        <div>
          <b>Mira listens, then acts inside Dear Self.</b>
          <p>Understands English, Tamil and Tanglish with a local, rule-based parser. Commands are matched on this device and saved through the same storage as the rest of the app. A microphone is only used when you start it.</p>
          ${embeddedRuntime ? `<p class="mira-badge warn" style="display:block;margin-top:6px">This preview is an Electron window: it denies microphone access and has no speech service. Voice input works when you open <b>${esc(location.origin)}</b> in Chrome or Edge. Typing works here.</p>` : ''}
          <div class="mira-badges">
            <span class="mira-badge ${recognitionSupported ? 'ok' : 'warn'}">${recognitionSupported ? 'Speech input supported' : 'Speech input unavailable'}</span>
            <span class="mira-badge ${synthesisSupported ? 'ok' : 'warn'}">${synthesisSupported ? 'Voice replies supported' : 'Voice replies unavailable'}</span>
            <span class="mira-badge ${elevenMeta.aiConfigured ? 'ok' : 'warn'}" id="mira-ai-status">${elevenMeta.aiConfigured ? `NVIDIA AI · ${esc(elevenMeta.aiModel)}` : 'NVIDIA AI · Not configured'}</span>
            <span class="mira-badge" id="mira-eleven-quota"${elevenMeta.quota ? '' : ' hidden'}>${elevenMeta.quota ? `ElevenLabs: ${elevenMeta.quota.used.toLocaleString()} / ${elevenMeta.quota.limit.toLocaleString()} chars` : ''}</span>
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
        <div class="fr-label"><b>Voice provider</b><small>Active: <b style="display:inline">${esc(activeStatus)}</b></small></div>
        <div class="fr-body">
          <select class="select" data-mira="ttsProvider" style="max-width:260px">
            <option value="elevenlabs"${provider === 'elevenlabs' ? ' selected' : ''}>ElevenLabs (Natural AI Voice)</option>
            <option value="browser"${provider === 'browser' ? ' selected' : ''}>Browser (Built-in fallback)</option>
          </select>
        </div>
      </div>

      ${provider === 'elevenlabs' ? `
      <div class="form-row">
        <div class="fr-label"><b>Voice model</b><small>Conversational v3 & v4 Turbo support Tamil and English naturally.</small></div>
        <div class="fr-body">
          <select class="select" data-mira="elevenModel" style="max-width:340px">
            ${ELEVEN_MODELS.map((mod) => `<option value="${esc(mod.id)}"${curModel === mod.id ? ' selected' : ''}>${esc(mod.label)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="form-row">
        <div class="fr-label"><b>Female voice</b><small>Jessica is tuned for warm, relaxed conversational replies.</small></div>
        <div class="fr-body">
          <select class="select" id="mira-eleven-voice" data-mira="elevenVoiceId" style="max-width:300px">${elevenOptions}</select>
          <button class="btn btn-sm" type="button" data-mira-act="preview-voice">${icon('play')} Preview voice</button>
        </div>
      </div>
      ` : `
      <div class="form-row">
        <div class="fr-label"><b>Female voice</b><small>Voices come from your operating system and browser.</small></div>
        <div class="fr-body">
          <select class="select" data-mira="voice" style="max-width:280px">${voiceOptions}</select>
          <button class="btn btn-sm" type="button" data-mira-act="preview-voice">${icon('play')} Preview voice</button>
        </div>
      </div>
      `}

      <div class="form-row">
        <div class="fr-label"><b>Speaking speed</b><small>${Number(m.rate || 0.95).toFixed(2)}×</small></div>
        <div class="fr-body">
          <input type="range" min="0.75" max="1.20" step="0.05" value="${Number(m.rate) || 0.95}" data-mira="rate" class="mira-range">
        </div>
      </div>

      ${provider === 'elevenlabs' ? `
      <div class="form-row">
        <div class="fr-label"><b>Voice stability</b><small>${Number(m.stability ?? 0.40).toFixed(2)} · higher is calmer, lower is more expressive</small></div>
        <div class="fr-body">
          <input type="range" min="0.20" max="0.90" step="0.05" value="${Number(m.stability ?? 0.40)}" data-mira="stability" class="mira-range">
        </div>
      </div>

      <div class="form-row">
        <div class="fr-label"><b>Similarity boost</b><small>${Number(m.similarityBoost ?? 0.75).toFixed(2)} · preserves natural voice clarity</small></div>
        <div class="fr-body">
          <input type="range" min="0.00" max="1.00" step="0.05" value="${Number(m.similarityBoost ?? 0.75)}" data-mira="similarityBoost" class="mira-range">
        </div>
      </div>

      <div class="form-row">
        <div class="fr-label"><b>Voice style</b><small>${Number(m.style ?? 0.15).toFixed(2)} · subtle conversational warmth</small></div>
        <div class="fr-body">
          <input type="range" min="0.00" max="0.70" step="0.05" value="${Number(m.style ?? 0.15)}" data-mira="style" class="mira-range">
        </div>
      </div>

      ${toggle('speakerBoost', 'Speaker boost', 'Enhances voice clarity and warmth for ElevenLabs audio.', m.speakerBoost !== false)}
      ` : ''}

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
        <div class="fr-label"><b>Personal memories</b><small>${(m.memories || []).length} saved preference${(m.memories || []).length === 1 ? '' : 's'} (separate from chat history). Mira asks before saving new ones.</small></div>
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
          <li>Audio is processed by your browser’s speech service while the microphone is on. Dear Self has no backend and stores no audio.</li>
          <li>“Hey Mira” works only while this tab is open. System-wide activation (other apps, screen locked) needs a desktop companion and is <b>not included</b>.</li>
          <li>Commands are understood by a local rule set, not a generative AI model. Unclear sentences get a short follow-up question.</li>
        </ul>
      </div>
    </section>`;
}

/* One delegated listener; the section is re-rendered by the app after each change. */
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
      ttsProvider: m.ttsProvider || 'elevenlabs',
      elevenVoiceId: m.elevenVoiceId || 'cgSgspJ2msm6clMCkdW9',
      elevenModel: m.elevenModel || 'eleven_v3_conversational',
      stability: m.stability ?? 0.40,
      style: m.style ?? 0.15,
      voice: m.voice, rate: m.rate, pitch: m.pitch, volume: m.volume,
      onFallback: (msg) => toast(msg, 'error'),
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
  if (key === 'rate' || key === 'stability' || key === 'similarityBoost' || key === 'style') {
    const val = Number(el.value);
    saveSettings({ [key]: Number.isFinite(val) ? val : 0.5 });
    const hint = el.closest('.form-row')?.querySelector('.fr-label small');
    if (hint && key === 'rate') hint.textContent = `${(val || 0.95).toFixed(2)}×`;
    else if (hint && key === 'stability') hint.textContent = `${val.toFixed(2)} · higher is calmer, lower is more expressive`;
    else if (hint && key === 'similarityBoost') hint.textContent = `${val.toFixed(2)} · preserves natural voice clarity`;
    else if (hint && key === 'style') hint.textContent = `${val.toFixed(2)} · subtle conversational warmth`;
    return;
  }
  saveSettings({ [key]: el.value });
  if (key === 'ttsProvider') document.dispatchEvent(new CustomEvent('lt:rerender'));
});

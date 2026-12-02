/* ============================================================
   Mira — compact assistant overlay
   Pastel lavender/pink, one small floating button on every page.
   ============================================================ */

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function formatInline(rawEscaped) {
  const codeTokens = [];
  let s = rawEscaped.replace(/`([^`]+)`/g, (_, c) => {
    codeTokens.push(`<code>${c}</code>`);
    return `\u0000IC${codeTokens.length - 1}\u0000`;
  });
  s = s
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
  return s.replace(/\u0000IC(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');
}

function renderMarkdown(raw) {
  const normalized = String(raw ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';
  const blocks = [];
  const withPlaceholders = normalized.replace(/```(?:[\w-]+)?\n?([\s\S]*?)```/g, (_, code) => {
    blocks.push(`<pre><code>${esc(code.trimEnd())}</code></pre>`);
    return `\n\u0000CB${blocks.length - 1}\u0000\n`;
  });

  const lines = withPlaceholders.split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i += 1; continue; }

    const cb = trimmed.match(/^\u0000CB(\d+)\u0000$/);
    if (cb) { out.push(blocks[Number(cb[1])] || ''); i += 1; continue; }

    // Markdown heading
    const h = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (h) {
      out.push(`<h5>${formatInline(esc(h[1]))}</h5>`);
      i += 1;
      continue;
    }

    // Markdown table
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|?[\s:-]+\|/.test(lines[i + 1].trim())) {
      const parseCells = (row) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => formatInline(esc(c.trim())));
      const headers = parseCells(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseCells(lines[i]));
        i += 1;
      }
      out.push(`<table><thead><tr>${headers.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatInline(esc(lines[i].trim().replace(/^[-*•]\s+/, '')))}</li>`);
        i += 1;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Numbered list (preserve start number if items are separated by paragraphs)
    const numMatch = trimmed.match(/^(\d+)[.)]\s+/);
    if (numMatch) {
      const startNum = Number(numMatch[1]);
      const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatInline(esc(lines[i].trim().replace(/^\d+[.)]\s+/, '')))}</li>`);
        i += 1;
      }
      out.push(`<ol${startNum > 1 ? ` start="${startNum}"` : ''}>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const para = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (!cur || /^#{1,4}\s+/.test(cur) || /^[-*•]\s+/.test(cur) || /^\d+[.)]\s+/.test(cur) || /^\u0000CB\d+\u0000$/.test(cur)) break;
      para.push(formatInline(esc(cur)));
      i += 1;
    }
    if (para.length) out.push(`<p>${para.join('<br>')}</p>`);
  }
  return out.join('');
}

const ORB = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <rect x="9" y="2.6" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/>
  </svg>`;

/**
 * mountMira({ onMic, onSend, onConfirm, onCancel, onUndo, onMute, onFixMic, onClose, onMinimize })
 * Returns a small controller used by index.js.
 */
export function mountMira(handlers = {}) {
  const existing = document.getElementById('mira');
  if (existing) existing.remove();

  const root = document.createElement('div');
  root.id = 'mira';
  root.className = 'mira';
  root.dataset.state = 'idle';
  root.dataset.open = 'false';
  root.innerHTML = `
    <button class="mira-fab" id="mira-fab" type="button" aria-label="Open Mira, your voice assistant">
      <span class="mira-fab-orb">${ORB}</span>
      <span class="mira-fab-ring"></span>
      <span class="mira-fab-badge" aria-hidden="true"></span>
    </button>

    <section class="mira-panel" role="dialog" aria-label="Mira voice assistant">
      <div class="mira-resize-handle is-left" data-resize="left" aria-hidden="true"></div>
      <div class="mira-resize-handle is-top" data-resize="top" aria-hidden="true"></div>
      <div class="mira-resize-handle is-tl" data-resize="tl" aria-hidden="true"></div>
      <header class="mira-head">
        <div class="mira-brand">
          <span class="mira-mark" aria-hidden="true">✦</span>
          <span><b>Mira</b><small id="mira-status">Ready when you are</small></span>
        </div>
        <div class="mira-head-actions">
          <button class="mira-icon" id="mira-history-toggle" type="button" aria-label="Conversation history" title="History">◫</button>
          <button class="mira-mini" id="mira-chat-toggle" type="button" title="Show conversation">Chat</button>
          <button class="mira-mini" id="mira-mute" type="button" aria-pressed="false" title="Mute microphone and voice">${'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3z"/><path d="M5.5 11a6.5 6.5 0 0 0 10 5.6M18.5 11A6.5 6.5 0 0 1 17 15.6M4 4l16 16"/></svg>'}</button>
          <button class="mira-icon" id="mira-expand" type="button" aria-label="Expand Mira" title="Expand">⤢</button>
          <button class="mira-icon" id="mira-min" type="button" aria-label="Minimize Mira" title="Minimize">–</button>
          <button class="mira-icon" id="mira-close" type="button" aria-label="Close Mira" title="Close">✕</button>
        </div>
      </header>

      <div class="mira-workspace">
        <aside class="mira-sidebar" id="mira-sidebar" hidden>
          <button class="mira-sb-new" id="mira-sb-new" type="button">+ New chat</button>
          <input class="mira-sb-search" id="mira-sb-search" type="search" placeholder="Search chats" aria-label="Search chats">
          <div class="mira-sb-list" id="mira-sb-list"></div>
        </aside>

        <div class="mira-main">
          <div class="mira-body">
            <div class="mira-stage">
              <div class="mira-orb-wrap">
                <span class="mira-ring r1"></span>
                <span class="mira-ring r2"></span>
                <button class="mira-orb" id="mira-orb" type="button" aria-label="Start listening">${ORB}</button>
              </div>
              <canvas class="mira-wave" id="mira-wave" width="520" height="56" aria-hidden="true"></canvas>
              <p class="mira-transcript" id="mira-transcript" hidden></p>
              <p class="mira-hint" id="mira-hint">Tap the orb and speak</p>
            </div>

            <div class="mira-perm" id="mira-perm" hidden>
              <b>Microphone unavailable</b>
              <p id="mira-perm-text">Allow microphone access, or type your command below.</p>
              <div class="mira-row">
                <button class="mira-btn primary" id="mira-allow" type="button">Allow microphone</button>
                <button class="mira-btn" id="mira-type" type="button">Type instead</button>
              </div>
            </div>

            <div class="mira-reply" id="mira-reply" hidden></div>

            <div class="mira-preview" id="mira-preview" hidden>
              <div class="mira-preview-head"><b id="mira-preview-title">Confirm</b><span>Nothing is saved until you confirm</span></div>
              <dl id="mira-preview-lines"></dl>
              <div id="mira-preview-extra"></div>
              <div class="mira-row" style="flex-wrap:wrap;">
                <button class="mira-btn primary" id="mira-confirm" type="button">Confirm</button>
                <button class="mira-btn" id="mira-create-sep" type="button" hidden>Create separate</button>
                <button class="mira-btn" id="mira-view-existing" type="button" hidden>View existing</button>
                <button class="mira-btn" id="mira-cancel" type="button">Cancel</button>
              </div>
            </div>

            <div class="mira-chat-wrap" id="mira-chat-wrap" hidden>
              <div class="mira-chat-bar">
                <span id="mira-active-title">New conversation</span>
                <div class="mira-chat-bar-btns">
                  <button class="mira-mini" id="mira-new-chat" type="button" title="Start new conversation">+ New chat</button>
                  <button class="mira-mini" id="mira-clear-chat" type="button" title="Clear conversation history">Clear</button>
                </div>
              </div>
              <div class="mira-welcome" id="mira-welcome" hidden>
                <button class="mira-welcome-orb" id="mira-welcome-orb" type="button" aria-label="Start listening">${ORB}</button>
                <h3>How can I help you today?</h3>
                <p>Talk to me or type a message.</p>
                <div class="mira-welcome-chips">
                  <button type="button" class="mira-chip" data-mira-prompt="Help me plan my day">Help me plan my day</button>
                  <button type="button" class="mira-chip" data-mira-prompt="Show my learning progress">Show my learning progress</button>
                </div>
              </div>
              <div class="mira-chat" id="mira-chat" aria-live="polite"></div>
              <div class="mira-typing" id="mira-typing" hidden>Mira is thinking…</div>
            </div>
          </div>

          <form class="mira-input" id="mira-form">
            <textarea id="mira-text" rows="1" placeholder="Message Mira..." autocomplete="off" aria-label="Message Mira"></textarea>
            <button class="mira-stop" id="mira-stop" type="button" hidden>Stop</button>
            <button class="mira-send" id="mira-send-btn" type="submit" aria-label="Send message">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>
            </button>
          </form>
          <div class="mira-foot" id="mira-foot">
            <span class="mira-live" id="mira-live"><i></i><span>Mic idle</span></span>
            <span class="mira-foot-text" id="mira-foot-text">Hey Mira is off</span>
          </div>
        </div>
      </div>
    </section>`;

  document.body.appendChild(root);

  const $ = (id) => root.querySelector(`#${id}`);
  const fab = $('mira-fab');
  const panel = root.querySelector('.mira-panel');
  const orb = $('mira-orb');
  const statusEl = $('mira-status');
  const hintEl = $('mira-hint');
  const transcriptEl = $('mira-transcript');
  const liveEl = $('mira-live');
  const footText = $('mira-foot-text');
  const replyEl = $('mira-reply');
  const previewEl = $('mira-preview');
  const previewTitle = $('mira-preview-title');
  const previewLines = $('mira-preview-lines');
  const previewExtra = $('mira-preview-extra');
  const permEl = $('mira-perm');
  const permText = $('mira-perm-text');
  const chatWrap = $('mira-chat-wrap');
  const chatEl = $('mira-chat');
  const welcomeEl = $('mira-welcome');
  const activeTitleEl = $('mira-active-title');
  const sidebarEl = $('mira-sidebar');
  const sbSearchEl = $('mira-sb-search');
  const sbListEl = $('mira-sb-list');
  const typingEl = $('mira-typing');
  const stopBtn = $('mira-stop');
  const form = $('mira-form');
  const input = $('mira-text');
  const muteBtn = $('mira-mute');

  let state = 'idle';
  let lastReply = '';
  let confirmHandler = null;
  let createSepHandler = null;
  let viewExistingHandler = null;
  let muted = false;
  let chatOpen = false;
  let sidebarOpen = false;
  let expanded = false;
  let lastSessionsData = { sessions: [], activeSessionId: null };
  let openMenuId = null;
  const SIZE_KEY = 'mira_panel_size';

  function clampPanelSize(w, h) {
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const minW = Math.min(320, Math.max(260, vw - 24));
    const maxW = Math.max(minW, vw - 24);
    const maxH = Math.max(380, window.innerHeight - 96);
    return {
      width: Math.min(maxW, Math.max(minW, Math.round(w))),
      height: Math.min(maxH, Math.max(380, Math.round(h))),
    };
  }

  function applyPanelSize(w, h, persist = false) {
    const next = clampPanelSize(w, h);
    panel.style.width = `${next.width}px`;
    panel.style.height = `${next.height}px`;
    if (persist) {
      try { localStorage.setItem(SIZE_KEY, JSON.stringify(next)); } catch {}
    }
  }

  function restoreSavedSize() {
    try {
      const saved = JSON.parse(localStorage.getItem(SIZE_KEY) || 'null');
      if (saved && saved.width && saved.height) applyPanelSize(saved.width, saved.height, false);
    } catch {}
  }
  restoreSavedSize();

  window.addEventListener('resize', () => {
    if (expanded) {
      applyPanelSize(Math.min(560, window.innerWidth - 28), Math.min(720, window.innerHeight - 96), false);
    } else if (panel.style.width && panel.style.height) {
      applyPanelSize(parseFloat(panel.style.width), parseFloat(panel.style.height), false);
    }
  });

  /* ---------------- open / close ---------------- */
  function open({ focus = false } = {}) {
    handlers.onOpen && handlers.onOpen();
    root.dataset.open = 'true';
    root.classList.remove('is-min');
    if (focus) setTimeout(() => input.focus(), 60);
  }
  function close() {
    openMenuId = null;
    root.dataset.open = 'false';
    root.classList.remove('is-min');
    handlers.onClose && handlers.onClose();
  }
  function minimize() {
    root.classList.toggle('is-min');
  }
  function setSidebar(on) {
    sidebarOpen = !!on;
    sidebarEl.hidden = !sidebarOpen;
    $('mira-history-toggle').classList.toggle('on', sidebarOpen);
  }
  function toggleExpand() {
    expanded = !expanded;
    const btn = $('mira-expand');
    if (expanded) {
      panel.classList.add('is-expanded');
      if (btn) { btn.textContent = '⤡'; btn.title = 'Restore size'; btn.setAttribute('aria-label', 'Restore Mira size'); }
      applyPanelSize(Math.min(760, window.innerWidth - 28), Math.min(720, window.innerHeight - 96), false);
      if (window.innerWidth >= 680) setSidebar(true);
    } else {
      panel.classList.remove('is-expanded');
      if (btn) { btn.textContent = '⤢'; btn.title = 'Expand'; btn.setAttribute('aria-label', 'Expand Mira'); }
      panel.style.width = '';
      panel.style.height = '';
      restoreSavedSize();
      if (window.innerWidth < 680) setSidebar(false);
    }
    if (chatOpen) requestAnimationFrame(() => { chatEl.scrollTop = chatEl.scrollHeight; });
  }

  panel.querySelectorAll('.mira-resize-handle').forEach((handle) => {
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const mode = handle.dataset.resize;
      const rect = panel.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const startW = rect.width;
      const startH = rect.height;
      expanded = false;
      panel.classList.remove('is-expanded');
      const expBtn = $('mira-expand');
      if (expBtn) { expBtn.textContent = '⤢'; expBtn.title = 'Expand'; }
      handle.setPointerCapture && handle.setPointerCapture(e.pointerId);

      const onMove = (ev) => {
        const dx = startX - ev.clientX;
        const dy = startY - ev.clientY;
        const nextW = mode === 'top' ? startW : startW + dx;
        const nextH = mode === 'left' ? startH : startH + dy;
        applyPanelSize(nextW, nextH, false);
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        const finalRect = panel.getBoundingClientRect();
        applyPanelSize(finalRect.width, finalRect.height, true);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  });

  fab.addEventListener('click', () => {
    const isOpen = root.dataset.open === 'true';
    if (isOpen) { close(); return; }
    open();
    handlers.onMic && handlers.onMic();
  });
  $('mira-close').addEventListener('click', () => close());
  $('mira-min').addEventListener('click', () => minimize());
  $('mira-expand').addEventListener('click', () => toggleExpand());
  orb.addEventListener('click', () => handlers.onMic && handlers.onMic());

  $('mira-history-toggle').addEventListener('click', () => setSidebar(!sidebarOpen));
  $('mira-chat-toggle').addEventListener('click', () => {
    chatOpen = !chatOpen;
    chatWrap.hidden = !chatOpen;
    if (chatOpen) replyEl.hidden = true;
    $('mira-chat-toggle').classList.toggle('on', chatOpen);
    if (chatOpen) chatEl.scrollTop = chatEl.scrollHeight;
  });
  $('mira-new-chat').addEventListener('click', () => { openMenuId = null; handlers.onNewChat && handlers.onNewChat(); });
  $('mira-sb-new').addEventListener('click', () => {
    openMenuId = null;
    if (!expanded && window.innerWidth < 680) setSidebar(false);
    handlers.onNewChat && handlers.onNewChat();
  });
  $('mira-clear-chat').addEventListener('click', () => handlers.onClearChat && handlers.onClearChat());
  $('mira-welcome-orb').addEventListener('click', () => handlers.onMic && handlers.onMic());
  welcomeEl.querySelectorAll('[data-mira-prompt]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onSend && handlers.onSend(btn.dataset.miraPrompt));
  });
  sbSearchEl.addEventListener('input', () => renderSessions(lastSessionsData));
  stopBtn.addEventListener('click', () => handlers.onStop && handlers.onStop());

  muteBtn.addEventListener('click', () => handlers.onMute && handlers.onMute());

  $('mira-allow').addEventListener('click', () => handlers.onFixMic && handlers.onFixMic());
  $('mira-type').addEventListener('click', () => { permEl.hidden = true; open({ focus: true }); });

  const confirmBtn = $('mira-confirm');
  const createSepBtn = $('mira-create-sep');
  const viewExistingBtn = $('mira-view-existing');

  confirmBtn.addEventListener('click', () => {
    const fn = confirmHandler;
    if (!fn) return;
    confirmHandler = null;
    createSepHandler = null;
    confirmBtn.disabled = true;
    createSepBtn.disabled = true;
    fn();
  });
  createSepBtn.addEventListener('click', () => {
    const fn = createSepHandler;
    if (!fn) return;
    confirmHandler = null;
    createSepHandler = null;
    confirmBtn.disabled = true;
    createSepBtn.disabled = true;
    fn();
  });
  viewExistingBtn.addEventListener('click', () => {
    if (viewExistingHandler) viewExistingHandler();
  });
  $('mira-cancel').addEventListener('click', () => {
    confirmHandler = null;
    createSepHandler = null;
    viewExistingHandler = null;
    previewEl.hidden = true;
    setState('idle', 'Cancelled — nothing was saved');
    handlers.onCancel && handlers.onCancel();
  });

  function autoResizeInput() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 126)}px`;
  }
  let suppressNextNewline = false;
  input.addEventListener('input', () => {
    if (suppressNextNewline && input.value === '\n') {
      input.value = '';
      suppressNextNewline = false;
    }
    autoResizeInput();
  });
  input.addEventListener('beforeinput', (e) => {
    if (suppressNextNewline && (e.inputType === 'insertLineBreak' || e.data === '\n')) {
      e.preventDefault();
      suppressNextNewline = false;
    }
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextNewline = true;
      form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    }
  });
  input.addEventListener('keyup', (e) => {
    if (e.key === 'Enter') suppressNextNewline = false;
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) {
      input.value = '';
      input.style.height = '';
      return;
    }
    input.value = '';
    input.style.height = '';
    handlers.onSend && handlers.onSend(text);
  });

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
  });

  /* ---------------- state ---------------- */
  const LABELS = {
    idle: 'Ready when you are',
    listening: 'Listening…',
    processing: 'Thinking…',
    speaking: 'Speaking…',
    confirm: 'Waiting for your confirmation',
    error: 'Something needs attention',
  };

  function setState(next, message) {
    state = next;
    root.dataset.state = next;
    statusEl.textContent = message || LABELS[next] || LABELS.idle;
    hintEl.textContent =
      next === 'listening' ? 'Speak now — I stop when you pause'
        : next === 'processing' ? 'Working on it…'
          : next === 'speaking' ? 'Tap the orb to interrupt'
            : next === 'error' ? 'Try again, or type below'
              : next === 'confirm' ? 'Confirm below to save'
                : 'Tap the orb and speak';
    if (next !== 'listening') stopWave();
    stopBtn.hidden = next !== 'processing';
    typingEl.hidden = next !== 'processing';
    if (next === 'processing' && chatOpen) chatEl.scrollTop = chatEl.scrollHeight;
  }

  function setTranscript(text, isFinal = false) {
    const clean = String(text || '').trim();
    transcriptEl.hidden = !clean;
    transcriptEl.textContent = clean;
    transcriptEl.classList.toggle('is-interim', !!clean && !isFinal);
  }

  function setReply(text, { error = false, undoable = false } = {}) {
    lastReply = text || '';
    // Never show floating reply box outside the chat container when chat is open
    if (chatOpen) {
      replyEl.hidden = true;
      return;
    }
    replyEl.hidden = !text;
    replyEl.className = `mira-reply${error ? ' is-error' : ''}`;
    replyEl.innerHTML = `<div class="mira-md">${renderMarkdown(text)}</div>${undoable ? '<button class="mira-undo" id="mira-undo" type="button">Undo</button>' : ''}`;
    const undo = replyEl.querySelector('#mira-undo');
    if (undo) undo.addEventListener('click', () => handlers.onUndo && handlers.onUndo());
  }

  function setPreview(p, onConfirm, extra = {}) {
    if (!p) {
      previewEl.hidden = true;
      if (previewExtra) previewExtra.innerHTML = '';
      confirmHandler = null;
      createSepHandler = null;
      viewExistingHandler = null;
      confirmBtn.disabled = false;
      createSepBtn.disabled = false;
      return;
    }
    previewTitle.textContent = p.title || 'Confirm';
    previewLines.innerHTML = (p.lines || []).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
    if (previewExtra) previewExtra.innerHTML = p.treeHtml || '';
    confirmBtn.disabled = false;
    createSepBtn.disabled = false;
    confirmBtn.textContent = p.actions?.updateLabel || 'Confirm';
    if (p.actions?.createLabel && extra.onCreateSeparate) {
      createSepBtn.textContent = p.actions.createLabel;
      createSepBtn.hidden = false;
      createSepHandler = extra.onCreateSeparate;
    } else {
      createSepBtn.hidden = true;
      createSepHandler = null;
    }
    if (p.actions?.viewLabel && extra.onViewExisting) {
      viewExistingBtn.textContent = p.actions.viewLabel;
      viewExistingBtn.hidden = false;
      viewExistingHandler = extra.onViewExisting;
    } else {
      viewExistingBtn.hidden = true;
      viewExistingHandler = null;
    }
    previewEl.hidden = false;
    confirmHandler = onConfirm;
    setState('confirm');
  }

  function setPermission(message) {
    permText.textContent = message || 'Allow microphone access, or type your command below.';
    permEl.hidden = false;
  }
  function clearPermission() { permEl.hidden = true; }

  function setMuted(on) {
    muted = !!on;
    root.dataset.muted = muted ? 'true' : 'false';
    muteBtn.classList.toggle('off', muted);
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.title = muted ? 'Unmute microphone and voice' : 'Mute microphone and voice';
    setMic(muted ? false : state === 'listening' || state === 'speaking', muted ? 'Mic muted' : 'Mic ready');
  }

  function setMic(active, label) {
    liveEl.classList.toggle('on', !!active);
    liveEl.classList.toggle('warn', label === 'Mic muted' || label === 'Mic blocked');
    liveEl.querySelector('span').textContent = label || (active ? 'Mic on' : 'Mic off');
    root.dataset.mic = active ? 'on' : 'off';
  }

  function setFoot(text) { footText.textContent = text; }

  function groupBucket(iso) {
    const d = iso ? new Date(iso) : new Date();
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayMs = 86400000;
    const t = d.getTime();
    if (t >= startToday) return 'Today';
    if (t >= startToday - dayMs) return 'Yesterday';
    if (t >= startToday - 7 * dayMs) return 'Previous 7 days';
    if (t >= startToday - 30 * dayMs) return 'Previous 30 days';
    return 'Older';
  }

  function fmtShortTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch { return ''; }
  }

  function renderSessions(data = lastSessionsData) {
    lastSessionsData = data || { sessions: [], activeSessionId: null };
    const q = (sbSearchEl?.value || '').trim().toLowerCase();
    const list = (lastSessionsData.sessions || []).filter((s) => {
      if (!q) return true;
      if ((s.title || '').toLowerCase().includes(q)) return true;
      return (s.messages || []).some((m) => (m.text || '').toLowerCase().includes(q));
    });

    const groups = { Today: [], Yesterday: [], 'Previous 7 days': [], 'Previous 30 days': [], Older: [] };
    list.forEach((s) => {
      const b = groupBucket(s.updatedAt || s.createdAt);
      groups[b].push(s);
    });

    let html = '';
    if (!lastSessionsData.activeSessionId) {
      html += `<div class="mira-sb-group"><div class="mira-sb-label">Current</div><div class="mira-sb-item is-active"><span class="mira-sb-title">New conversation</span></div></div>`;
    }
    for (const [label, items] of Object.entries(groups)) {
      if (!items.length) continue;
      html += `<div class="mira-sb-group"><div class="mira-sb-label">${label}</div>`;
      html += items.map((s) => {
        const active = s.id === lastSessionsData.activeSessionId;
        const menuOpen = openMenuId === s.id;
        return `
          <div class="mira-sb-item${active ? ' is-active' : ''}" data-sb-id="${esc(s.id)}">
            <button type="button" class="mira-sb-pick" data-sb-pick="${esc(s.id)}" title="${esc(s.title || 'Conversation')}">
              <span class="mira-sb-title">${esc(s.title || 'Conversation')}</span>
              <span class="mira-sb-time">${esc(fmtShortTime(s.updatedAt || s.createdAt))}</span>
            </button>
            <button type="button" class="mira-sb-dots" data-sb-menu="${esc(s.id)}" aria-label="Conversation options" title="Options">⋯</button>
            ${menuOpen ? `
              <div class="mira-sb-pop">
                <button type="button" data-sb-rename="${esc(s.id)}">Rename</button>
                <button type="button" class="is-danger" data-sb-delete="${esc(s.id)}">Delete</button>
              </div>
            ` : ''}
          </div>`;
      }).join('');
      html += `</div>`;
    }
    if (!list.length && lastSessionsData.activeSessionId) {
      html = '<p class="mira-sb-empty">No matching chats.</p>';
    }
    sbListEl.innerHTML = html;

    sbListEl.querySelectorAll('[data-sb-pick]').forEach((el) => {
      el.addEventListener('click', () => {
        openMenuId = null;
        if (!expanded && window.innerWidth < 680) setSidebar(false);
        handlers.onSelectSession && handlers.onSelectSession(el.dataset.sbPick);
      });
    });
    sbListEl.querySelectorAll('[data-sb-menu]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openMenuId = openMenuId === el.dataset.sbMenu ? null : el.dataset.sbMenu;
        renderSessions(lastSessionsData);
      });
    });
    sbListEl.querySelectorAll('[data-sb-rename]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = el.dataset.sbRename;
        const cur = (lastSessionsData.sessions || []).find((x) => x.id === id);
        openMenuId = null;
        const nextTitle = window.prompt('Rename conversation:', cur?.title || '');
        if (nextTitle && nextTitle.trim()) handlers.onRenameSession && handlers.onRenameSession(id, nextTitle.trim());
        else renderSessions(lastSessionsData);
      });
    });
    sbListEl.querySelectorAll('[data-sb-delete]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = el.dataset.sbDelete;
        const cur = (lastSessionsData.sessions || []).find((x) => x.id === id);
        openMenuId = null;
        if (window.confirm(`Delete conversation “${cur?.title || 'this chat'}”? Your tasks, courses, and notes will not be deleted.`)) {
          handlers.onDeleteSession && handlers.onDeleteSession(id);
        } else {
          renderSessions(lastSessionsData);
        }
      });
    });
  }

  function appendChat(role, text, { error = false, undoable = false, retryPrompt = '', scroll = true } = {}) {
    if (!String(text || '').trim()) return;
    welcomeEl.hidden = true;
    chatEl.hidden = false;
    const empty = chatEl.querySelector('.mira-chat-empty');
    if (empty) empty.remove();
    const roleClass = role === 'user' ? 'user' : 'is-mira';
    const row = document.createElement('div');
    row.className = `mira-msg ${roleClass}${error ? ' is-error' : ''}`;
    const bodyHtml = role === 'user' ? `<p>${esc(text)}</p>` : `<div class="mira-md">${renderMarkdown(text)}</div>`;
    const actionBtn = undoable
      ? '<button class="mira-undo" type="button">Undo</button>'
      : (retryPrompt ? '<button class="mira-undo mira-retry" type="button">Retry</button>' : '');
    row.innerHTML = `<span>${role === 'user' ? 'You' : 'Mira'}</span>${bodyHtml}${actionBtn}`;
    const undo = row.querySelector('.mira-undo:not(.mira-retry)');
    if (undo) undo.addEventListener('click', () => handlers.onUndo && handlers.onUndo());
    const retry = row.querySelector('.mira-retry');
    if (retry) retry.addEventListener('click', () => {
      retry.disabled = true;
      handlers.onRetry && handlers.onRetry(retryPrompt);
    });
    chatEl.appendChild(row);
    if (scroll) requestAnimationFrame(() => { chatEl.scrollTop = chatEl.scrollHeight; });
  }

  function renderHistory(list = [], { title = 'New conversation' } = {}) {
    if (activeTitleEl) activeTitleEl.textContent = title || 'New conversation';
    chatEl.innerHTML = '';
    if (!list.length) {
      chatEl.hidden = true;
      welcomeEl.hidden = false;
      return;
    }
    welcomeEl.hidden = true;
    chatEl.hidden = false;
    list.forEach((m) => appendChat(m.role === 'user' ? 'user' : 'mira', m.text, { scroll: false }));
    chatEl.scrollTop = chatEl.scrollHeight;
  }

  /* ---------------- waveform ---------------- */
  const canvas = $('mira-wave');
  const ctx2d = canvas.getContext('2d');
  let analyser = null;
  let audioCtx = null;
  let stream = null;
  let raf = 0;

  async function startWave(existingStream = null) {
    if (analyser && raf) return true;
    try {
      if (!existingStream && !navigator.mediaDevices?.getUserMedia) throw new Error('no media devices');
      stream = existingStream || await navigator.mediaDevices.getUserMedia({ audio: true });
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const src = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      src.connect(analyser);
      draw();
      return true;
    } catch (e) {
      stopWave();
      return false;
    }
  }

  function stopWave() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
    analyser = null;
    drawIdle();
  }

  function drawIdle() {
    const w = canvas.width;
    const h = canvas.height;
    ctx2d.clearRect(0, 0, w, h);
    const bars = 36;
    const gap = w / bars;
    ctx2d.fillStyle = 'rgba(120,100,176,.22)';
    for (let i = 0; i < bars; i += 1) {
      const bh = 3;
      ctx2d.beginPath();
      ctx2d.roundRect ? ctx2d.roundRect(i * gap + 2, h / 2 - bh / 2, gap - 4, bh, 3) : ctx2d.rect(i * gap + 2, h / 2 - bh / 2, gap - 4, bh);
      ctx2d.fill();
    }
  }

  function draw() {
    if (!canvas.isConnected || !analyser) {
      raf = 0;
      return;
    }
    const w = canvas.width;
    const h = canvas.height;
    ctx2d.clearRect(0, 0, w, h);
    const bars = 36;
    const gap = w / bars;
    const freqData = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(freqData);
    const grad = ctx2d.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#b9a6e6');
    grad.addColorStop(0.55, '#c9a6d8');
    grad.addColorStop(1, '#e6b3c6');
    ctx2d.fillStyle = grad;
    for (let i = 0; i < bars; i += 1) {
      const bin = Math.floor((i / bars) * freqData.length * 0.65);
      const v = freqData[bin] / 255;
      const bh = Math.max(3, Math.min(h - 6, v * (h - 6) * 1.35));
      ctx2d.beginPath();
      const x = i * gap + 2;
      const y = h / 2 - bh / 2;
      if (ctx2d.roundRect) ctx2d.roundRect(x, y, gap - 4, bh, 3);
      else ctx2d.rect(x, y, gap - 4, bh);
      ctx2d.fill();
    }
    raf = requestAnimationFrame(draw);
  }

  drawIdle();

  /* ---------------- public ---------------- */
  return {
    root,
    open,
    close,
    minimize,
    setState,
    setTranscript,
    setReply,
    setPreview,
    setPermission,
    clearPermission,
    setMuted,
    setMic,
    setFoot,
    appendChat,
    renderHistory,
    renderSessions,
    setSidebar,
    startWave,
    stopWave,
    getState: () => state,
    isOpen: () => root.dataset.open === 'true',
    focusInput: () => { open({ focus: true }); },
    clearReply: () => { replyEl.hidden = true; },
    showChat: (on) => {
      chatOpen = on;
      chatWrap.hidden = !on;
      if (on) replyEl.hidden = true;
      $('mira-chat-toggle').classList.toggle('on', on);
      if (on) requestAnimationFrame(() => { chatEl.scrollTop = chatEl.scrollHeight; });
    },
    lastReply: () => lastReply,
  };
}

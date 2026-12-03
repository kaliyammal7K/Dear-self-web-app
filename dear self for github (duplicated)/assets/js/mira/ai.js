/* ============================================================
   Mira — static-host AI companion bridge
   In static GitHub Pages mode there is no /api/mira backend proxy,
   so AI & voice endpoints fail gracefully while local commands and
   deterministic bulk syllabus imports continue working offline.
   ============================================================ */

export const OFFLINE_BACKEND_MSG = 'Mira AI and voice services require an online backend connection.';

export async function checkAIStatus() {
  return { checked: true, configured: false, offline: true, model: '' };
}

export function parseAIResponse(raw) {
  const text = String(raw || '').trim();
  return text ? { reply: text, readAction: null, proposedAction: null } : null;
}

export async function askMiraAI() {
  return {
    ok: false,
    offline: true,
    error: OFFLINE_BACKEND_MSG,
    aiMs: 0,
  };
}

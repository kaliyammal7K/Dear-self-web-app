import http from 'node:http';
import { appendFile, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Always serve the folder that contains this script, so starting the server
// from another directory (or a shortcut) can never serve a different project.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const logFile = path.join(root, '.serve.log');
const requestedPort = Number(process.env.PORT);
const port = Number.isInteger(requestedPort) && requestedPort > 0 ? requestedPort : 5173;
const host = '127.0.0.1';

function logLine(level, msg) {
  const line = `[${new Date().toISOString()}] [${level}] ${msg}\n`;
  appendFile(logFile, line).catch(() => {});
  if (level === 'ERROR') console.error(line.trim());
  else console.log(line.trim());
}

async function loadEnv() {
  const env = { ...process.env };
  try {
    const raw = await readFile(path.join(root, '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in env)) env[key] = val;
    }
  } catch {
    // .env is optional; falls back to process.env
  }
  return env;
}

const env = await loadEnv();
const NVIDIA_API_KEY = env.NVIDIA_API_KEY || '';
const NVIDIA_MODEL = env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-bolt-e4b';
const NVIDIA_FALLBACK_MODEL = 'nvidia/nemotron-3.5-bolt-e4b';
const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const ELEVENLABS_API_KEY = env.ELEVENLABS_API_KEY || '';
const ELEVENLABS_VOICE_ID = env.ELEVENLABS_VOICE_ID || 'cgSgspJ2msm6clMCkdW9';
const ELEVENLABS_MODEL = env.ELEVENLABS_MODEL || 'eleven_v3_conversational';
const ALLOWED_TTS_MODELS = new Set([
  'eleven_v3_conversational',
  'eleven_v4_turbo',
  'eleven_v3',
  'eleven_v4',
  'eleven_multilingual_v2',
]);
let cachedVoices = null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req, limit = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) throw new Error('Payload too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

    // API status check (never exposes keys)
    if (req.method === 'GET' && urlPath === '/api/mira/status') {
      sendJson(res, 200, {
        configured: !!NVIDIA_API_KEY,
        model: NVIDIA_MODEL,
        ttsConfigured: !!ELEVENLABS_API_KEY,
        ttsModel: ELEVENLABS_MODEL,
        ttsVoiceId: ELEVENLABS_VOICE_ID,
      });
      return;
    }

    // ElevenLabs female voices & quota check (never exposes key)
    if (req.method === 'GET' && urlPath === '/api/mira/voices') {
      if (!ELEVENLABS_API_KEY) {
        sendJson(res, 200, { configured: false, voices: [], quota: null });
        return;
      }
      try {
        const headers = { 'xi-api-key': ELEVENLABS_API_KEY };
        const [vRes, sRes] = await Promise.all([
          cachedVoices ? Promise.resolve(null) : fetch('https://api.elevenlabs.io/v1/voices', { headers }),
          fetch('https://api.elevenlabs.io/v1/user/subscription', { headers }),
        ]);
        if (vRes && vRes.ok) {
          const vData = await vRes.json().catch(() => ({}));
          cachedVoices = (vData.voices || [])
            .filter((v) => v?.labels?.gender === 'female')
            .map((v) => ({
              id: v.voice_id,
              name: v.name,
              accent: v.labels?.accent || '',
              description: v.labels?.description || '',
            }));
        }
        let quota = null;
        if (sRes && sRes.ok) {
          const sData = await sRes.json().catch(() => ({}));
          quota = {
            tier: sData.tier || 'free',
            used: Number(sData.character_count) || 0,
            limit: Number(sData.character_limit) || 10000,
          };
        }
        sendJson(res, 200, {
          configured: true,
          defaultVoiceId: ELEVENLABS_VOICE_ID,
          model: ELEVENLABS_MODEL,
          voices: cachedVoices || [],
          quota,
        });
      } catch {
        sendJson(res, 502, { configured: true, voices: cachedVoices || [], quota: null });
      }
      return;
    }

    // Secure ElevenLabs TTS proxy
    if (req.method === 'POST' && urlPath === '/api/mira/tts') {
      if (!ELEVENLABS_API_KEY) {
        sendJson(res, 503, { ok: false, error: 'ElevenLabs API key is not configured.' });
        return;
      }
      let payload;
      try {
        payload = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { ok: false, error: 'Invalid JSON request.' });
        return;
      }
      const text = String(payload.text || '').trim().slice(0, 1200);
      if (!text) {
        sendJson(res, 400, { ok: false, error: 'No text provided for speech.' });
        return;
      }
      const voiceId = /^[a-zA-Z0-9]{10,40}$/.test(String(payload.voiceId || '')) ? payload.voiceId : ELEVENLABS_VOICE_ID;
      const modelId = ALLOWED_TTS_MODELS.has(String(payload.modelId || '')) ? payload.modelId : ELEVENLABS_MODEL;
      const stability = Math.min(1, Math.max(0, Number(payload.stability ?? 0.40)));
      const similarityBoost = Math.min(1, Math.max(0, Number(payload.similarityBoost ?? 0.75)));
      const style = Math.min(1, Math.max(0, Number(payload.style ?? 0.15)));
      const speed = Math.min(1.2, Math.max(0.7, Number(payload.speed ?? 0.95)));
      const speakerBoost = payload.speakerBoost !== false;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
          method: 'POST',
          headers: {
            'xi-api-key': ELEVENLABS_API_KEY,
            'Content-Type': 'application/json',
            'Accept': 'audio/mpeg',
          },
          body: JSON.stringify({
            text,
            model_id: modelId,
            voice_settings: {
              stability,
              similarity_boost: similarityBoost,
              style,
              speed,
              use_speaker_boost: speakerBoost,
            },
          }),
          signal: controller.signal,
        });
        if (!upstream.ok) {
          const errData = await upstream.json().catch(() => ({}));
          const msg = errData?.detail?.message || errData?.detail || `ElevenLabs HTTP ${upstream.status}`;
          sendJson(res, 502, { ok: false, error: String(msg) });
          return;
        }
        const audioBuf = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Content-Length': audioBuf.length,
          'Cache-Control': 'no-store',
        });
        res.end(audioBuf);
      } catch (err) {
        sendJson(res, 504, { ok: false, error: err?.name === 'AbortError' ? 'Voice generation timed out.' : 'Could not reach ElevenLabs.' });
      } finally {
        clearTimeout(timeout);
      }
      return;
    }

    // Secure NVIDIA NIM proxy
    if (req.method === 'POST' && urlPath === '/api/mira') {
      if (!NVIDIA_API_KEY) {
        sendJson(res, 503, { ok: false, error: 'NVIDIA API key is not configured on the server.' });
        return;
      }
      let payload;
      try {
        payload = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { ok: false, error: 'Invalid JSON request.' });
        return;
      }
      const messages = Array.isArray(payload.messages) ? payload.messages.slice(-16) : [];
      if (!messages.length) {
        sendJson(res, 400, { ok: false, error: 'No messages provided.' });
        return;
      }
      const callNvidia = async (model) => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 14000);
        try {
          const bodyPayload = {
            model,
            messages,
            temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.65,
            max_tokens: typeof payload.max_tokens === 'number' ? Math.min(payload.max_tokens, 2048) : 1600,
          };
          if (/nemotron|minimax/i.test(model)) {
            bodyPayload.chat_template_kwargs = { enable_thinking: false };
          }
          const upstream = await fetch(NVIDIA_ENDPOINT, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${NVIDIA_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(bodyPayload),
            signal: controller.signal,
          });
          const data = await upstream.json().catch(() => ({}));
          const msgObj = data?.choices?.[0]?.message || {};
          const content = (msgObj.content || msgObj.reasoning_content || '').trim();
          return { ok: upstream.ok && !!content, status: upstream.status, data, content, model: data?.model || model };
        } catch (err) {
          return { ok: false, status: err?.name === 'AbortError' ? 504 : 502, data: { detail: err?.name === 'AbortError' ? 'Upstream timeout' : err?.message || 'Fetch error' }, content: '', model };
        } finally {
          clearTimeout(timeout);
        }
      };

      try {
        const t0 = Date.now();
        const models = [...new Set(['nvidia/nemotron-3.5-bolt-e4b', NVIDIA_MODEL, 'nvidia/nemotron-3.5-lightning-30b-a3b'].filter(Boolean))];
        let result = null;
        for (const m of models) {
          result = await callNvidia(m);
          if (result.ok) break;
          const errStr = JSON.stringify(result.data || '');
          const retryable = result.status >= 500 || result.status === 429 || result.status === 404 || !result.content || /degraded|unavailable|overloaded/i.test(errStr);
          if (!retryable) break;
        }
        if (!result || !result.ok) {
          const msg = result?.data?.detail || result?.data?.error?.message || result?.data?.title || `Upstream HTTP ${result?.status || 502}`;
          sendJson(res, 502, { ok: false, error: msg, elapsedMs: Date.now() - t0 });
          return;
        }
        sendJson(res, 200, { ok: true, content: result.content, model: result.model, elapsedMs: Date.now() - t0 });
      } catch (err) {
        sendJson(res, 504, { ok: false, error: err?.name === 'AbortError' ? 'AI request timed out.' : 'Could not reach NVIDIA AI service.' });
      }
      return;
    }

    // Block public access to .env files and hidden config files
    const baseName = path.basename(urlPath).toLowerCase();
    if (baseName.startsWith('.env') || urlPath.split('/').some((seg) => seg.startsWith('.') && seg.length > 1)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const target = path.resolve(root, `.${urlPath === '/' ? '/index.html' : urlPath}`);
    if (!target.startsWith(root)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    const info = await stat(target).catch(() => null);
    const file = info && info.isDirectory() ? path.join(target, 'index.html') : target;
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch (err) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

process.on('uncaughtException', (err) => {
  logLine('ERROR', `Uncaught exception: ${err?.stack || err}`);
});

process.on('unhandledRejection', (reason) => {
  logLine('ERROR', `Unhandled rejection: ${reason?.stack || reason}`);
});

server.on('error', (err) => {
  if (err?.code === 'EADDRINUSE') {
    logLine('ERROR', `Port ${port} is already in use (${host}:${port}).`);
    process.exit(42);
  }
  logLine('ERROR', `Server error: ${err?.stack || err}`);
  process.exit(1);
});

server.listen(port, host, () => {
  logLine('INFO', `Dear Self running at http://${host}:${port} (serving ${root})`);
});

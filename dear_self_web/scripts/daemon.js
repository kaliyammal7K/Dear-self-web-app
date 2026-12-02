import { spawn } from 'node:child_process';
import { appendFile, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveScript = path.join(root, 'scripts', 'serve.js');
const logFile = path.join(root, '.serve.log');
const pidFile = path.join(root, '.serve.pid');

const port = Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 5173;
const host = '127.0.0.1';
const healthUrl = `http://${host}:${port}/api/mira/status`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function log(level, msg) {
  const line = `[${new Date().toISOString()}] [SUPERVISOR:${level}] ${msg}\n`;
  await appendFile(logFile, line).catch(() => {});
}

async function isHealthy(timeoutMs = 1500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(healthUrl, { signal: ctrl.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

async function waitForHealth(maxMs = 15000) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    if (await isHealthy(1000)) return true;
    await sleep(300);
  }
  return false;
}

async function startDetached() {
  if (await isHealthy(1500)) {
    console.log(`Dear Self already running at http://${host}:${port}/`);
    return;
  }

  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--supervise'], {
    cwd: root,
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  });
  child.unref();

  const ready = await waitForHealth(15000);
  if (!ready) {
    console.error('Dear Self server did not become healthy within 15s. Check .serve.log for details.');
    process.exit(1);
  }
  console.log(`Dear Self running silently in background at http://${host}:${port}/`);
}

async function supervise() {
  if (await isHealthy(1200)) {
    await log('INFO', `Port ${port} already healthy; supervisor exiting.`);
    return;
  }

  let shuttingDown = false;
  let currentChild = null;
  const delays = [1000, 2000, 5000, 10000];
  let attempt = 0;

  const stopAll = async (sig) => {
    shuttingDown = true;
    await log('INFO', `Supervisor received ${sig}; stopping server.`);
    if (currentChild && !currentChild.killed) {
      currentChild.kill('SIGTERM');
    }
    await rm(pidFile, { force: true }).catch(() => {});
    process.exit(0);
  };

  process.on('SIGTERM', () => stopAll('SIGTERM'));
  process.on('SIGINT', () => stopAll('SIGINT'));

  await log('INFO', `Supervisor started (pid ${process.pid}).`);

  while (!shuttingDown) {
    const startedAt = Date.now();
    const exitCode = await new Promise((resolve) => {
      const child = spawn(process.execPath, [serveScript], {
        cwd: root,
        windowsHide: true,
        stdio: 'ignore',
      });
      currentChild = child;
      writeFile(pidFile, JSON.stringify({ supervisorPid: process.pid, serverPid: child.pid, startedAt: new Date().toISOString() })).catch(() => {});
      child.on('exit', (code) => resolve(code ?? 1));
      child.on('error', async (err) => {
        await log('ERROR', `Failed to spawn serve.js: ${err?.message || err}`);
        resolve(1);
      });
    });

    currentChild = null;
    if (shuttingDown) break;

    if (exitCode === 42 && (await isHealthy(1500))) {
      await log('INFO', `Another healthy instance owns port ${port}; supervisor exiting.`);
      await rm(pidFile, { force: true }).catch(() => {});
      break;
    }

    const uptimeMs = Date.now() - startedAt;
    attempt = uptimeMs > 30000 ? 0 : Math.min(attempt + 1, delays.length - 1);
    const delayMs = delays[attempt];
    await log('WARN', `serve.js exited with code ${exitCode} after ${Math.round(uptimeMs / 1000)}s. Restarting in ${delayMs}ms...`);
    await sleep(delayMs);
  }
}

async function stopDaemon() {
  try {
    const raw = await readFile(pidFile, 'utf8');
    const { supervisorPid, serverPid } = JSON.parse(raw);
    for (const pid of [serverPid, supervisorPid]) {
      if (pid && Number.isInteger(pid)) {
        try { process.kill(pid); } catch {}
      }
    }
    await rm(pidFile, { force: true });
    console.log('Stopped Dear Self background server.');
  } catch {
    console.log('No active .serve.pid found.');
  }
}

const cmd = process.argv[2] || 'start';
if (cmd === '--supervise') {
  await supervise();
} else if (cmd === 'stop') {
  await stopDaemon();
} else if (cmd === 'status') {
  const ok = await isHealthy(1500);
  console.log(ok ? `Running at http://${host}:${port}/` : 'Stopped');
  process.exit(ok ? 0 : 1);
} else {
  await startDetached();
}

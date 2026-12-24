// Starts the real Worker locally with `wrangler dev` (its own port and its own empty storage, so test files can
// run side by side), and gives tests small WebSocket clients to play with.
import { before, after } from 'node:test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8790 + (process.pid % 900);
const STATE = mkdtempSync(join(tmpdir(), 'wcgp-test-'));
export const BASE = `http://127.0.0.1:${PORT}`;
let dev;

before(async () => {
  dev = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--inspector-port', '0', '--persist-to', STATE], {
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('wrangler dev did not start within 60 s')), 60000);
    const watch = (d) => { if (String(d).includes('Ready on')) { clearTimeout(timer); resolve(); } };
    dev.stdout.on('data', watch); dev.stderr.on('data', watch);
    dev.on('exit', (code) => reject(new Error('wrangler dev exited with ' + code)));
  });
});
// stop wrangler and the workerd processes it started
function killTree(pid) {
  let kids = [];
  try { kids = execFileSync('pgrep', ['-P', String(pid)]).toString().trim().split(/\s+/).filter(Boolean).map(Number); } catch { }
  for (const k of kids) killTree(k);
  try { process.kill(pid, 'SIGTERM'); } catch { }
}
after(() => { if (dev) { killTree(dev.pid); dev.stdout.destroy(); dev.stderr.destroy(); } rmSync(STATE, { recursive: true, force: true }); });

// a small client that keeps every message it receives and can wait for one
export function client(name, car, seat) {
  const ws = new WebSocket(BASE.replace('http', 'ws') + '/ws');
  const inbox = [], waiters = [];
  // listen for the connection straight away, so a fast connection isn't missed
  const opened = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${name}: could not connect`)), 8000);
    ws.addEventListener('open', () => { clearTimeout(t); resolve(); });
    ws.addEventListener('error', () => { clearTimeout(t); reject(new Error(`${name}: connection failed`)); });
  });
  opened.catch(() => { });
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data); inbox.push(m);
    for (const w of [...waiters]) if (w.match(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
  });
  const c = {
    ws, inbox,
    send: (m) => ws.send(JSON.stringify(m)),
    next: (match, ms = 8000) => new Promise((resolve, reject) => {
      const found = inbox.find(match); if (found) { inbox.splice(inbox.indexOf(found), 1); return resolve(found); }
      const w = { match, resolve: (m) => { clearTimeout(t); inbox.splice(inbox.indexOf(m), 1); resolve(m); } };
      const t = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); reject(new Error(`${name}: timed out waiting for ${match}; got ${JSON.stringify(inbox).slice(-400)}`)); }, ms);
      waiters.push(w);
    }),
    open: async () => { await opened; c.send({ t: 'hello', name, car, seat }); },
    close: () => ws.close(),
  };
  return c;
}


// End-to-end tests for the race room. Starts the real Worker locally with `wrangler dev`,
// then plays the lobby → start → race → results flow with two WebSocket clients.
// Run with: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';

const PORT = 8790 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;
let dev;

before(async () => {
  dev = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', String(PORT), '--ip', '127.0.0.1'], {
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
after(() => { if (dev) { killTree(dev.pid); dev.stdout.destroy(); dev.stderr.destroy(); } });

// a small client that keeps every message it receives and can wait for one
function client(name, car) {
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
      const t = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); reject(new Error(`${name}: timed out waiting`)); }, ms);
      waiters.push(w);
    }),
    open: async () => { await opened; c.send({ t: 'hello', name, car }); },
    close: () => ws.close(),
  };
  return c;
}

test('serves the game and says it is online', async () => {
  const hello = await (await fetch(BASE + '/api/hello')).json();
  assert.equal(hello.online, true);
  const page = await (await fetch(BASE + '/')).text();
  assert.match(page, /Walled City Grand Prix/);
});

test('a race from lobby to results', async () => {
  const a = client('Edward', 'mercedes'), b = client('Bronagh', 'daihatsu');
  await a.open(); await b.open();
  const wa = await a.next(m => m.t === 'welcome');
  const wb = await b.next(m => m.t === 'welcome');
  assert.notEqual(wa.id, wb.id);

  // both are in the lobby, with names cleaned up and cars kept
  const roster = await a.next(m => m.t === 'players' && m.players.length === 2);
  assert.deepEqual(roster.players.map(p => p.name).sort(), ['Bronagh', 'Edward']);

  // the clock answers
  a.send({ t: 'ping', c: 123 });
  const pong = await a.next(m => m.t === 'pong');
  assert.equal(pong.c, 123);

  // anyone can start; both get the same start time, in the future
  b.send({ t: 'start' });
  const sa = await a.next(m => m.t === 'start'), sb = await b.next(m => m.t === 'start');
  assert.equal(sa.startAt, sb.startAt);
  assert.ok(sa.startAt > Date.now());
  assert.equal(sa.grid.length, 2);

  // a position from one car reaches the other, tagged with who sent it
  b.send({ t: 's', rt: 1, x: 1, y: 2, z: 3, h: 0, vx: 0, vz: 0, lap: 1, idx: 5, bk: -1, p: 553 });
  const pos = await a.next(m => m.t === 's');
  assert.equal(pos.id, wb.id); assert.equal(pos.x, 1);

  // the room hands out a box once: the taker gets an item, everyone sees the box go
  a.send({ t: 's', rt: 2, x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, lap: 1, idx: 10, bk: -1, p: 558 });
  a.send({ t: 'box', b: 0 });
  const item = await a.next(m => m.t === 'item');
  assert.ok(['shamrock', 'pint', 'meg'].includes(item.item));
  await b.next(m => m.t === 'box' && m.b === 0);
  // a second box in the same lap gives nothing
  a.send({ t: 'box', b: 1 });
  await new Promise(r => setTimeout(r, 400));
  assert.equal(a.inbox.filter(m => m.t === 'item').length, 0);

  // power-up effects pass between players
  a.send({ t: 'fx', k: 'spill', id: '1-1', x: 1, y: 2, z: 3 });
  const fx = await b.next(m => m.t === 'fx');
  assert.equal(fx.from, wa.id); assert.equal(fx.k, 'spill');

  // when both finish, everyone gets the final results in order
  b.send({ t: 'finish' });
  await new Promise(r => setTimeout(r, 50));
  a.send({ t: 'finish' });
  const res = await a.next(m => m.t === 'results' && m.final);
  assert.deepEqual(res.results.map(r => r.name), ['Bronagh', 'Edward']);
  assert.ok(res.results.every(r => typeof r.ms === 'number'));
  a.close(); b.close();
});

test('someone leaving mid-race is removed for the others', async () => {
  const a = client('A', 'nissan'), b = client('B', 'nissan');
  await a.open(); await b.open();
  const wb = await b.next(m => m.t === 'welcome');
  await a.next(m => m.t === 'welcome');
  // wait until the room has only these two (the last test's players have gone)
  await a.next(m => m.t === 'players' && m.players.length === 2 && m.players.some(p => p.id === wb.id));
  a.send({ t: 'start' });
  await a.next(m => m.t === 'start');
  b.close();
  const left = await a.next(m => m.t === 'left' && m.id === wb.id);
  assert.equal(left.id, wb.id);
  a.close();
});

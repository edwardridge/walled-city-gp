// End-to-end tests for the computer drivers, for getting your seat back after a dropped signal, and for the fastest-laps board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, client } from './helper.mjs';

const pause = (ms) => new Promise(r => setTimeout(r, ms));
const at = (p, more = {}) => ({ x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, lap: 1, idx: 1, bk: -1, p, ...more });

async function grid(...names) {
  const all = [];      // one at a time: a client connects as soon as it's made, and the first one in is the host
  for (const n of names) { const c = client(n, 'nissan', 'seat-' + n); all.push(c); await c.open(); c.id = (await c.next(m => m.t === 'welcome')).id; }
  await all[0].next(m => m.t === 'players' && m.players.length === names.length && all.every(c => m.players.some(p => p.id === c.id)));
  all[0].send({ t: 'start' });
  for (const c of all) c.start = await c.next(m => m.t === 'start');
  return all;
}

test('the host phone drives the computer drivers, and nobody else can', async () => {
  const [a, b] = await grid('A', 'B'), bot = a.start.grid.find(g => g.bot).id;
  assert.equal(a.start.host, a.id);
  b.send({ t: 'bs', rt: 1, l: [{ id: bot, ...at(999) }] });         // not the host: ignored
  a.send({ t: 'bs', rt: 2, l: [{ id: bot, ...at(500) }] });
  const bs = await b.next(m => m.t === 'bs');
  assert.equal(bs.rt, 2); assert.equal(bs.l[0].id, bot);
  // a box for a computer driver goes to the phone driving it
  a.send({ t: 'box', b: 2, id: bot });
  assert.equal((await a.next(m => m.t === 'item')).id, bot);
  b.send({ t: 'box', b: 3, id: bot }); await pause(200);
  assert.equal(b.inbox.filter(m => m.t === 'item').length, 0);
  // a computer driver crossing the line doesn't end the race
  a.send({ t: 'finish', id: bot });
  const r = await b.next(m => m.t === 'results');
  assert.equal(r.final, false); assert.equal(r.results[0].bot, true);
  // when the host leaves, the other phone takes the computer drivers on
  a.close();
  assert.equal((await b.next(m => m.t === 'host')).id, b.id);
  b.send({ t: 'finish', id: a.start.grid.filter(g => g.bot)[1].id });
  assert.equal((await b.next(m => m.t === 'results' && m.results.length === 2)).final, false);
  b.close(); await pause(200);
});

test('a host that goes quiet is replaced', async () => {
  const [a, b] = await grid('A', 'B');
  await pause(a.start.startAt - Date.now() + 2700);
  b.send({ t: 's', rt: 3, ...at(100) });
  assert.equal((await b.next(m => m.t === 'host')).id, b.id);
  a.close(); b.close(); await pause(200);
});

test('reconnecting with the same seat carries on the same race', async () => {
  const [a, b] = await grid('A', 'B');
  const again = client('B', 'nissan', 'seat-B');
  await again.open();
  assert.equal((await again.next(m => m.t === 'welcome')).id, b.id);
  await pause(200);
  assert.equal(a.inbox.filter(m => m.t === 'left').length, 0);
  again.send({ t: 's', rt: 1, ...at(77) });
  assert.equal((await a.next(m => m.t === 's')).id, b.id);
  a.close(); again.close(); b.close(); await pause(200);
});

test('computer drivers can be switched off', async () => {
  const a = client('A', 'tractor'); await a.open(); await a.next(m => m.t === 'welcome');
  a.send({ t: 'bots', on: false }); await a.next(m => m.t === 'players' && m.bots === false);
  a.send({ t: 'start' });
  assert.equal((await a.next(m => m.t === 'start')).grid.length, 1);
  a.close();
});

test('the fastest-laps board keeps one best lap a name, and turns away nonsense', async () => {
  const post = (body) => fetch(BASE + '/api/records', { method: 'POST', body: JSON.stringify(body) });
  assert.equal((await (await post({ name: 'Una', car: 'poke', ms: 45000 })).json()).place, 1);
  assert.equal((await (await post({ name: 'Hugh', car: 'tractor', ms: 44000 })).json()).place, 1);
  assert.equal((await (await post({ name: 'una', car: 'taxi', ms: 47000 })).json()).place, 0);     // slower than her best
  assert.equal((await (await post({ name: 'Una', car: 'taxi', ms: 43000.4 })).json()).place, 1);
  for (const bad of [{ name: 'X', car: 'poke', ms: 5 }, { name: 'X', car: 'tank', ms: 45000 }, { name: '<>', car: 'poke', ms: 45000 }, { car: 'poke', ms: 45000 }, null]) assert.equal((await post(bad)).status, 400);
  const { records } = await (await fetch(BASE + '/api/records')).json();
  assert.deepEqual(records.map(r => [r.name, r.car, r.ms]), [['Una', 'taxi', 43000], ['Hugh', 'tractor', 44000]]);
  // each track has a board of its own; one nobody has heard of counts as Derry
  assert.equal((await (await post({ name: 'Una', car: 'taxi', ms: 31000, track: 'docks' })).json()).records.length, 1);
  assert.equal((await (await fetch(BASE + '/api/records?track=docks')).json()).records[0].ms, 31000);
  assert.equal((await (await fetch(BASE + '/api/records?track=mars')).json()).records.length, 2);
});

test('anyone in the lobby can pick the next track, and otherwise they take turns', async () => {
  const a = client('A', 'taxi'); await a.open(); await a.next(m => m.t === 'welcome');
  a.send({ t: 'track', id: 'mars' }); a.send({ t: 'track', id: 'inishowen' });
  await a.next(m => m.t === 'players' && m.track === 'inishowen');
  a.send({ t: 'start' });
  const s = await a.next(m => m.t === 'start');
  assert.equal(s.track, 'inishowen');
  assert.ok(['day', 'sunset', 'halloween', 'christmas'].includes(s.mood));
  a.inbox.length = 0; a.send({ t: 'leaveRace' });
  const next = await a.next(m => m.t === 'players' && m.phase === 'lobby');
  assert.ok(['derry', 'causeway', 'docks', 'inishowen'].includes(next.track));
  a.close();
});

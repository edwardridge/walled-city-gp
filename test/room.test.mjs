// End-to-end tests for the race room: lobby → start → race → results, with two WebSocket clients.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, client } from './helper.mjs';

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
  // computer drivers take the empty places, one of the two phones looks after them, and everyone races in the same season
  assert.equal(sa.grid.length, 6);
  assert.equal(sa.grid.filter(g => !g.bot).length, 2);
  assert.equal(new Set(sa.grid.map(g => g.slot)).size, 6);
  assert.ok([wa.id, wb.id].includes(sa.host));
  assert.equal(sa.mood, sb.mood);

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
  // a second box straight afterwards gives nothing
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
  assert.deepEqual(res.results.filter(r => !r.bot).map(r => r.name), ['Bronagh', 'Edward']);
  assert.ok(res.results.filter(r => !r.bot).every(r => typeof r.ms === 'number'));
  assert.equal(res.results.length, 6);
  // points go on the lobby list
  const after = await a.next(m => m.t === 'players' && m.phase === 'lobby' && m.players.some(p => p.points === 10));
  assert.equal(after.players.find(p => p.name === 'Edward').points, 8);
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

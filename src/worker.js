// Walled City Grand Prix — online server.
// One Worker serves the game files and hands every WebSocket to a single Durable Object: the room.
// The room keeps the lobby, starts races on a shared clock, relays each car's position to the others,
// owns the power-up boxes so nobody grabs the same one, and keeps the results.
import { DurableObject } from 'cloudflare:workers';

const MAX_RACERS = 4;
const BOX_RESPAWN_MS = 3000;
const COUNTDOWN_MS = 4500;
const END_AFTER_FIRST_FINISH_MS = 60000;

// power-ups and how likely each is: [when leading, in the middle, at the back]
const ITEMS = { shamrock: [3, 3, 4], pint: [4, 2, 1], meg: [1, 3, 3] };
function pickItem(placeFrac) {
  const col = placeFrac < .34 ? 0 : placeFrac < .67 ? 1 : 2;
  const keys = Object.keys(ITEMS), total = keys.reduce((t, k) => t + ITEMS[k][col], 0);
  let r = Math.random() * total;
  for (const k of keys) { r -= ITEMS[k][col]; if (r <= 0) return k; }
  return 'shamrock';
}
const CARS = ['mercedes', 'daihatsu', 'nissan'];
const cleanName = (s) => String(s || '').replace(/[^\p{L}\p{N} '.-]/gu, '').trim().slice(0, 12) || 'Driver';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/hello') return Response.json({ ok: true, online: true });
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      return env.ROOM.get(env.ROOM.idFromName('main')).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

export class RaceRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.players = new Map();     // id -> { id, ws, name, car, racing, progress, lap, itemLap, finished, finishMs }
    this.nextId = 1;
    this.phase = 'lobby';         // lobby | countdown | race
    this.startAt = 0;
    this.boxes = new Map();       // box index -> time it comes back
    this.results = [];
    this.endTimer = null;
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const id = this.nextId++;
    const p = { id, ws: server, name: 'Driver', car: 'mercedes', racing: false, progress: 0, lap: 0, itemLap: -1, finished: false, finishMs: 0, joined: false };
    this.players.set(id, p);
    server.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      try { this.onMessage(p, m); } catch (e) { /* ignore a bad message rather than drop the room */ }
    });
    const gone = () => this.leave(p);
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: client });
  }

  send(p, m) { try { p.ws.send(JSON.stringify(m)); } catch { } }
  broadcast(m, except) { const s = JSON.stringify(m); for (const p of this.players.values()) if (p !== except && p.joined) { try { p.ws.send(s); } catch { } } }
  roster() { return [...this.players.values()].filter(p => p.joined).map(p => ({ id: p.id, name: p.name, car: p.car, racing: p.racing, finished: p.finished })); }
  sendRoster() { this.broadcast({ t: 'players', players: this.roster(), phase: this.phase }); }

  onMessage(p, m) {
    switch (m.t) {
      case 'ping': this.send(p, { t: 'pong', c: m.c, s: Date.now() }); break;
      case 'hello':
        p.name = cleanName(m.name); p.car = CARS.includes(m.car) ? m.car : 'mercedes'; p.joined = true;
        this.send(p, { t: 'welcome', id: p.id, phase: this.phase, startAt: this.startAt, s: Date.now(), grid: this.gridInfo(), results: this.results });
        this.sendRoster();
        break;
      case 'me':
        if (m.name !== undefined) p.name = cleanName(m.name);
        if (CARS.includes(m.car) && !p.racing) p.car = m.car;
        this.sendRoster();
        break;
      case 'start': this.start(); break;
      case 's':   // a car's position: pass it straight on to everyone else
        if (!p.racing) return;
        p.progress = +m.p || 0; p.lap = m.lap | 0;
        m.id = p.id;
        this.broadcast(m, p);
        break;
      case 'box': this.takeBox(p, m.b | 0); break;
      case 'fx':  // power-up effects between players: spills, cannonballs, hits
        if (!p.racing) return;
        m.from = p.id;
        this.broadcast(m, p);
        break;
      case 'finish': this.finish(p); break;
      case 'leaveRace': if (p.racing) { p.racing = false; this.broadcast({ t: 'left', id: p.id }); this.checkEnd(); this.sendRoster(); } break;
    }
  }

  gridInfo() { return [...this.players.values()].filter(p => p.racing).map(p => ({ id: p.id, name: p.name, car: p.car, slot: p.slot })); }

  start() {
    if (this.phase !== 'lobby') return;
    const joined = [...this.players.values()].filter(p => p.joined);
    if (!joined.length) return;
    this.phase = 'countdown';
    this.startAt = Date.now() + COUNTDOWN_MS;
    this.boxes.clear(); this.results = [];
    joined.forEach((p, i) => { const r = i < MAX_RACERS; p.racing = r; p.slot = r ? i : -1; p.finished = false; p.finishMs = 0; p.lap = 0; p.progress = 0; p.itemLap = -1; });
    this.broadcast({ t: 'start', startAt: this.startAt, grid: this.gridInfo() });
    this.sendRoster();
    setTimeout(() => { if (this.phase === 'countdown') this.phase = 'race'; }, COUNTDOWN_MS);
  }

  takeBox(p, b) {
    if (!p.racing || p.finished || this.phase === 'lobby') return;
    const now = Date.now();
    if ((this.boxes.get(b) || 0) > now || p.itemLap === p.lap) return;   // box is gone, or you've had yours this lap
    p.itemLap = p.lap;
    this.boxes.set(b, now + BOX_RESPAWN_MS);
    const racers = [...this.players.values()].filter(q => q.racing).sort((a, c) => c.progress - a.progress);
    const frac = racers.length > 1 ? racers.indexOf(p) / (racers.length - 1) : 0;
    this.send(p, { t: 'item', item: pickItem(frac) });
    this.broadcast({ t: 'box', b, until: now + BOX_RESPAWN_MS });
  }

  finish(p) {
    if (!p.racing || p.finished || this.phase === 'lobby') return;
    p.finished = true; p.finishMs = Date.now() - this.startAt;
    this.results.push({ id: p.id, name: p.name, car: p.car, ms: p.finishMs });
    this.broadcast({ t: 'results', results: this.results, final: false });
    if (this.results.length === 1) this.endTimer = setTimeout(() => this.endRace(), END_AFTER_FIRST_FINISH_MS);
    this.checkEnd();
  }

  checkEnd() {
    if (this.phase === 'lobby') return;
    const racers = [...this.players.values()].filter(p => p.racing);
    if (racers.every(p => p.finished)) this.endRace();
  }

  endRace() {
    if (this.phase === 'lobby') return;
    clearTimeout(this.endTimer); this.endTimer = null;
    for (const p of this.players.values()) if (p.racing && !p.finished) this.results.push({ id: p.id, name: p.name, car: p.car, ms: null });
    this.phase = 'lobby';
    for (const p of this.players.values()) { p.racing = false; p.finished = false; }
    this.broadcast({ t: 'results', results: this.results, final: true });
    this.sendRoster();
  }

  leave(p) {
    if (!this.players.has(p.id)) return;
    this.players.delete(p.id);
    if (p.racing) { this.broadcast({ t: 'left', id: p.id }); this.checkEnd(); }
    if (![...this.players.values()].some(q => q.racing) && this.phase !== 'lobby') { this.phase = 'lobby'; clearTimeout(this.endTimer); }
    this.sendRoster();
  }
}

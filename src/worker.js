// Walled City Grand Prix — online server.
// One Worker serves the game files and hands every WebSocket to a single Durable Object: the room.
// The room keeps the lobby, starts races on a shared clock, relays each car's position to the others,
// owns the power-up boxes so nobody grabs the same one, and keeps the results.
// Empty places on the grid go to computer drivers. One racer's phone (the host) drives those and sends their
// positions; if that phone goes quiet, the room hands them to somebody else's.
import { DurableObject } from 'cloudflare:workers';

const MAX_RACERS = 6;
const BOX_RESPAWN_MS = 3000, ITEM_GAP_MS = 8000;       // (a little under the game's own ITEM_GAP, to allow for the trip)
const COUNTDOWN_MS = 4500;
const END_AFTER_FIRST_FINISH_MS = 60000;
const SEAT_HELD_MS = 15000;          // how long a racer whose signal dropped has to come back
const HOST_QUIET_MS = 2500;          // no word on the computer drivers for this long: someone else takes over
const POINTS = [10, 8, 6, 5, 4, 3];
const MOODS = ['day', 'sunset', 'halloween', 'christmas'];
const TRACKS = ['derry', 'causeway', 'docks', 'inishowen'];       // each starts out in the mood of the same place in the list
const DRIVERS = { mercedes: 'Big Frank', daihatsu: 'Wee Una', nissan: 'Shauna', taxi: 'Dessie', poke: 'Concepta', tractor: 'Farmer Hugh' };
// the fastest-laps board: how many it keeps, and what counts as a believable lap
const BOARD = 20, LAP_MIN_MS = 25000, LAP_MAX_MS = 300000;

// power-ups and how likely each is: [when leading, in the middle, at the back]
const ITEMS = { shamrock: [3, 3, 4], pint: [4, 2, 1], meg: [1, 3, 3] };
function pickItem(placeFrac) {
  const col = placeFrac < .34 ? 0 : placeFrac < .67 ? 1 : 2;
  const keys = Object.keys(ITEMS), total = keys.reduce((t, k) => t + ITEMS[k][col], 0);
  let r = Math.random() * total;
  for (const k of keys) { r -= ITEMS[k][col]; if (r <= 0) return k; }
  return 'shamrock';
}
const CARS = Object.keys(DRIVERS);
const tidy = (s) => String(s || '').replace(/[^\p{L}\p{N} '.-]/gu, '').trim().slice(0, 12);
const cleanName = (s) => tidy(s) || 'Driver';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/hello') return Response.json({ ok: true, online: true });
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      return env.ROOM.get(env.ROOM.idFromName('main')).fetch(request);
    }
    if (url.pathname === '/api/records') return env.ROOM.get(env.ROOM.idFromName('main')).fetch(request);
    return env.ASSETS.fetch(request);
  },
};

export class RaceRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.players = new Map();     // id -> { id, ws, name, car, racing, progress, lap, itemAt, finished, finishMs, points, seat, gone }
    this.bots = new Map();        // the same for this race's computer drivers
    this.wantBots = true;
    this.hostId = 0; this.hostSeen = 0;
    this.races = 0;               // picks the track and the time of year for the next race
    this.track = null;            // a track somebody has chosen for the next race instead
    this.nextId = 1;
    this.phase = 'lobby';         // lobby | countdown | race
    this.startAt = 0;
    this.boxes = new Map();       // box index -> time it comes back
    this.results = [];
    this.endTimer = null;
  }

  // every track has its own board. (2: the tracks grew, so times from before don't compare)
  async records(request) {
    const board = (t) => 'records2-' + t, asked = new URL(request.url).searchParams.get('track');
    const list = (await this.ctx.storage.get(board(TRACKS.includes(asked) ? asked : 'derry'))) || [];
    if (request.method === 'GET') return Response.json({ records: list });
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    const text = await request.text(); if (text.length > 500) return new Response('Too big', { status: 413 });
    let m; try { m = JSON.parse(text); } catch { return new Response('Bad request', { status: 400 }); }
    const ms = Math.round(+m?.ms), name = tidy(m?.name), key = board(TRACKS.includes(m?.track) ? m.track : 'derry');
    if (!name || !CARS.includes(m.car) || !(ms >= LAP_MIN_MS && ms <= LAP_MAX_MS)) return new Response('Bad request', { status: 400 });
    // one line per name: their best. (Nothing is awaited between reading and writing the list here, so two laps can't overwrite each other)
    const now = (await this.ctx.storage.get(key)) || [], same = (r) => r.name.toLowerCase() === name.toLowerCase(), old = now.find(same);
    if (!old || ms < old.ms) {
      const next = now.filter(r => !same(r)); next.push({ name, car: m.car, ms, at: Date.now() });
      next.sort((a, b) => a.ms - b.ms); next.length = Math.min(next.length, BOARD);
      this.ctx.storage.put(key, next);
      return Response.json({ place: next.findIndex(same) + 1, records: next });
    }
    return Response.json({ place: 0, records: now });
  }

  async fetch(request) {
    if (new URL(request.url).pathname === '/api/records') return this.records(request);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const id = this.nextId++;
    let p = { id, ws: server, name: 'Driver', car: 'mercedes', racing: false, progress: 0, lap: 0, itemAt: 0, finished: false, finishMs: 0, joined: false, points: 0, seat: '', gone: null };
    this.players.set(id, p);
    server.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m && m.t === 'hello' && !p.joined) p = this.reseat(p, m);
      try { this.onMessage(p, m); } catch (e) { /* ignore a bad message rather than drop the room */ }
    });
    // closing the page or pressing Back leaves at once; a dropped signal in a race keeps your seat for a while
    const gone = (dropped) => { if (p.ws !== server) return; if (dropped && p.racing && p.seat) this.hold(p); else this.leave(p); };
    server.addEventListener('close', (ev) => gone(ev.code === 1006));
    server.addEventListener('error', () => gone(true));
    return new Response(null, { status: 101, webSocket: client });
  }

  hold(p) {
    if (p.gone) return;
    p.gone = setTimeout(() => this.leave(p), SEAT_HELD_MS);
    if (p.id === this.hostId) this.passHost();
  }
  // back after a dropped signal: the new connection takes over the old seat
  reseat(p, m) {
    const seat = typeof m.seat === 'string' ? m.seat.slice(0, 40) : '';
    const old = seat && [...this.players.values()].find(q => q !== p && q.seat === seat);
    if (!old) { p.seat = seat; return p; }
    clearTimeout(old.gone); old.gone = null;
    const stale = old.ws; old.ws = p.ws; this.players.delete(p.id);
    try { stale.close(1000); } catch { }
    return old;
  }
  // give the computer drivers to somebody who's still racing (or, failing that, still connected)
  passHost(to) {
    const able = [...this.players.values()].filter(q => q.racing && !q.gone && q.id !== this.hostId);
    const next = to || able.find(q => !q.finished) || able[0];
    if (!next || !this.bots.size) return;
    this.hostId = next.id; this.hostSeen = Date.now();
    this.broadcast({ t: 'host', id: next.id });
  }

  send(p, m) { try { p.ws.send(JSON.stringify(m)); } catch { } }
  broadcast(m, except) { const s = JSON.stringify(m); for (const p of this.players.values()) if (p !== except && p.joined) { try { p.ws.send(s); } catch { } } }
  roster() { return [...this.players.values()].filter(p => p.joined).map(p => ({ id: p.id, name: p.name, car: p.car, racing: p.racing, finished: p.finished, points: p.points })); }
  sendRoster() { this.broadcast({ t: 'players', players: this.roster(), phase: this.phase, bots: this.wantBots, track: this.nextTrack(), mood: this.nextMood() }); }

  nextTrack() { return this.track || TRACKS[this.races % TRACKS.length]; }
  // a track's own mood the first time round, then a different one each time
  nextMood() { return MOODS[(TRACKS.indexOf(this.nextTrack()) + Math.floor(this.races / TRACKS.length)) % MOODS.length]; }

  onMessage(p, m) {
    switch (m.t) {
      case 'ping': this.send(p, { t: 'pong', c: m.c, s: Date.now() }); break;
      case 'hello':
        p.name = cleanName(m.name); p.car = CARS.includes(m.car) ? m.car : 'mercedes'; p.joined = true;
        this.send(p, { t: 'welcome', id: p.id, phase: this.phase, startAt: this.startAt, host: this.hostId, s: Date.now(), grid: this.gridInfo(), results: this.results });
        this.sendRoster();
        break;
      case 'me':
        if (m.name !== undefined) p.name = cleanName(m.name);
        if (CARS.includes(m.car) && !p.racing) p.car = m.car;
        this.sendRoster();
        break;
      case 'start': this.start(); break;
      case 'bots': if (this.phase === 'lobby') { this.wantBots = !!m.on; this.sendRoster(); } break;
      case 'track': if (this.phase === 'lobby' && p.joined && TRACKS.includes(m.id)) { this.track = m.id; this.sendRoster(); } break;
      case 's':   // a car's position: pass it straight on to everyone else
        if (!p.racing) return;
        p.progress = +m.p || 0; p.lap = m.lap | 0;
        m.id = p.id;
        this.broadcast(m, p);
        if (this.bots.size && !p.finished && p.id !== this.hostId && this.phase === 'race' && Date.now() - this.hostSeen > HOST_QUIET_MS) this.passHost(p);
        break;
      case 'bs': { // the computer drivers' positions, from the phone that's driving them
        if (p.id !== this.hostId || !Array.isArray(m.l)) return;
        this.hostSeen = Date.now();
        for (const s of m.l) { const b = this.bots.get(s.id); if (b) { b.progress = +s.p || 0; b.lap = s.lap | 0; } }
        this.broadcast(m, p);
        break;
      }
      case 'box': { const q = this.actor(p, m.id); if (q) this.takeBox(p, q, m.b | 0); break; }
      case 'fx':  // power-up effects between players: spills, cannonballs, hits
        if (!p.racing) return;
        m.from = p.id;
        this.broadcast(m, p);
        break;
      case 'finish': { const q = this.actor(p, m.id); if (q) this.finish(q); break; }
      case 'leaveRace': if (p.racing) { p.racing = false; this.broadcast({ t: 'left', id: p.id }); if (p.id === this.hostId) this.passHost(); this.checkEnd(); this.emptyRace(); this.sendRoster(); } break;
    }
  }

  // who a message is about: the sender, or one of the computer drivers if the sender is driving them
  actor(p, id) { return !id || id === p.id ? p : p.id === this.hostId ? this.bots.get(id) : null; }
  gridInfo() { return [...this.players.values(), ...this.bots.values()].filter(p => p.racing).map(p => ({ id: p.id, name: p.name, car: p.car, slot: p.slot, ...(p.bot ? { bot: true } : {}) })); }

  start() {
    if (this.phase !== 'lobby') return;
    const joined = [...this.players.values()].filter(p => p.joined && !p.gone);
    if (!joined.length) return;
    this.phase = 'countdown';
    this.startAt = Date.now() + COUNTDOWN_MS;
    this.boxes.clear(); this.results = [];
    const fresh = { finished: false, finishMs: 0, lap: 0, progress: 0, itemAt: 0 }, people = joined.slice(0, MAX_RACERS);
    // computer drivers fill the grid from the front, in cars nobody has picked where possible; the people line up behind them
    this.bots.clear();
    const taken = new Set(people.map(p => p.car)), spare = [...CARS.filter(c => !taken.has(c)).sort(() => Math.random() - .5), ...CARS];
    const nBots = this.wantBots ? MAX_RACERS - people.length : 0;
    for (let i = 0; i < nBots; i++) { const id = this.nextId++; this.bots.set(id, { id, bot: true, name: DRIVERS[spare[i]], car: spare[i], racing: true, slot: i, ...fresh }); }
    for (const p of joined) Object.assign(p, fresh, { racing: false, slot: -1 });
    people.forEach((p, i) => { p.racing = true; p.slot = nBots + i; });
    this.hostId = people[0].id; this.hostSeen = this.startAt;
    this.broadcast({ t: 'start', startAt: this.startAt, track: this.nextTrack(), mood: this.nextMood(), host: this.hostId, grid: this.gridInfo() });
    this.races++; this.track = null;
    this.sendRoster();
    const race = this.races;
    setTimeout(() => { if (this.phase === 'countdown' && this.races === race) this.phase = 'race'; }, COUNTDOWN_MS);
  }

  // from: whose connection it is; p: who gets the item (the same, or a computer driver they're looking after)
  takeBox(from, p, b) {
    if (!p.racing || p.finished || this.phase === 'lobby') return;
    const now = Date.now();
    if ((this.boxes.get(b) || 0) > now || now - p.itemAt < ITEM_GAP_MS) return;   // box is gone, or you've only just had one
    p.itemAt = now;
    this.boxes.set(b, now + BOX_RESPAWN_MS);
    const racers = [...this.players.values(), ...this.bots.values()].filter(q => q.racing).sort((a, c) => c.progress - a.progress);
    const frac = racers.length > 1 ? racers.indexOf(p) / (racers.length - 1) : 0;
    this.send(from, { t: 'item', id: p.id, item: pickItem(frac) });
    this.broadcast({ t: 'box', b, until: now + BOX_RESPAWN_MS });
  }

  finish(p) {
    if (!p.racing || p.finished || this.phase === 'lobby') return;
    p.finished = true; p.finishMs = Date.now() - this.startAt;
    this.results.push({ id: p.id, name: p.name, car: p.car, ms: p.finishMs, ...(p.bot ? { bot: true } : {}) });
    this.broadcast({ t: 'results', results: this.results, final: false });
    if (!p.bot && !this.endTimer) this.endTimer = setTimeout(() => this.endRace(), END_AFTER_FIRST_FINISH_MS);
    this.checkEnd();
  }

  checkEnd() {
    if (this.phase === 'lobby') return;
    const racers = [...this.players.values()].filter(p => p.racing);
    if (racers.length && racers.every(p => p.finished)) this.endRace();
  }

  endRace() {
    if (this.phase === 'lobby') return;
    clearTimeout(this.endTimer); this.endTimer = null;
    // anyone still out on the road is placed by how far they got
    const still = [...this.players.values(), ...this.bots.values()].filter(p => p.racing && !p.finished).sort((a, b) => b.progress - a.progress);
    for (const p of still) this.results.push({ id: p.id, name: p.name, car: p.car, ms: null, ...(p.bot ? { bot: true } : {}) });
    // points for the night: only people who finished score, but computer drivers take up places
    this.results.forEach((r, i) => { const p = this.players.get(r.id); if (p && r.ms != null) { r.pts = POINTS[i] || 0; p.points += r.pts; } });
    this.phase = 'lobby'; this.bots.clear(); this.hostId = 0;
    for (const p of this.players.values()) { p.racing = false; p.finished = false; }
    this.broadcast({ t: 'results', results: this.results, final: true });
    this.sendRoster();
  }

  // everyone's gone home: put the room back to the lobby
  emptyRace() {
    if (this.phase === 'lobby' || [...this.players.values()].some(q => q.racing)) return;
    this.phase = 'lobby'; this.bots.clear(); this.hostId = 0; clearTimeout(this.endTimer); this.endTimer = null;
  }

  leave(p) {
    if (this.players.get(p.id) !== p) return;
    clearTimeout(p.gone); this.players.delete(p.id);
    if (p.racing) { this.broadcast({ t: 'left', id: p.id }); if (p.id === this.hostId) this.passHost(); this.checkEnd(); }
    this.emptyRace();
    this.sendRoster();
  }
}

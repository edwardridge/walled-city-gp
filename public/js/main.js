// Walled City Grand Prix: driving, crashes, power-ups, opponents, controls, camera and screens.
import * as THREE from '../lib/three.module.min.js';
import { buildTrack, SPACING, SCALE } from './track.js';
import { TRACKS, TRACK_KEYS } from './tracks.js';
import { buildWorld } from './world.js';
import { CARS, CAR_KEYS, buildCar } from './cars.js';
import { ITEMS, ITEM_KEYS, ICONS, pickItem, makeBoxMesh, makeSpill, makeCannonball, makeSpud, makeCloud, makeShield } from './items.js';
import * as SND from './audio.js';
import * as NET from './net.js';
import { textTex } from './kit.js';
import { makePost, makeStreaks, makeParticles } from './fx.js';
import { buildBand } from './band.js';
import { buildMoods, MOODS, MOOD_KEYS } from './moods.js';
import { makeQuality } from './quality.js';
import { U } from './look.js';
import { makeGhost, loadGhost } from './ghost.js';

const LAPS = 3, G = 24;
const SPUDS = 2;            // spud gun shots, topped up every lap
const $ = (id) => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.CustomToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, .5, 6000);
const post = makePost(renderer), streaks = makeStreaks(scene);
let track, world, band = null, moods, quality, ghost = null, N, P, T, R, W, Y, YP, LO;

// ---------- game state ----------
const game = {
  mode: 'loading',          // loading | menu | countdown | race | finished | paused
  car: 'mercedes', racers: [], player: null,
  t: 0, count: 0, finishOrder: [], lastName: -1, auto: false, muted: false,
  cannonTimer: 5, menuT: 0, msgT: 0,
  boxes: [], spills: [], balls: [], spuds: [],
  solo: { kind: 'cup', level: 1, mood: 'own', track: 'derry' },   // what's picked on the solo screen
  buns: [], cup: null,      // { round, points: { car: total } } while a Grand Prix is on
};
const LEVELS = ['Wee dander', 'Go on then', 'Wile fast'];                  // easy, medium, hard
const POINTS = [10, 8, 6, 5, 4, 3];
// how the computer drivers are set for each level. pace and spread: top speed. corner: how much quicker they take bends than plain braking would
// (a good drift is worth about 1.12). spots: where each one tries to be, in metres ahead of the people playing, so there's always somebody
// to pass and somebody on your tail. ease, push: how hard they try to get there. home: how far those spots drop back over the last lap
const RIVALS = [
  { pace: .9, spread: .04, corner: 1.02, spots: [12, 2, -8, -18, -28], ease: .26, push: .12, home: 24 },
  { pace: .97, spread: .03, corner: 1.1, spots: [17, 7, -2, -11, -20], ease: .27, push: .14, home: 26 },
  { pace: 1.01, spread: .025, corner: 1.15, spots: [36, 25, 14, 4, -8], ease: .24, push: .18, home: 10 },
];
const ITEM_GAP = 9;      // seconds before a car can pick up another power-up
const input = { left: false, right: false, brake: false, gas: false, fire: false, use: false };
const VMAX = {}, VMAXL = {};

// ---------- helpers ----------
const wrapI = (i) => ((i % N) + N) % N;
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (s) => { if (!isFinite(s)) return '–'; const c = Math.round(s * 100), r = c % 6000; return Math.floor(c / 6000) + ':' + (r < 1000 ? '0' : '') + (r / 100).toFixed(2); };
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : (n % 10 < 4 ? n % 10 : 0)] || 'th');
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

// sample index on whichever road the car is on (the main loop, or Craigavon's lower deck)
const gi = (r) => r.bk >= 0 ? LO.start + r.bk : r.idx;
const onLower = (g) => g >= LO.start;
function nb(g, d) { if (onLower(g)) return LO.start + clamp(g - LO.start + d, 0, LO.M - 1); return wrapI(g + d); }

function turnRate(spec, v, hand) { return spec.steer * 2.8 * Math.min(1, v / 4) / (1 + v / 60) * (hand ? 1.35 : 1); }
const LOCK = 1.12;       // full lock asks for this much more than the tyres can give: hold it too long and the car runs wide
const BRAKING = 24;
function computeVmax(key) {
  const spec = CARS[key];
  const curv = (g) => { const a = T[nb(g, -3)], b = T[nb(g, 3)]; return Math.abs(angDiff(Math.atan2(b.x, b.z), Math.atan2(a.x, a.z))) / (6 * SPACING); };
  const solve = (k) => {
    let lo = 3, hi = 62;
    for (let n = 0; n < 22; n++) { const m = (lo + hi) / 2; if (Math.min(turnRate(spec, m, false) * .9, spec.mu * .92 / m) / m >= k) lo = m; else hi = m; }
    return lo;
  };
  const v = new Float32Array(N);
  for (let i = 0; i < N; i++) v[i] = solve(Math.max(curv(i), curv(wrapI(i + 1)), curv(wrapI(i - 1)))) * Math.sqrt(track.grip[i]);
  for (let pass = 0; pass < 3; pass++) for (let i = N - 1; i >= 0; i--) { const n = v[wrapI(i + 1)]; v[i] = Math.min(v[i], Math.sqrt(n * n + 2 * 17 * SPACING)); }
  const l = new Float32Array(LO.M);
  for (let k = 0; k < LO.M; k++) l[k] = solve(curv(LO.start + k));
  if (LO.M) l[LO.M - 1] = Math.min(l[LO.M - 1], v[LO.b]);
  for (let k = LO.M - 2; k >= 0; k--) l[k] = Math.min(l[k], Math.sqrt(l[k + 1] ** 2 + 2 * 17 * SPACING));
  VMAX[key] = v; VMAXL[key] = l;
}

// ---------- racers ----------
function makeRacer(key, isPlayer, slot) {
  const spec = CARS[key], model = buildCar(key);
  scene.add(model.group);
  const r = {
    key, spec, model, isPlayer, name: isPlayer ? 'You' : spec.driver, hw: model.width / 2,
    x: 0, z: 0, y: 0, vy: 0, air: false, heading: 0, speed: 0, vx: 0, vz: 0, vl: 0, w: 0, yawKick: 0, idx: 0, bk: -1, lat: 0, lon: 0,
    lap: 0, half: true, steerAxis: 0, in: { steer: 0, brake: false, gas: false }, spuds: SPUDS, spudWait: 0, spudSafe: 0, slideTime: 0, sliding: 0,
    boost: 0, rocket: 0, pastie: 0, rain: 0, shield: 0, spin: 0, safe: 0, knock: 0, roll: 0, rollItem: null, item: null,
    finished: false, finishTime: 0, lapTimes: [], lapStart: 0, wrong: 0, stuck: 0,
    skill: 1, hold: 1, look: 0, draft: 0, drift: 0, driftYaw: 0, hop: 0, tier: 0, buns: 0, wall: 0, wallSide: 0, wasBrake: false, airT: 0, trick: 0, trickDir: 1, step: 0, itemWait: 0, seed: slot * 2.3 + 1, avoid: 0, lastPad: -1, squash: 0, skidAcc: 0, wheelSpin: 0,
    takeLower: Math.random() < .5,
  };
  placeOnGrid(r, slot);
  return r;
}
const GRID = [[4, -4], [9, 4], [14, -4], [19, 4], [24, -3.5], [29, 3.5]];
function placeOnGrid(r, slot) {
  const [back, lat] = GRID[slot], i = wrapI(-Math.round(back / SPACING));
  r.idx = i; r.bk = -1; r.x = P[i].x + R[i].x * lat; r.z = P[i].z + R[i].z * lat;
  r.heading = Math.atan2(T[i].x, T[i].z);
  updateIdx(r, true); r.y = groundY(r);
}
function setLatLon(r) {
  const g = gi(r), dx = r.x - P[g].x, dz = r.z - P[g].z;
  r.lat = dx * R[g].x + dz * R[g].z; r.lon = dx * T[g].x + dz * T[g].z;
}
function updateIdx(r, full) {
  if (r.bk >= 0 && r.bk > LO.M / 2) r.usedLower = (r.usedLower || 0) + (r.lastLow !== r.lap ? 1 : 0), r.lastLow = r.lap;
  const prev = r.idx, d2 = (g) => (P[g].x - r.x) ** 2 + (P[g].z - r.z) ** 2;
  if (r.bk >= 0) {
    let best = r.bk, bd = 1e18;
    for (let k = Math.max(0, r.bk - 6); k <= Math.min(LO.M - 1, r.bk + 12); k++) { const d = d2(LO.start + k); if (d < bd) { bd = d; best = k; } }
    r.bk = best; r.idx = LO.a + best;
  } else {
    let best = r.idx, bd = 1e18;
    if (full) { for (let i = 0; i < N; i++) { const d = d2(i); if (d < bd) { bd = d; best = i; } } }
    else for (let k = -8; k <= 14; k++) { const i = wrapI(r.idx + k), d = d2(i); if (d < bd) { bd = d; best = i; } }
    r.idx = best;
  }
  setLatLon(r);
  // moving between the upper and lower decks where the roads split and join
  const k = r.idx - LO.a;
  if (r.bk < 0) {
    if (k >= 0 && k <= LO.fork + 2 && Math.abs(Y[LO.start + k] - Y[r.idx]) < 1.2 * SCALE) { const o = LO.offAt(k); if (o > 1 && LO.side * r.lat > o / 2) { r.bk = k; setLatLon(r); } }
  } else {
    const fork = r.bk <= LO.fork + 2 || r.bk >= LO.M - 1 - LO.fork - 2;
    const m = r.idx, latMain = (r.x - P[m].x) * R[m].x + (r.z - P[m].z) * R[m].z;
    if (r.bk >= LO.M - 1 || r.bk <= 0 || (fork && LO.side * latMain < LO.offAt(r.bk) / 2 - .8)) { r.bk = -1; setLatLon(r); }
  }
  return prev;
}
// how far left and right the car can go here; where the roads split, the gap between them is open
function bounds(r) {
  const g = gi(r), half = W[g] / 2 - r.hw;
  let lo = -half, hi = half;
  const k = r.idx - LO.a;
  const S = LO.side;
  if (r.bk < 0 && k >= 0 && k < LO.M) { const o = LO.offAt(k); if (o > .01 && Math.abs(Y[LO.start + k] - Y[r.idx]) < 1.2 * SCALE) { const e = o + LO.width / 2 - r.hw; if (S > 0) hi = Math.max(hi, e); else lo = Math.min(lo, -e); } }
  if (r.bk >= 0) { const o = LO.offAt(r.bk); if (o > .01 && Math.abs(Y[LO.start + r.bk] - Y[r.idx]) < 1.2 * SCALE) { const e = o + W[r.idx] / 2 - r.hw; if (S > 0) lo = Math.min(lo, -e); else hi = Math.max(hi, e); } }
  return [lo, hi];
}
// how high the road is under the car. A curve through the samples rather than straight lines, so it rolls instead of rattling; ramps keep their sharp edge
function groundY(r) {
  // how far along between two samples, measured between the lines straight across the road at each. That runs on smoothly
  // wherever you are across the road, even on the inside of a tight bend, and on the lower deck where samples aren't 2 m apart
  const past = (i) => (r.x - P[i].x) * T[i].x + (r.z - P[i].z) * T[i].z;
  let g = gi(r); for (let k = 0; k < 3 && past(g) < 0; k++) g = nb(g, -1); for (let k = 0; k < 3 && past(nb(g, 1)) > 0; k++) g = nb(g, 1);
  const d0 = past(g), d1 = past(nb(g, 1)), f = d0 - d1 > .01 ? clamp(d0 / (d0 - d1), 0, 1) : 0;
  const a = YP[nb(g, -1)], b = YP[g], c = YP[nb(g, 1)], d = YP[nb(g, 2)];
  if (Math.max(Math.abs(b - a), Math.abs(c - b), Math.abs(d - c)) > .8) return b + (c - b) * f;
  return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}
function slopeAhead(r) {
  const g = gi(r), a = nb(g, 2), b = nb(g, -2);
  return (YP[a] - YP[b]) / (4 * SPACING) * (Math.sin(r.heading) * T[g].x + Math.cos(r.heading) * T[g].z);
}
const massOf = (r) => r.spec.mass * (r.pastie > 0 ? 2.5 : 1) * (r.rocket > 0 ? 4 : 1);
const canPick = (r) => !r.item && r.roll <= 0 && !r.finished && r.lap >= 1 && game.t - (r.itemAt ?? -99) > ITEM_GAP;

// ---------- driving ----------
const TIERS = [.8, 1.7, 2.7], TIER_BOOST = [0, .5, .9, 1.4], TIER_COL = ['#d8d8d8', '#58c8ff', '#ffa02e', '#ff5ad0'], MAX_BUNS = 10;
const SLIDE_AFTER = .22, EASE = .2;      // seconds holding a turn before it slides, and off it before the slide ends
// how far the road turns over the next stretch, in radians: + to the right
function bendAhead(r) {
  const n = Math.round((8 + r.speed * .75) / SPACING), a = r.idx, i = (a + n) % N; return -angDiff(Math.atan2(T[i].x, T[i].z), Math.atan2(T[a].x, T[a].z));
}
function drive(r, dt) {
  const spec = r.spec, racing = game.mode === 'race' || game.mode === 'finished', spun = r.spin > 0, ground = track.grip[gi(r)];
  const steer = spun ? 0 : r.in.steer, brake = !spun && r.in.brake;
  // the wheel takes a moment to turn and comes back quicker than it goes, so taps nudge and holds bite
  const rate = !r.isPlayer ? 16 : steer === 0 ? 13 : steer * r.steerAxis < 0 ? 15 : 6.5;
  r.steerAxis += clamp(steer - r.steerAxis, -rate * dt * .75, rate * dt * .75) + (steer - r.steerAxis) * Math.min(1, dt * rate * .3);
  for (const k of ['boost', 'rocket', 'pastie', 'rain', 'spin', 'safe', 'knock', 'wall', 'hop']) if (r[k] > 0) r[k] -= dt;
  if (r.shield > 0) r.shield -= dt;
  r.spudWait -= dt; r.spudSafe -= dt;

  const fx = Math.sin(r.heading), fz = Math.cos(r.heading), rx = -fz, rz = fx;
  let vf = r.vx * fx + r.vz * fz, vl = r.vx * rx + r.vz * rz;

  // drifting: keep holding a turn through a real bend and the car slides round it until you let go. (Pressing the brake while turning
  // starts one anywhere, for people with a keyboard.) Letting go for a moment only eases it, so you can tap to hold your line
  r.held = r.isPlayer && steer && Math.sign(steer) === Math.sign(r.held || steer) ? (r.held || 0) + steer * dt : steer * dt; r.eased = steer * r.drift > 0 ? 0 : steer ? 1 : r.eased + dt;
  const own = r.isPlayer && !r.remote && !game.auto && !r.drift && Math.abs(r.held) > SLIDE_AFTER && bendAhead(r) * steer > .3;
  const press = brake ? 2 : r.isPlayer ? Math.sign(steer) : 0, fresh = press && press !== r.wasPress; r.wasPress = press;      // in the air, any press is a trick
  if (r.isPlayer && !r.drift && (own || (brake && Math.abs(steer) > .3)) && vf > (own ? 14 : 11) && !r.air && racing && !game.auto && r.wall <= 0) { r.drift = Math.sign(steer); r.byBrake = brake; r.eased = r.slideTime = 0; r.tier = 0; r.hop = .22; }
  if (r.drift && ((r.byBrake ? !brake : r.eased > EASE) || vf < 7 || spun)) {
    if (!spun && vf >= 7 && r.tier && racing) { r.boost = Math.max(r.boost, TIER_BOOST[r.tier] * Math.sqrt(spec.boost)); if (r.isPlayer) SND.miniTurbo(); burst(r, r.tier); }
    r.drift = 0; r.slideTime = 0; r.tier = 0;
  }
  const D = r.drift;
  if (D && !r.air) {
    r.slideTime += dt * (.75 + .5 * Math.max(0, steer * D));      // leaning into it charges faster
    const tier = TIERS.filter(t => r.slideTime > t).length; if (tier > r.tier) { r.tier = tier; if (r.isPlayer) { SND.drift(tier); burst(r, tier); } }
  }

  let top = spec.top * r.skill * (r.topFactor || 1) * (1 + r.buns * .004);
  if (r.rain > 0) top *= .8;
  if (r.draft > .6) top *= 1.05;                      // tucked in behind another car
  if (r.boost > 0) top *= r.shamrock > 0 ? 1.24 : 1.14;
  if (r.rocket > 0) top *= 1.6;

  if (!racing) { vf = 0; vl = 0; }
  else if (!r.air) {
    if (spun) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 12 * dt);
    else if (brake && !D) vf -= Math.min(vf > 0 ? vf : 0, BRAKING * dt);
    else if (!r.in.gas && !D) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (2.5 + Math.abs(vf) * .12) * dt);      // off the pedal: roll to a stop
    else if (vf < top * (D ? .88 : 1)) vf += spec.accel * (r.pull || 1) * (r.draft > .6 ? 1.25 : 1) * Math.max(.12, 1 - vf / top) * 1.25 * dt;
    if ((r.boost > 0 || r.rocket > 0) && (!brake || D) && !spun) vf += (r.rocket > 0 ? 36 : 13) * dt;
    if (vf > top) vf -= (vf - top) * 1.6 * dt;
    const was = vf;
    vf -= G * slopeAhead(r) * .5 * dt;                 // uphill slows you, downhill speeds you up
    if (!r.in.gas && was >= 0 && vf < 0) vf = 0;        // don't roll backwards down a hill
    // tyres: lateral sliding is scrubbed off, but only as fast as the grip allows
    const mu = spec.mu * r.hold * ground * (D ? 1.32 : 1) * (r.knock > 0 ? .5 : 1) * (r.pastie > 0 ? 1.3 : 1) * (r.rain > 0 ? .75 : 1) * (spun ? .6 : 1) * (r.wall > 0 ? .5 : 1);
    vl += clamp(-vl * Math.min(1, 18 * dt), -mu * dt, mu * dt);
    if (Math.abs(vl) > .5) vf -= Math.abs(vl) * (D ? .5 : 1.1) * dt;
  }
  vf = Math.max(vf, -3);

  // steering turns the car; it can't turn much faster than its tyres can follow, though a drift lets the tail swing out a bit more
  const sp = Math.max(0, vf), g0 = gi(r), th0 = Math.atan2(T[g0].x, T[g0].z);
  // how far you turn the wheel is how much of that you ask for, so a tap is a small correction at any speed
  const most = Math.min(turnRate(spec, sp, !!D), spec.mu * r.hold * ground * (r.pastie > 0 ? 1.3 : 1) * (D ? 1.42 : LOCK) / Math.max(1, sp));
  let wT = -(D ? D * .62 + r.steerAxis * .46 : r.steerAxis) * most;
  // against a wall: the nose is led round to run along it, through the steering, so it's a turn and not a jolt. Steering away always wins
  if (r.wall > 0 && !spun) {
    const s = r.wallSide, into = (fx * R[g0].x + fz * R[g0].z) * s, back = fx * T[g0].x + fz * T[g0].z < -.2;
    if (into > -.03) { const lead = clamp(angDiff(back ? th0 + Math.PI : th0, r.heading) * 5, -2.2, 2.2); if (Math.abs(wT) < Math.abs(lead) || wT * lead < 0) wT = lead; }
  }
  if (spun) {      // spinning: come round to face up the road, and don't stop until you do
    const off = angDiff(th0, r.heading); wT = clamp(off * 7, -7, 7);
    if (racing && Math.abs(off) > .2) r.spin = Math.max(r.spin, .05);
  }
  if (r.air && !spun) wT *= .35;
  if (!racing) wT = 0;
  r.w += (wT - r.w) * Math.min(1, dt * (spun ? 22 : r.air ? 2 : r.isPlayer ? 15 : 22));
  r.heading += (r.w + r.yawKick) * dt;
  r.yawKick *= Math.exp(-dt * 7);
  r.vx = fx * vf + rx * vl; r.vz = fz * vf + rz * vl;
  r.speed = sp; r.vl = vl;
  r.sliding = D ? .8 : clamp((Math.abs(vl) - 1.5) / 6, 0, 1);
  r.x += r.vx * dt; r.z += r.vz * dt;

  // the edges of the road: slide along them. The speed going into the wall is lost, and the nose comes round smoothly to follow it
  const prev = updateIdx(r, false);
  const g = gi(r), [lo, hi] = bounds(r);
  if (r.lat > hi || r.lat < lo) {
    const s = r.lat > hi ? 1 : -1, over = s > 0 ? r.lat - hi : lo - r.lat, Rv = R[g], tx = T[g].x, tz = T[g].z;
    r.x -= Rv.x * s * over; r.z -= Rv.z * s * over; r.lat -= s * over;
    const hit = (r.vx * Rv.x + r.vz * Rv.z) * s, first = r.wall <= 0;
    if (hit > 0) {
      const back = hit * (hit > 8 ? 1.14 : 1); r.vx -= Rv.x * s * back; r.vz -= Rv.z * s * back;
      // hitting a wall costs you: some speed for the hit, and a steady drag for as long as you lean on it
      const vt = r.vx * tx + r.vz * tz, drag = 7 + Math.max(0, Math.abs(vt) - 9) * 1.5,
        lose = (first ? Math.min(.3, hit * .02) : 0) * vt + Math.sign(vt) * Math.min(Math.abs(vt), drag * dt);
      r.vx -= tx * lose; r.vz -= tz * lose;
      if (first && hit > 2.5) {
        if (r.isPlayer) { SND.bump(Math.min(.9, hit / 16)); shake(Math.min(.16, hit * .009)); }
        sparks(r.x + Rv.x * s * r.hw, r.y + .5, r.z + Rv.z * s * r.hw, Math.min(16, 4 + hit | 0), '#ffd36a', 5, r.vx * .5, r.vz * .5);
      }
      if (hit > 14) { r.drift = 0; r.slideTime = r.tier = 0; }
      r.wall = .14; r.wallSide = s;
    }
  }
  // height: hug the road over dips and crests, and only fly off a ramp
  const gy = groundY(r);
  if (!r.air) {
    const need = (gy - r.y) / dt;
    if (r.vy - need > 3 && r.speed > 10 && r.bk < 0 && track.ramps.some(q => { const d = (r.idx - q.i + N) % N; return d >= q.len - 2 && d < q.len + 4; })) { r.air = true; r.airT = 0; r.trick = 0; r.vy = Math.max(r.vy, 0) * 1.05 - G * dt; r.y += r.vy * dt; if (r.isBot && Math.random() < .3 + .2 * game.level) r.trick = .01; }
    else { r.vy += (clamp(need, -30, 30) - r.vy) * Math.min(1, dt * 40); if (Math.abs(gy - r.y) > .12) r.step += r.y - gy; r.y = gy; }
  } else {
    r.vy -= G * dt; r.y += r.vy * dt; r.airT += dt;
    if (r.isPlayer && fresh && r.airT > .06 && !r.trick && racing) { r.trick = .01; r.trickDir = r.steerAxis < -.2 ? -1 : 1; SND.trick(); }
    if (r.trick) r.trick += dt;
    if (r.y <= gy) {
      if (r.isPlayer && r.vy < -5) SND.land(); r.squash = Math.min(1, -r.vy / 10); r.y = gy; r.air = false; r.vy = 0; if (r.speed > 8) for (let k = 0; k < 8; k++) dust(r, k % 2 ? 1 : -1, 1.4);
      if (r.trick > .22) { r.boost = Math.max(r.boost, .5); if (r.isPlayer) { SND.boost(); flash('Quare trick!', .9); } } r.trick = 0;
    }
  }

  // laps
  if (r.idx > N * .4 && r.idx < N * .6) r.half = true;
  if (prev > N * .8 && r.idx < N * .2 && r.half) crossLine(r);
  else if (prev < N * .2 && r.idx > N * .8 && r.lap > 0) { r.lap--; r.half = true; }

  // boost pads
  track.pads.forEach((p, n) => {
    const onB = p.i >= LO.start;
    if (onB !== (r.bk >= 0)) return;
    const d = onB ? r.bk - (p.i - LO.start) : ((r.idx - p.i + N + N / 2) % N) - N / 2;
    if (Math.abs(d) <= 1 && Math.abs(r.lat - p.lat) < 2.8 && !r.air) {
      if (r.lastPad !== n) { r.boost = Math.max(r.boost, .8 * spec.boost); if (r.isPlayer) SND.boost(); r.lastPad = n; }
    } else if (r.lastPad === n && Math.abs(d) > 6) r.lastPad = -1;
  });

  if (racing) {
    const fwd = fx * T[g].x + fz * T[g].z;
    r.wrong = fwd < -.25 && r.speed > 2 && !spun ? r.wrong + dt : 0;
    r.stuck = r.speed < 1.5 && r.in.gas && game.mode === 'race' && !r.finished && !spun ? r.stuck + dt : 0;
    if (r.stuck > 3 || r.wrong > (r.isPlayer ? 6 : 1.5)) rescue(r);
  }
}
function rescue(r) {
  r.rescues = (r.rescues || 0) + 1;
  const g = gi(r);
  r.x = P[g].x; r.z = P[g].z; r.heading = Math.atan2(T[g].x, T[g].z); r.vx = Math.sin(r.heading) * 4; r.vz = Math.cos(r.heading) * 4;
  r.twirl = null; r.w = r.yawKick = r.drift = r.slideTime = r.tier = 0; r.stuck = 0; r.wrong = 0; r.spin = 0;
  updateIdx(r, false); r.y = groundY(r); r.air = false;
}
function crossLine(r) {
  r.half = false; r.takeLower = Math.random() < .5;
  if (r.lap >= 1) r.lapTimes.push(game.t - r.lapStart);
  r.lapStart = game.t; r.lap++; r.spuds = SPUDS;
  if (game.kind === 'trial') { if (r.isPlayer) trialLap(r); return; }
  if (r.lap > LAPS && !r.finished) {
    r.finished = true; r.finishTime = game.t; game.finishOrder.push(r);
    if (r.isPlayer && game.online) { NET.send({ t: 'finish' }); onlineFinished(); }
    else if (r.isBot && game.online) NET.send({ t: 'finish', id: r.netId });
    else if (r.isPlayer) playerFinished();
  } else if (r.isPlayer && r.lap > 1) {
    SND.lap(); flash(r.lap === LAPS ? 'Final lap!' : 'Lap ' + r.lap, 1.6); if (r.lap === LAPS) SND.playTune(track.id, true);
  }
}

// ---------- crashes between cars: each car is a capsule its own length and width ----------
function segClosest(ax, az, bx, bz, cx, cz, dx, dz) {
  // closest points between segments AB and CD
  const ux = bx - ax, uz = bz - az, vx = dx - cx, vz = dz - cz, wx = ax - cx, wz = az - cz;
  const a = ux * ux + uz * uz, b = ux * vx + uz * vz, c = vx * vx + vz * vz, d = ux * wx + uz * wz, e = vx * wx + vz * wz;
  const D = a * c - b * b;
  let s = D > 1e-6 ? clamp((b * e - c * d) / D, 0, 1) : 0;
  let t = c > 1e-6 ? (b * s + e) / c : 0;
  if (t < 0) { t = 0; s = clamp(-d / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - d) / a, 0, 1); }
  return [ax + ux * s, az + uz * s, cx + vx * t, cz + vz * t];
}
function capsule(r) { const fx = Math.sin(r.heading), fz = Math.cos(r.heading), h = r.model.length / 2 - r.hw; return [r.x - fx * h, r.z - fz * h, r.x + fx * h, r.z + fz * h]; }
function collide() {
  const rs = game.racers;
  for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
    const A = rs[a], B = rs[b];
    if (A.remote && B.remote) continue;
    if (Math.abs(A.y - B.y) > 1.6 || Math.abs(A.x - B.x) > 7 || Math.abs(A.z - B.z) > 7) continue;
    const ca = capsule(A), cb = capsule(B);
    const [px, pz, qx, qz] = segClosest(...ca, ...cb);
    let nx = qx - px, nz = qz - pz, d = Math.hypot(nx, nz);
    const min = A.hw + B.hw;
    if (d >= min) continue;
    if (d < 1e-4) { nx = B.x - A.x; nz = B.z - A.z; d = Math.hypot(nx, nz) || 1; }
    nx /= d; nz /= d;
    const ma = massOf(A), mb = massOf(B), over = (min - d) * .4;
    const sa = B.remote ? 1 : mb / (ma + mb), sb = A.remote ? 1 : ma / (ma + mb);
    if (!A.remote) { A.x -= nx * over * sa; A.z -= nz * over * sa; }
    if (!B.remote) { B.x += nx * over * sb; B.z += nz * over * sb; }
    // contact point and how fast the two cars are closing there, spin included
    const cx = (px + qx) / 2, cz = (pz + qz) / 2;
    const rax = cx - A.x, raz = cz - A.z, rbx = cx - B.x, rbz = cz - B.z;
    const wa = A.w + A.yawKick, wb = B.w + B.yawKick;
    const vax = A.vx + wa * raz, vaz = A.vz - wa * rax, vbx = B.vx + wb * rbz, vbz = B.vz - wb * rbx;
    const vrel = (vbx - vax) * nx + (vbz - vaz) * nz;
    if (vrel >= 0) continue;
    const Ia = ma * (A.model.length ** 2 + 4 * A.hw ** 2) / 12, Ib = mb * (B.model.length ** 2 + 4 * B.hw ** 2) / 12;
    const ta = nx * raz - nz * rax, tb = nx * rbz - nz * rbx;
    const j = -(1 + .12) * vrel / (1 / ma + 1 / mb + ta * ta / Ia + tb * tb / Ib);
    if (!A.remote) { A.vx -= j / ma * nx; A.vz -= j / ma * nz; A.yawKick -= clamp(j * ta / Ia, -1.1, 1.1) * .4; }
    if (!B.remote) { B.vx += j / mb * nx; B.vz += j / mb * nz; B.yawKick += clamp(j * tb / Ib, -1.1, 1.1) * .4; }
    const kn = Math.min(.3, j * .03);
    A.knock = Math.max(A.knock, kn * mb / (ma + mb) * 2); B.knock = Math.max(B.knock, kn * ma / (ma + mb) * 2);
    if (A.rocket > 0 && B.rocket <= 0) spinOut(B, 'rocket');
    if (B.rocket > 0 && A.rocket <= 0) spinOut(A, 'rocket');
    game.hits = (game.hits || 0) + 1;
    if ((A.isPlayer || B.isPlayer) && -vrel > 1.5) { SND.bump(Math.min(.8, -vrel / 14)); shake(Math.min(.14, -vrel * .01)); }
    if (-vrel > 3) sparks(cx, (A.y + B.y) / 2 + .6, cz, 10, '#fff2a8');
  }
}

// ---------- the other drivers ----------
// a point some way ahead, on whichever deck this driver is heading for
function aheadSample(r, n) {
  if (r.bk >= 0) { const k = r.bk + n; return k < LO.M ? LO.start + k : wrapI(LO.a + k); }
  const i = wrapI(r.idx + n), k = i - LO.a, mine = r.idx - LO.a;
  if (r.takeLower && k >= 0 && k < LO.M && mine >= -60 && mine <= LO.fork) return LO.start + k;
  return i;
}
function aiDrive(r, dt) {
  const ahead = Math.round((11 + r.speed * .6) / SPACING), j = aheadSample(r, ahead);
  const lowerRoad = onLower(j), mine = r.idx - LO.a;
  let lat = lowerRoad ? Math.sin(j * .05 + r.seed) * 1.2 : Math.sin(j * .021 + r.seed) * W[j] * .2;
  if (r.bk < 0 && mine >= -45 && mine < 0) lat = (r.takeLower ? W[j] / 2 - r.hw - 1.4 : -2) * LO.side;   // line up for the deck you want
  lat += r.avoid;
  r.avoid *= Math.exp(-dt * .8);
  for (const o of game.racers) {
    if (o === r || Math.abs(o.y - r.y) > 1.6) continue;
    const d = ((o.idx - r.idx + N + N / 2) % N) - N / 2;
    if (d > 0 && d < 8 && Math.abs(o.lat - r.lat) < 2.6) r.avoid += (o.lat > r.lat ? -1 : 1) * 6 * dt;
  }
  // steer round spilt pints
  for (const s of game.spills) { const dx = s.x - r.x, dz = s.z - r.z, dd = Math.hypot(dx, dz); if (dd < 22 && dd > 2 && (dx * Math.sin(r.heading) + dz * Math.cos(r.heading)) > 0) { const side = (dx * R[gi(r)].x + dz * R[gi(r)].z); r.avoid += (side > 0 ? -1 : 1) * 5 * dt; } }
  r.avoid = clamp(r.avoid, -4, 4);
  lat = clamp(lat, -W[j] / 2 + r.hw + 1.2, W[j] / 2 - r.hw - 1.2);
  const tx = P[j].x + R[j].x * lat, tz = P[j].z + R[j].z * lat;
  const want = Math.atan2(tx - r.x, tz - r.z);
  r.in.steer = clamp(-angDiff(want, r.heading) * 3.4 - r.w * .25, -1, 1);
  const kk = clamp(mine + 3, 0, LO.M - 1);
  const v = (r.bk >= 0 || (lowerRoad && mine > -30) ? VMAXL[r.key][kk] : VMAX[r.key][wrapI(r.idx + 3)]) * (r.isBot ? Math.sqrt(r.hold) * Math.min(1.02, r.skill * (r.topFactor || 1) + .03) : 1);
  r.in.brake = r.speed > v + 1.2 && r.rocket <= 0; r.in.gas = true;
  if (r.isPlayer) return;
  // keep the race close: ease off when well in front of the people playing, push on when well behind
  const people = game.racers.filter(o => !o.isBot && !o.finished);
  if (people.length) {
    const q = RIVALS[game.level], them = people.reduce((t, o) => t + progress(o), 0) / people.length, late = clamp(them / N - LAPS, 0, 1);
    const gap = (progress(r) - them) * SPACING - q.spots[r.place] + late * q.home + Math.sin(game.t * .23 + r.seed * 2) * 9;      // they come and go a bit, so places keep changing
    const back = clamp((-gap - 4) / 60, 0, 1);
    r.topFactor = 1 - clamp((gap - 4) / 70, 0, 1) * q.ease + back * q.push; r.pull = 1 + back * .35; r.hold = (q.corner * (1 + back * .06)) ** 2;
  }
  r.look = Math.abs(r.w) * r.speed > 12 && !r.air && r.spin <= 0 ? -Math.sign(r.w) : 0;      // sliding round the bends, as you do
  if (game.mode !== 'race' && game.mode !== 'finished') return;
  aiItem(r, dt);
  // now and then, a spud for whoever's in front (never at you on the easy level)
  if (r.spuds > 0 && r.spudWait <= 0 && r.lap >= 1 && Math.random() < dt * [.04, .1, .16][game.level]) { const o = spudTarget(r); if (o && (o.isBot || (game.level > 0 && Math.random() < .5))) fireSpud(r); }
}
// when a computer driver uses what it's holding: a boost on a straight, a spill with someone behind, the cannon with someone to hit
function aiItem(r, dt) {
  if (!r.item) return;
  r.itemWait -= dt; if (r.itemWait > 0) return;
  const late = r.itemWait < -9;
  let go = late;
  if (r.item === 'shamrock') go ||= r.bk < 0 && VMAX[r.key][wrapI(r.idx + 6)] > 24 && VMAX[r.key][wrapI(r.idx + 16)] > 22;
  else if (r.item === 'pint') go ||= game.racers.some(o => { const d = (progress(r) - progress(o)) * SPACING; return o !== r && d > 5 && d < 28; });
  else { const rk = ranked(), o = rk[rk.indexOf(r) - 1]; if (o && !o.isBot && game.t - (game.megAt ?? -99) < [40, 16, 10][game.level]) return; go = !!o || late; if (go && o && !o.isBot) game.megAt = game.t; }      // not at the same person again and again
  if (go) spendItem(r);
}
// slipstream: sit close behind another car and it pulls you along
function updateDraft(r, dt) {
  let on = false;
  if (r.speed > 13 && !r.air && r.spin <= 0) {
    const fx = Math.sin(r.heading), fz = Math.cos(r.heading);
    for (const o of game.racers) {
      if (o === r || Math.abs(o.y - r.y) > 1.6 || o.speed < 10) continue;
      const dx = o.x - r.x, dz = o.z - r.z, a = dx * fx + dz * fz;
      if (a > 3 && a < 17 && Math.abs(dx * -fz + dz * fx) < 1.7) { on = true; break; }
    }
  }
  r.draft = clamp(r.draft + (on ? dt : -dt * 1.6), 0, 1.1);
}
const progress = (r) => r.finished ? 1e9 - r.finishTime : r.lap * N + r.idx;
const ranked = () => [...game.racers].sort((a, b) => progress(b) - progress(a));

// ---------- power-ups ----------
function setupBoxes() {
  for (const b of game.boxes) scene.remove(b.mesh);
  game.boxes = [];
  const row = (g, lats) => { for (const lat of lats) { const mesh = makeBoxMesh(); scene.add(mesh); game.boxes.push({ g, lat, mesh, x: P[g].x + R[g].x * lat, z: P[g].z + R[g].z * lat, y: Y[g] + 1.3, active: true, t: 0, ph: Math.random() * 6 }); } };
  for (const { g, lat } of track.boxes) row(g, [lat]);
  setupBuns();
}
// ---------- wee buns: a little more top speed for each one you're carrying ----------
const bunGeo = (() => {
  const parts = [[new THREE.SphereGeometry(.42, 14, 8).scale(1, .62, 1), '#c98238'], [new THREE.SphereGeometry(.4, 14, 6, 0, 7, 0, 1.35).scale(1.02, .72, 1.02).translate(0, .06, 0), '#ffd9ec'], [new THREE.SphereGeometry(.12, 8, 6).translate(0, .4, 0), '#ff2f45']], pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [q, k] of parts) { const g = q.toNonIndexed(); c.set(k); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b); }
  const g = new THREE.BufferGeometry(); for (const [n, a] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); return g;
})();
let bunMesh = null; const bunObj = new THREE.Object3D();
function setupBuns() {
  if (bunMesh) { scene.remove(bunMesh); bunMesh.dispose(); }
  game.buns = track.buns.map(({ g, lat }) => ({ x: P[g].x + R[g].x * lat, z: P[g].z + R[g].z * lat, y: Y[g] + .85, t: 0 }));
  bunMesh = new THREE.InstancedMesh(bunGeo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#4a2c14' }), game.buns.length); bunMesh.frustumCulled = false; bunMesh.castShadow = true; scene.add(bunMesh);
}
function updateBuns(dt) {
  game.buns.forEach((b, k) => {
    if (b.t > 0) b.t -= dt;
    else for (const r of game.racers) {
      if (r.remote || Math.abs(r.x - b.x) > 3 || Math.abs(r.z - b.z) > 3 || Math.abs(r.y + .9 - b.y) > 1.6 || Math.hypot(r.x - b.x, r.z - b.z) > 1.15 + r.hw) continue;
      b.t = 7; r.buns = Math.min(MAX_BUNS, r.buns + 1);
      if (r.isPlayer) { SND.bun(r.buns); sparks(b.x, b.y, b.z, 7, '#ffd27a', 3, r.vx * .8, r.vz * .8); } break;
    }
    bunObj.position.set(b.x, b.y + Math.sin(game.t * 3 + k * .5) * .12, b.z); bunObj.rotation.set(.25, game.t * 2.4 + k * .4, 0); bunObj.scale.setScalar(b.t > 0 ? Math.max(0, .4 - b.t) * 2.5 : 1.15); bunObj.updateMatrix(); bunMesh.setMatrixAt(k, bunObj.matrix);
  });
  if (bunMesh) bunMesh.instanceMatrix.needsUpdate = true;
}
function updateBoxes(dt) {
  const me = game.player, spent = !canPick(me) && me.lap >= 1;   // holding one, or only just had one: hide the rest
  for (const b of game.boxes) {
    if (!b.active) { b.t -= dt; if (b.t <= 0) b.active = true; }
    b.mesh.visible = b.active && !spent;
    b.ph += dt; b.mesh.position.set(b.x, b.y + Math.sin(b.ph * 2.4) * .25, b.z); b.mesh.rotation.set(.4, b.ph * 1.6, .2);
    if (!b.active) continue;
    if (game.online) {
      b.pending = (b.pending || 0) - dt;
      for (const r of game.racers) if (!r.remote && b.pending <= 0 && canPick(r) && Math.abs(r.y + 1 - b.y) < 1.8 && Math.hypot(r.x - b.x, r.z - b.z) < 1.6 + r.hw) {
        b.pending = .8; NET.send({ t: 'box', b: game.boxes.indexOf(b), id: r.netId });
      }
      continue;
    }
    for (const r of game.racers) {
      if (Math.abs(r.y + 1 - b.y) > 1.8 || Math.hypot(r.x - b.x, r.z - b.z) > 1.6 + r.hw) continue;
      if (!canPick(r)) continue;
      b.active = false; b.t = 3; r.itemAt = game.t;
      sparks(b.x, b.y, b.z, 14, '#f2c230', 6);
      {
        const rk = ranked(), frac = rk.indexOf(r) / Math.max(1, rk.length - 1);
        r.roll = .9; r.rollItem = pickItem(frac);
        if (r.isPlayer) SND.itemGet();
      }
      break;
    }
  }
}
function updateItems(dt) {
  for (const r of game.racers) {
    if (r.roll > 0) {
      r.roll -= dt;
      if (r.isPlayer) { r.rollShow = (r.rollShow || 0) - dt; if (r.rollShow <= 0) { r.rollShow = .08; showItemIcon(ITEM_KEYS[Math.floor(Math.random() * ITEM_KEYS.length)], true); SND.rollTick(); } }
      if (r.roll <= 0) {
        r.item = r.rollItem; r.rollItem = null; r.itemWait = .4 + Math.random() * 1.8;
        if (r.isPlayer) { showItemIcon(r.item, false); announce(ITEMS[r.item].name, ITEMS[r.item].what); SND.itemReady(); if (r.finished) spendItem(r); }
      }
    }
  }
  // spilt pints
  for (let k = game.spills.length - 1; k >= 0; k--) {
    const s = game.spills[k]; s.life -= dt; s.arm -= dt;
    let gone = s.life <= 0;
    for (const r of game.racers) {
      if (r.remote || gone || (r === s.owner && s.arm > 0) || r.air || Math.abs(r.y - s.y) > 1.5) continue;
      if (Math.hypot(r.x - s.x, r.z - s.z) < 2.1 + r.hw * .5) { if (spinOut(r, 'pint')) { SND.splash(); } gone = true; if (game.online) NET.send({ t: 'fx', k: 'spillGone', id: s.id }); }
    }
    if (gone) { scene.remove(s.mesh); game.spills.splice(k, 1); }
  }
  // Roaring Meg's cannonballs
  for (let k = game.balls.length - 1; k >= 0; k--) {
    const b = game.balls[k]; b.life -= dt; b.t += dt;
    let gone = b.life <= 0;
    const tgt = b.target;
    if (tgt && !tgt.finished) {
      const tx = tgt.x + tgt.vx * .15, ty = tgt.y + 1, tz = tgt.z + tgt.vz * .15;
      const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, d = Math.hypot(dx, dy, dz);
      const sp = 52 * dt; b.x += dx / d * Math.min(sp, d); b.y += dy / d * Math.min(sp, d); b.z += dz / d * Math.min(sp, d);
      if (d < 2) {
        if (!tgt.remote) { if (spinOut(tgt, 'meg')) SND.bump(1); if (game.online) NET.send({ t: 'fx', k: 'megHit', id: b.id }); }
        sparks(b.x, b.y, b.z, 20, '#ffb02e', 7); gone = true;
      }
    } else { b.x += b.dx * 52 * dt; b.z += b.dz * 52 * dt; b.y -= 4 * dt; }
    b.mesh.position.set(b.x, b.y + Math.sin(Math.min(1, b.t / .8) * Math.PI) * 2, b.z);
    if (Math.random() < .6) sparks(b.x, b.y + .3, b.z, 1, '#bbbbbb', 1);
    if (gone) { scene.remove(b.mesh); game.balls.splice(k, 1); }
  }
  // clouds, shields and the pastie glow
  for (const r of game.racers) {
    const m = r.model;
    if (r.rain > 0) {
      if (!m.cloud) { m.cloud = makeCloud(); scene.add(m.cloud); }
      m.cloud.visible = true; m.cloud.position.set(r.x, r.y + 5.5, r.z);
      const rp = m.cloud.userData.rain.geometry.attributes.position; for (let i = 0; i < rp.count; i += 2) { let y = rp.getY(i) - dt * 14; if (y < -4.5) y = 0; rp.setY(i, y); rp.setY(i + 1, y - .6); } rp.needsUpdate = true;
    } else if (m.cloud) m.cloud.visible = false;
    if (r.shield > 0) { if (!m.shieldMesh) { m.shieldMesh = makeShield(); m.group.add(m.shieldMesh); m.shieldMesh.position.y = .9; } m.shieldMesh.visible = true; m.shieldMesh.scale.setScalar(1 + Math.sin(game.t * 6) * .04); }
    else if (m.shieldMesh) m.shieldMesh.visible = false;
    const big = r.pastie > 0 ? 1.15 : 1; m.group.scale.setScalar(m.group.scale.x + (big - m.group.scale.x) * Math.min(1, dt * 6));
    if (r.rocket > 0) { const fx = Math.sin(r.heading), fz = Math.cos(r.heading); sparks(r.x - fx * r.model.length * .55, r.y + .6, r.z - fz * r.model.length * .55, 3, ['#ff4b4b', '#ffd84a', '#4bb8ff', '#ff8ad1', '#7cff6b'][Math.floor(Math.random() * 5)], 6); if (r.isPlayer && Math.random() < .08) SND.crackle(); }
    if (r.shamrock > 0) { r.shamrock = r.boost > 0 ? r.shamrock - dt : 0; sparks(r.x, r.y + 1, r.z, 1, '#3fdc6a', 3); }
  }
}
// use what you're holding
function spendItem(r) {
  if (!r.item || r.spin > 0 || !(game.mode === 'race' || (r.isBot && game.mode === 'finished'))) return false;
  const key = r.item; r.item = null;
  if (r.isPlayer) showItemIcon(null);
  useItem(r, key); return true;
}
function useItem(r, key) {
  const fx = Math.sin(r.heading), fz = Math.cos(r.heading);
  (game.log ||= []).push(['item', r.key, key, +game.t.toFixed(1)]);
  switch (key) {
    case 'shamrock': r.boost = Math.max(r.boost, 2 * r.spec.boost); r.shamrock = r.boost; if (r.isPlayer) SND.boost(); break;
    case 'pint': {
      const mesh = makeSpill(), x = r.x - fx * (r.model.length / 2 + 2.6), z = r.z - fz * (r.model.length / 2 + 2.6);
      mesh.position.set(x, r.y, z); mesh.rotation.y = Math.random() * 6; scene.add(mesh);
      const id = (r.netId || 0) + '-' + (game.fxSeq = (game.fxSeq || 0) + 1);
      game.spills.push({ x, z, y: r.y, mesh, owner: r, life: 40, arm: 1.5, id });
      if (game.online) NET.send({ t: 'fx', k: 'spill', by: r.netId, id, x: +x.toFixed(2), z: +z.toFixed(2), y: +r.y.toFixed(2), ry: mesh.rotation.y });
      if (r.isPlayer) SND.glug();
      break;
    }
    case 'meg': {
      const rk = ranked(), i = rk.indexOf(r), target = i > 0 ? rk[i - 1] : null;
      const mesh = makeCannonball(); scene.add(mesh);
      const id = (r.netId || 0) + '-' + (game.fxSeq = (game.fxSeq || 0) + 1), tg = target && !target.finished ? target : null;
      game.balls.push({ x: r.x + fx * 3, y: r.y + 1.2, z: r.z + fz * 3, dx: fx, dz: fz, target: tg, mesh, life: 5, t: 0, id });
      if (game.online) NET.send({ t: 'fx', k: 'meg', by: r.netId, id, target: tg ? tg.netId : 0, x: +(r.x + fx * 3).toFixed(2), y: +(r.y + 1.2).toFixed(2), z: +(r.z + fz * 3).toFixed(2), dx: +fx.toFixed(3), dz: +fz.toFixed(3) });
      SND.boom(r.isPlayer ? 8 : camera.position.distanceTo(r.model.group.position));
      if (tg?.isPlayer) incoming();
      sparks(r.x + fx * 3, r.y + 1.2, r.z + fz * 3, 12, '#dddddd', 3);
      break;
    }
  }
}
// ---------- the spud gun: a couple of shots a lap, straight ahead, curving on to a car you've lined up ----------
function spudTarget(r) {
  let best = null, bd = 55;
  for (const o of game.racers) {
    if (o === r || o.finished || Math.abs(o.y - r.y) > 5) continue;
    const dx = o.x - r.x, dz = o.z - r.z, d = Math.hypot(dx, dz);
    if (d < bd && Math.abs(angDiff(Math.atan2(dx, dz), r.heading)) < .12 + 1.5 / Math.max(6, d)) { best = o; bd = d; }
  }
  return best;
}
function addSpud(s) { s.mesh = makeSpud(); s.mesh.position.set(s.x, s.y, s.z); scene.add(s.mesh); s.life = 1.1; game.spuds.push(s); }
function fireSpud(r) {
  if (game.kind === 'trial' || !(game.mode === 'race' || (r.isBot && game.mode === 'finished')) || r.finished || r.spin > 0 || r.spudWait > 0) return;
  if (r.spuds <= 0) { if (r.isPlayer) SND.empty(); return; }
  r.spuds--; r.spudWait = .35;
  const fx = Math.sin(r.heading), fz = Math.cos(r.heading), nose = r.model.length / 2 + .3, target = spudTarget(r);
  const id = (r.netId || 0) + '-p' + (game.fxSeq = (game.fxSeq || 0) + 1), f = (v) => +v.toFixed(3);
  const s = { id, x: f(r.x + fx * nose), y: f(r.y + 1), z: f(r.z + fz * nose), h: f(r.heading), up: f(r.air ? 0 : slopeAhead(r)), v: f(48 + r.speed) };
  addSpud({ ...s, owner: r, target });
  if (game.online) NET.send({ t: 'fx', k: 'spud', by: r.netId, ...s, target: target ? target.netId : 0 });
  sparks(s.x, s.y, s.z, 8, '#e8dcc0', 4); if (r.isPlayer) SND.spudFire();
}
function endSpud(s) { sparks(s.x, s.y, s.z, 14, '#e6cf96', 6); scene.remove(s.mesh); s.gone = true; if (camera.position.distanceTo(s.mesh.position) < 60) SND.spudHit(); }
function updateSpuds(dt) {
  for (const s of game.spuds) {
    s.life -= dt; const steps = Math.max(1, Math.ceil(s.v * dt)), h = dt / steps;
    for (let k = 0; k < steps && !s.gone; k++) {
      const o = s.target;
      if (o && !o.finished) {
        const dx = o.x - s.x, dz = o.z - s.z, d = Math.hypot(dx, dz) || 1;
        s.h += clamp(angDiff(Math.atan2(dx, dz), s.h), -3.5 * h, 3.5 * h); s.up += ((o.y + .8 - s.y) / d - s.up) * Math.min(1, 12 * h);
      }
      s.x += Math.sin(s.h) * s.v * h; s.z += Math.cos(s.h) * s.v * h; s.y += s.up * s.v * h;
      for (const r of game.racers) {
        if (r === s.owner || Math.abs(r.y + .8 - s.y) > 1.6) continue;
        const [ax, az, bx, bz] = capsule(r), ux = bx - ax, uz = bz - az, f = clamp(((s.x - ax) * ux + (s.z - az) * uz) / (ux * ux + uz * uz), 0, 1);
        if (Math.hypot(s.x - ax - ux * f, s.z - az - uz * f) > r.hw + .5) continue;
        if (r.remote) { if (!s.seen) { s.seen = true; sparks(s.x, s.y, s.z, 6, '#e6cf96', 4); } continue; }      // their phone decides
        if (r.spudSafe <= 0 && spinOut(r, 'spud')) r.spudSafe = 4;
        if (game.online) NET.send({ t: 'fx', k: 'spudHit', id: s.id });
        endSpud(s); break;
      }
    }
    if (s.gone) continue;
    if (s.life <= 0 || s.y < track.groundHeight(s.x, s.z)) { endSpud(s); continue; }
    s.mesh.position.set(s.x, s.y, s.z); s.mesh.rotation.x += dt * 14; s.mesh.rotation.y = s.h;
  }
  game.spuds = game.spuds.filter(s => !s.gone);
}

// ---------- the marching band ----------
let bowled = 0, bowledT = 0;
function updateBand(dt) {
  if (!band || game.kind === 'trial') { SND.bandTick(0, false); return; }
  const cars = game.racers.map(r => ({ x: r.x, y: r.y, z: r.z, vx: r.vx, vz: r.vz, hw: r.hw, isPlayer: r.isPlayer, ends: capsule(r) }));
  const near = clamp(1 - (camera.position.distanceTo(band.pos) - 12) / 75, 0, 1);
  band.update(game.t, dt, cars, (k) => {
    const r = game.racers[k]; if (r.remote) return;
    if (r.speed > 9) { r.vx *= .96; r.vz *= .96; }            // each one takes a little speed off you
    if (r.isPlayer) SND.bump(.35);
  }, (mine) => { if (band.sheep) SND.baa(near); else SND.bandFall(near); if (mine) { bowled++; bowledT = .8; } });
  if (bowledT > 0 && (bowledT -= dt) <= 0) { if (bowled >= band.men.length * .7) { flash('Strike!', 1.4); SND.fanfare(); } else if (bowled >= 3) flash(bowled + ' down!', 1.2); bowled = 0; }
  SND.bandTick(near * near, band.playing);
}
function resetBand() { band?.reset(); band?.show(game.kind !== 'trial'); bowled = bowledT = 0; }
// one whole turn, drawn on top of the driving: underneath, the car is brought round to point up the road, so that's how you always come out
function twirl(r, secs) { r.twirl = { t: 0, secs, dir: Math.random() < .5 ? -1 : 1 }; }
function spinOut(r, cause) {
  if (r.rocket > 0 || r.spin > 0 || r.safe > 0) return false;
  if (r.shield > 0) { r.shield = 0; if (r.isPlayer) { SND.shieldPop(); flash('Shield saved you!', 1.2); } return false; }
  (game.log ||= []).push(['spin', r.key, cause, +game.t.toFixed(1)]);
  const k = cause === 'spud' ? .82 : .6;
  r.spin = cause === 'spud' ? .4 : .85; r.yawKick = 0; r.safe = r.isBot ? 3 : 14; twirl(r, cause === 'spud' ? .55 : .85); r.vx *= k; r.vz *= k; r.slideTime = r.drift = r.tier = 0;
  if (r.buns) { sparks(r.x, r.y + 1, r.z, r.buns * 2, '#ffb0d8', 7); r.buns = Math.max(0, r.buns - 3); }
  if (r.isPlayer) { SND.spin(); shake(.35); flash({ pint: 'Slipped on the black stuff!', meg: 'Hit by Roaring Meg!', rocket: 'Rocketed!', spud: 'Spudded!' }[cause] || 'Spun out!', 1.6); }
  return true;
}

// ---------- particles and skid marks ----------
const glows = makeParticles(scene, 900, true), smokes = makeParticles(scene, 500, false);
const rnd = (k) => (Math.random() - .5) * k;
function sparks(x, y, z, n, c, spread = 4, vx = 0, vz = 0) { for (let k = 0; k < n; k++) glows.add(x, y, z, vx + rnd(spread), Math.random() * spread * .8 + 1, vz + rnd(spread), { c, s: .14 + Math.random() * .2, l: .3 + Math.random() * .35, w: 14 }); }
// what comes off the wheels: tyre smoke, or sand and snow where there is some
function dust(r, s, k = 1) {
  const sand = track.surf[gi(r)] === 'sand', back = r.model.length * .4, fx = Math.sin(r.heading), fz = Math.cos(r.heading);
  smokes.add(r.x - fx * back - fz * s * r.hw * .8, r.y + .2, r.z - fz * back + fx * s * r.hw * .8, r.vx * .25 + rnd(2 * k), .6 + Math.random() * k, r.vz * .25 + rnd(2 * k), { c: moods.key === 'christmas' ? '#ffffff' : sand ? '#e6cf9a' : '#dcdcdc', a: sand ? .6 : .34, s: .55, g: 2.6 * k, l: .5 + Math.random() * .4 });
}
function burst(r, tier) { const back = r.model.length * .5, fx = Math.sin(r.heading), fz = Math.cos(r.heading); for (const s of [-1, 1]) sparks(r.x - fx * back - fz * s * r.hw, r.y + .3, r.z - fz * back + fx * s * r.hw, 9, TIER_COL[tier], 5, r.vx * .7, r.vz * .7); }
function updateParticles(dt) { const px = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); glows.update(dt, px); smokes.update(dt, px); }
const SKMAX = 700;
const skids = new THREE.InstancedMesh(new THREE.PlaneGeometry(.3, 1.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1a1a1a', transparent: true, opacity: .4, depthWrite: false }), SKMAX);
skids.renderOrder = 2; skids.frustumCulled = false; scene.add(skids);
let skNext = 0; const skObj = new THREE.Object3D();
function clearSkids() { for (let i = 0; i < SKMAX; i++) { skObj.position.set(0, -999, 0); skObj.updateMatrix(); skids.setMatrixAt(i, skObj.matrix); } skids.instanceMatrix.needsUpdate = true; }
clearSkids();
function skidMark(r) {
  const fx = Math.sin(r.heading), fz = Math.cos(r.heading), rx = -fz, rz = fx, back = r.model.length * .32;
  for (const s of [-1, 1]) {
    skObj.position.set(r.x - fx * back + rx * s * r.hw * .8, r.y + .05, r.z - fz * back + rz * s * r.hw * .8);
    skObj.rotation.set(0, Math.atan2(r.vx, r.vz) || r.heading, 0); skObj.updateMatrix(); skids.setMatrixAt(skNext, skObj.matrix); skNext = (skNext + 1) % SKMAX;
  }
  skids.instanceMatrix.needsUpdate = true;
}

// cannon smoke from the Walls
const puffs = [];
const puffMat = new THREE.MeshLambertMaterial({ color: '#f4f4f4', transparent: true, opacity: .8 });
function fireCannon() {
  if (!world.cannons.length) return;
  const c = world.cannons[Math.floor(Math.random() * world.cannons.length)]; if (!c) return;
  for (let k = 0; k < 5; k++) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), puffMat.clone());
    m.position.copy(c.muzzle); scene.add(m);
    puffs.push({ m, life: 2.2, v: new THREE.Vector3(Math.sin(c.out) * (2 + k * 2.5), 1 + k * .3, Math.cos(c.out) * (2 + k * 2.5)) });
  }
  SND.boom(camera.position.distanceTo(c.muzzle));
}

// ---------- drawing the cars ----------
function pose(r, dt) {
  const m = r.model, g = m.group;
  // in a drift the car points into the corner, further than it's really going; a trick rolls it right over
  r.driftYaw += (-(r.drift || r.look * .6) * (.36 + .12 * Math.max(0, r.steerAxis * r.drift)) - r.driftYaw) * Math.min(1, dt * 8);
  const hop = r.hop > 0 ? Math.sin(r.hop / .22 * Math.PI) * .28 : 0, roll = r.trick ? Math.min(1, r.trick / .42) : 0;
  r.step *= Math.exp(-dt * 9);      // a step in the road (between the bridge's two decks, say) is drawn as a glide
  g.position.set(r.x, r.y + hop + clamp(r.step, -1.5, 1.5), r.z); g.rotation.order = 'YXZ'; g.rotation.y = r.heading + r.driftYaw;
  if (r.twirl) { const q = r.twirl; q.t += dt; const k = Math.min(1, q.t / q.secs); g.rotation.y += q.dir * Math.PI * 2 * (1 - (1 - k) ** 2.2); if (k >= 1) r.twirl = null; } m.body.rotation.y = 0;
  g.rotation.z = roll ? r.trickDir * Math.PI * 2 * (roll * roll * (3 - 2 * roll)) : 0; if (roll) g.position.y += Math.sin(roll * Math.PI) * .8;
  const pitchT = r.air ? clamp(-r.vy * .03, -.25, .3) : -Math.atan(slopeAhead(r));
  g.rotation.x += (pitchT - g.rotation.x) * Math.min(1, dt * 10);
  const rollT = clamp(-r.vl * .02, -.1, .1) - (r.steerAxis + r.drift * .8) * Math.min(1, r.speed / 25) * .055;
  m.body.rotation.x += (clamp((r.boost > 0 ? -.05 : 0) + (r.in?.brake && !r.drift && r.speed > 4 ? .035 : 0), -.06, .05) - m.body.rotation.x) * Math.min(1, dt * 7);
  m.body.rotation.z += (rollT - m.body.rotation.z) * Math.min(1, dt * 8);
  r.squash = Math.max(0, r.squash - dt * 4);
  m.body.scale.set(1 + r.squash * .08, 1 - r.squash * .15, 1);
  m.body.position.y = Math.sin(game.t * 22 + r.seed) * .015 * Math.min(1, r.speed / 10);
  r.wheelSpin += r.speed * dt / m.wheelR;
  for (const w of m.wheels) w.rotation.x = r.wheelSpin * m.wheelR / w.userData.r;
  for (const f of m.front) f.rotation.y = r.steerAxis * -.45;
  m.flame.visible = r.boost > 0 || r.rocket > 0; if (m.flame.visible) m.flame.scale.set(1, (.8 + Math.random() * .6) * (r.rocket > 0 ? 2 : 1), 1);
  m.shadow.position.y = .04 + (r.air ? -(r.y - groundY(r)) : 0); m.shadow.material.opacity = (r.air ? .3 : .55) * (quality.shadows ? .6 : 1);
  m.beams.visible = moods.dark && !r.air; if (m.tail) m.tail.emissiveIntensity = r.in?.brake ? 2.6 : moods.dark ? 1.1 : .35;      // brake lights
  // a car right behind you would fill the screen, so it isn't drawn when the camera is on top of it
  if (!r.isPlayer && (!r.remote || r.isBot || r.snaps.length)) g.visible = camera.position.distanceTo(g.position) > 4.8;
  if (r.tag) { const d = camera.position.distanceTo(g.position); r.tag.visible = d > 11 && d < 48 && !r.finished; }   // no giant name tags right in your face
  if ((r.drift || r.look || r.sliding > .4) && !r.air) { r.skidAcc += r.speed * dt; if (r.skidAcc > 1) { r.skidAcc = 0; skidMark(r); } }
  const fxx = Math.sin(r.heading + r.driftYaw), fzz = Math.cos(r.heading + r.driftYaw), bk = m.length * .45;
  if ((r.drift || r.look || r.spin > 0) && r.speed > 6 && !r.air && Math.random() < dt * 50) dust(r, Math.random() < .5 ? 1 : -1);
  else if (track.surf[gi(r)] === 'sand' && r.speed > 8 && !r.air && Math.random() < dt * 26) dust(r, Math.random() < .5 ? 1 : -1, .9);
  if (r.drift && !r.air && r.tier) for (const s of [-1, 1]) if (Math.random() < dt * 90) sparks(r.x - fxx * bk - fzz * s * r.hw, r.y + .15, r.z - fzz * bk + fxx * s * r.hw, 1, TIER_COL[r.tier], 3, r.vx * .55, r.vz * .55);
  if (r.wall > 0 && r.speed > 5 && Math.random() < dt * 70) { const g1 = gi(r); sparks(r.x + R[g1].x * r.wallSide * r.hw + fxx * rnd(m.length), r.y + .45, r.z + R[g1].z * r.wallSide * r.hw + fzz * rnd(m.length), 1, '#ffc65a', 3, r.vx * .6, r.vz * .6); }
  if (r.boost > .1 || r.rocket > 0) { if (Math.random() < dt * 80) glows.add(r.x - fxx * (bk + .4), r.y + .4, r.z - fzz * (bk + .4), r.vx * .6 + rnd(1.5), .3 + Math.random(), r.vz * .6 + rnd(1.5), { c: Math.random() < .5 ? '#ff9a2e' : '#ff5a1e', s: .5, g: -.6, l: .28 }); }
}

// ---------- camera ----------
const cam = { yaw: 0, pos: new THREE.Vector3(), at: new THREE.Vector3(), fovKick: 0, shake: 0, orbit: 0, turn: 0, wide: 0, lean: 0 };
const calm = matchMedia('(prefers-reduced-motion:reduce)');
function shake(k) { if (!calm.matches) cam.shake = Math.min(.4, Math.max(cam.shake, k)); }
function followCamera(dt, snap) {
  const r = game.player; if (!r) return;
  const portrait = camera.aspect < 1, ease = (k) => snap ? 1 : 1 - Math.exp(-dt * k), pace = clamp(r.speed / r.spec.top, 0, 1.35);
  const dir = r.speed > 3 && r.spin <= 0 ? Math.atan2(r.vx, r.vz) : r.heading;
  if (snap) { cam.yaw = r.heading; cam.orbit = cam.shake = cam.fovKick = cam.turn = 0; }
  else { const q = 8.5, off = r.spin > 0 ? 0 : angDiff(dir + (r.drift ? -r.drift * .1 : 0), cam.yaw); cam.turn += (off * q * q - 2 * q * cam.turn) * Math.min(dt, .03); cam.yaw += cam.turn * dt; }      // a spring, so it swings round smoothly; steady while the car spins
  if (r.finished) cam.orbit += dt * (calm.matches ? 0 : .5);        // a lap of honour round your car
  // follow a point that glides after the car: quick across the ground, slower up and down, so bumps don't reach the camera
  const e = ease(20); cam.at.x += (r.x - cam.at.x) * e; cam.at.z += (r.z - cam.at.z) * e; cam.at.y += (r.y - cam.at.y) * ease(r.air ? 5 : 11);
  const push = r.boost > 0 || r.rocket > 0 ? 1 : 0; cam.wide += (push - cam.wide) * ease(push ? 7 : 2.5);
  const back = (portrait ? 8.4 : 6.6) + pace * .5 + cam.wide * .5, up = (portrait ? 4.3 : 3.2) - pace * .15;
  const a = cam.yaw + cam.orbit, fx = Math.sin(a), fz = Math.cos(a);
  cam.pos.set(cam.at.x - fx * back, cam.at.y + up, cam.at.z - fz * back);
  const gy = track.groundHeight(cam.pos.x, cam.pos.z) + 1.2;
  if (cam.pos.y < gy) cam.pos.y = gy;
  // on the lower deck, keep the camera under the upper deck
  if (r.bk >= 0 && LO.offAt(r.bk) < W[r.idx] / 2 + 2 && Y[r.idx] - r.y > 3) cam.pos.y = Math.min(cam.pos.y, Y[r.idx] - 1.8);
  camera.position.copy(cam.pos);
  if (cam.shake > .004) { cam.shake *= Math.exp(-dt * 8); const q = performance.now() / 1000; camera.position.x += Math.sin(q * 71) * cam.shake; camera.position.y += Math.sin(q * 83 + 1) * cam.shake; }
  const look = r.finished ? 0 : 8; camera.lookAt(cam.at.x + fx * look, cam.at.y + 1.35, cam.at.z + fz * look);
  cam.lean += ((calm.matches || r.finished ? 0 : (r.w * .012 * pace)) - cam.lean) * ease(5); camera.rotateZ(cam.lean);
  cam.fovKick += ((calm.matches ? .4 : 1) * (pace * pace * 11 + (r.rocket > 0 ? 16 : r.boost > 0 ? 7 : r.draft > .6 ? 2 : 0)) - cam.fovKick) * ease(5);
  camera.fov = baseFov() + cam.fovKick; camera.updateProjectionMatrix();
  const rush = calm.matches || r.finished ? 0 : clamp((pace - .74) * 1, 0, .26) + cam.wide * .32; post.rush = rush; streaks.set(rush * 1.15, dt, camera.aspect);
}
function menuCamera(dt) {
  game.menuT += dt * .05;
  const a = game.menuT, [cx, cz] = track.center, [far, up] = track.view;
  camera.position.set(cx + Math.cos(a) * far * .82, up * .85 + 20, cz + Math.sin(a) * far * .82);
  camera.lookAt(cx, 12, cz); post.rush = 0; streaks.set(0, dt, 1);
  camera.fov = baseFov(); camera.updateProjectionMatrix();
}
const baseFov = () => camera.aspect < 1 ? 70 : 60;

// ---------- changing track ----------
function setTrack(id) {
  if (!TRACKS[id]) id = 'derry'; if (track?.id === id) return;
  clearRace(); world?.remove(); band?.remove(); band = null; for (const b of game.boxes) scene.remove(b.mesh); game.boxes = [];
  track = buildTrack(id); ({ N, P, T, R, W, Y, YP } = track); LO = track.lower;
  world = buildWorld(scene, track); if (track.parade) band = buildBand(scene, track);
  moods = buildMoods(scene, world, (d) => { if (game.mode !== 'paused') SND.boom(d + 90); }); moods.set(track.def.mood);
  for (const k of CAR_KEYS) computeVmax(k);
  menuFocus.set(track.center[0], 0, track.center[1]); setupMap(); clearSkids(); clearFx();
}
// building a track takes a moment, so say so first, and let the screen draw it
function withTrack(id, then) {
  if (track.id === id) return then();
  $('loadwhat').textContent = TRACKS[id].name; show('loading', true); requestAnimationFrame(() => setTimeout(() => { setTrack(id); show('loading', false); then(); }, 30));
}
const bestKey = (car) => 'wcgp-best2-' + track.id + '-' + car;
function clearFx() { glows.clear(); smokes.clear(); }

// ---------- the race ----------
// kind: 'race' (one race), 'cup' (four races for points) or 'trial' (just you, the clock and your ghost)
function startRace(key, kind = 'race', mood = 'own') {
  if (kind === 'cup') setTrack(TRACK_KEYS[game.cup.round]);
  clearRace(); clearFx();
  game.car = key; game.kind = kind; game.online = false; game.level = game.solo.level;
  setMood(kind === 'cup' || !MOODS[mood] ? track.def.mood : mood);
  resetBand();
  const trial = kind === 'trial', others = trial ? [] : CAR_KEYS.filter(k => k !== key);
  // in the cup, the best on points start furthest back; otherwise it's a shuffle. You start fourth.
  if (game.cup?.round > 0) others.sort((x, y) => (game.cup.points[x] || 0) - (game.cup.points[y] || 0)); else others.sort(() => Math.random() - .5);
  const mine = trial ? 0 : 3;
  others.forEach((k, n) => game.racers.push(addRival(makeRacer(k, false, n < mine ? n : n + 1), n)));
  game.player = makeRacer(key, true, mine); game.racers.push(game.player);
  if (trial) ghost = makeGhost(scene, store, track.id);
  game.megAt = -99; game.finishOrder = []; game.t = 0; game.count = 3.6; game.mode = 'countdown'; game.lastName = -1; game.resT = 0; game.gasAt = 9;
  setupBoxes(); clearSkids(); showItemIcon(null);
  if (trial) { for (const x of game.boxes) scene.remove(x.mesh); game.boxes = []; }
  enterRace();
}
function addRival(r, n) {
  const q = RIVALS[game.level];
  r.isBot = true; r.place = n; r.skill = q.pace + q.spread * (1 - n / 2);
  r.tag = nameTag(r.name); r.model.group.add(r.tag);
  return r;
}
function setMood(key) { if (moods.key !== key) moods.set(key); }
// everything that happens as a race appears on screen, solo or online
function enterRace() {
  followCamera(0, true); hintControls();
  for (const id of ['menu', 'solo', 'lobby', 'results', 'pause']) show(id, false);
  show('hud', true); show('pad', true); $('hud').classList.toggle('trial', game.kind === 'trial'); $('pad').classList.toggle('trial', game.kind === 'trial');
  setText('h-gap', '');
  SND.unlock(); SND.startEngine(game.player.key); SND.engineIdle(true); SND.playTune(track.id);
  game.beeped = 4; updateHud(true);
}
function clearRace() {
  for (const r of game.racers) { scene.remove(r.model.group); if (r.model.cloud) scene.remove(r.model.cloud); if (r.tag) { r.tag.material.map.dispose(); r.tag.material.dispose(); } }
  for (const s of game.spills) scene.remove(s.mesh); for (const b of game.balls) scene.remove(b.mesh); for (const s of game.spuds) scene.remove(s.mesh);
  game.racers = []; game.spills = []; game.balls = []; game.spuds = []; remotes.clear(); game.player = null; input.fire = input.use = false;
  ghost?.remove(); ghost = null; if (bunMesh) { scene.remove(bunMesh); bunMesh.dispose(); bunMesh = null; } game.buns = [];
}
// pressing Go as the "1" shows gets you away with a bang
function goTime() {
  SND.beep(true); game.mode = 'race';
  const good = input.gas && game.gasAt <= 1;
  if (good) { game.player.boost = 1; SND.boost(); } flash(good ? 'Flying start!' : 'GO!', good ? 1.3 : .9);
  for (const r of game.racers) if (r.isBot && !r.remote && Math.random() < [.05, .25, .5][game.level]) r.boost = .8;
}
function watchGas(toGo) { if (input.gas && !game.wasGas) game.gasAt = toGo; game.wasGas = input.gas; }
function incoming() { flash('Incoming!', 1.1); SND.warn(); }
function saveBestLap(r) {
  const best = Math.min(...r.lapTimes), k = bestKey(r.key), prev = parseFloat(store(k));
  const isNew = !(prev <= best); if (isNew) store(k, String(best)); return isNew;
}
function trialLap(r) {
  if (r.lap > 1) {
    const t = r.lapTimes[r.lapTimes.length - 1], isBest = ghost.lapDone(Math.round(t * 1000), r.key);
    if (r.lapTimes.length > 1 || isBest) saveBestLap(r);
    SND.lap(); if (isBest) SND.fanfare();
    flash(fmt(t), 2); announce(isBest ? 'New best lap!' : 'Lap ' + (r.lap - 1), isBest ? 'Now race your own ghost' : 'Your best is ' + fmt(ghost.best.ms / 1000));
    if (isBest && canOnline && myName()) NET.postRecord({ name: myName(), car: r.key, ms: Math.round(t * 1000), track: track.id }).then(j => { if (j?.place) announce(ord(j.place) + ' on the board', 'Fastest laps on ' + track.def.name); });
  }
  ghost.lapStart();
}
function playerFinished() {
  const place = game.finishOrder.indexOf(game.player) + 1;
  SND.fanfare(); flash(place === 1 ? 'You win!' : ord(place) + ' place', 2.5);
  game.mode = 'finished'; game.endT = 3;
  game.newBest = saveBestLap(game.player);
}
const whoIs = (r) => r.isPlayer ? 'You · ' + r.spec.name : r.name + ' · ' + r.spec.name;
function showResults() {
  const rows = ranked(), pi = rows.indexOf(game.player), cup = game.cup;
  $('res-title').textContent = pi === 0 ? 'Winner!' : ord(pi + 1) + ' place';
  $('res-sub').textContent = cup ? 'Race ' + (cup.round + 1) + ' of ' + TRACK_KEYS.length + ' · ' + track.def.name : track.def.name + ' · ' + LEVELS[game.level];
  $('res-list').innerHTML = rows.map((r, n) => `<li class="${r.isPlayer ? 'me' : ''}"><b>${ord(n + 1)}</b><span>${whoIs(r)}</span><em>${r.finished ? fmt(r.finishTime) : 'still racing'}${cup ? ` <i>+${POINTS[n]}</i>` : ''}</em></li>`).join('');
  const lt = game.player.lapTimes, best = Math.min(...lt);
  $('res-laps').innerHTML = lt.map((t, n) => `<span class="${t === best ? 'best' : ''}">Lap ${n + 1} <b>${fmt(t)}</b></span>`).join('');
  const rec = parseFloat(store(bestKey(game.car)));
  $('res-best').textContent = isFinite(rec) ? (game.newBest ? 'New best lap in the ' + CARS[game.car].name + '!' : 'Your best lap in the ' + CARS[game.car].name + ': ' + fmt(rec)) : '';
  $('again').textContent = cup ? 'Standings' : 'Race again'; $('change').textContent = cup ? 'Give up' : 'Change car';
  show('results', true); show('pad', false);
}
// the Grand Prix table, between races and at the end
function cupStandings() {
  const cup = game.cup;
  ranked().forEach((r, n) => { cup.points[r.key] = (cup.points[r.key] || 0) + POINTS[n]; });
  cup.round++; cup.table = true;
  const done = cup.round >= TRACK_KEYS.length, rows = [...game.racers].sort((a, b) => cup.points[b.key] - cup.points[a.key] || (b.isPlayer ? 1 : 0) - (a.isPlayer ? 1 : 0)), place = rows.indexOf(game.player) + 1;
  $('res-title').textContent = done ? (place === 1 ? 'Champion!' : ord(place) + ' overall') : 'Standings';
  $('res-sub').textContent = done ? (place === 1 ? 'The Walled City Grand Prix is yours' : place <= 3 ? 'So close. Go again?' : 'Good craic all the same') : 'Next: ' + TRACKS[TRACK_KEYS[cup.round]].name;
  $('res-list').innerHTML = rows.map((r, n) => `<li class="${r.isPlayer ? 'me' : ''}"><b>${ord(n + 1)}</b><span>${whoIs(r)}</span><em>${cup.points[r.key]} pts</em></li>`).join('');
  $('res-laps').innerHTML = ''; $('res-best').textContent = '';
  if (done) {
    if (place <= 3) { SND.fanfare(); $('res-best').textContent = ['Gold', 'Silver', 'Bronze'][place - 1] + ' cup, ' + LEVELS[game.level]; }
    const k = 'wcgp-cup-' + game.level, prev = parseInt(store(k)); if (place <= 3 && !(prev <= place)) store(k, String(place));
  }
  cup.over = done;
  $('again').textContent = done ? 'New Grand Prix' : 'Next race'; $('change').textContent = done ? 'Change car' : 'Give up';
}
function newCup() { game.cup = { round: 0, points: {} }; withTrack(TRACK_KEYS[0], () => startRace(game.car, 'cup')); }
function raceAgain() {
  if (game.online || game.mode === 'lobby') return toLobby();
  if (game.kind !== 'cup') return startRace(game.car, game.kind, moods.key);
  if (!game.cup.table) return cupStandings();
  if (game.cup.over) return newCup();
  game.cup.table = false; withTrack(TRACK_KEYS[game.cup.round], () => startRace(game.car, 'cup'));
}

// ---------- input ----------
const keys = {};
const hasKeys = () => matchMedia('(hover:hover) and (pointer:fine)').matches;
function hintControls() { if (hasKeys()) announce('← → to steer', 'Hold through a bend to slide · Space to throw'); else announce('Left thumb, right thumb', 'Hold through a bend to slide, let go to boost'); }
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Space' && !e.repeat) input.act = true;
  if (e.code === 'KeyF' && !e.repeat) input.fire = true;
  if ((e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) input.use = true;
  if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space'].includes(e.code)) e.preventDefault();
  if (game.mode === 'menu' && $('helpsheet').hidden && $('records').hidden) {
    if (!$('solo').hidden) { if (e.code === 'Escape') show('solo', false), show('menu', true); return; }
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') cycleCar(-1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') cycleCar(1);
    else if (e.code === 'Enter' || e.code === 'Space') { if (document.activeElement?.tagName !== 'BUTTON') play(); }
    return;
  }
  if ((e.code === 'Escape' || e.code === 'KeyP') && (game.mode === 'race' || game.mode === 'countdown') && !game.online) pause(true);
  else if ((e.code === 'Escape' || e.code === 'KeyP') && game.mode === 'paused') pause(false);
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; touches.clear(); });
const pad = $('pad'), touches = new Map();
const zones = [['L', 'zl'], ['R', 'zr'], ['X', 'zx']];
function zoneAt(x, y, steering) {
  // whichever button is nearest the finger, so gaps between buttons still count
  let best = 'L', bd = 1e9;
  for (const [z, id] of zones) {
    if (steering && z === 'X') continue;
    const r = $(id).getBoundingClientRect();
    const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = z; }
  }
  return best;
}
pad.addEventListener('pointerdown', (e) => { e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch (_) { } press(e); });
pad.addEventListener('pointermove', (e) => { if (touches.has(e.pointerId)) press(e); });
// a shot goes off as the finger arrives on the button, so a quick tap between frames still counts
// A thumb that starts on the steering stays on the steering, so sliding across from left to right never throws anything
function press(e) { const was = touches.get(e.pointerId); if (was === 'X') return; const z = zoneAt(e.clientX, e.clientY, !!was); if (z === 'X') input.act = true; if (z !== was) { touches.delete(e.pointerId); touches.set(e.pointerId, z); } }
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, (e) => touches.delete(e.pointerId));
pad.addEventListener('contextmenu', (e) => e.preventDefault());
// iPhones ignore the page's no-zoom setting, and a zoomed page is very hard to get back from, so stop the gestures themselves:
// taps on the driving buttons, a quick second tap anywhere that isn't a control, and pinches
pad.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
let lastTap = 0;
document.addEventListener('touchend', (e) => {
  const quick = e.timeStamp - lastTap < 400; lastTap = e.timeStamp;
  if (quick && e.cancelable && !e.target.closest?.('button, input, label')) e.preventDefault();
}, { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
function readInput(dt) {
  const z = [...touches.values()], both = z.includes('L') && z.includes('R'), newest = z.filter(q => q !== 'X').pop();
  input.both = both ? (input.both || 0) + dt : 0; const stop = input.both > .2;      // both thumbs down is the brake; for a moment as you swap over, the newest wins
  input.left = keys.ArrowLeft || keys.KeyA || (newest === 'L' && !stop);
  input.right = keys.ArrowRight || keys.KeyD || (newest === 'R' && !stop);
  input.brake = keys.ArrowDown || keys.KeyS || stop;
  input.gas = keys.ArrowUp || keys.KeyW || keys.Space || !!z.length || input.left || input.right;      // only for the flying start
  $('zx').classList.toggle('on', z.includes('X') || !!keys.Space);
  $('zl').classList.toggle('on', !!input.left || stop); $('zr').classList.toggle('on', !!input.right || stop);
}

// ---------- screens ----------
function show(id, on) { $(id).hidden = !on; }
function flash(text, secs) { const m = $('msg'); m.textContent = text; m.classList.toggle('long', text.length > 8); m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop'); game.msgT = secs; }
function announce(name, what) { const el = $('itemmsg'); el.innerHTML = ''; const b = document.createElement('b'); b.textContent = name; const s = document.createElement('span'); s.textContent = what; el.append(b, s); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
let iconShown = undefined;
function showItemIcon(key, rolling) {
  if (iconShown === key && !rolling) return; iconShown = key;
  const el = $('item'); el.innerHTML = key ? ICONS[key] : ''; el.classList.toggle('rolling', !!rolling); el.classList.toggle('full', !!key);
}
function pause(on) {
  if (game.online) { show('pause', on); return; }   // an online race keeps going while the menu is open
  if (on) { game.prevMode = game.mode; game.mode = 'paused'; show('pause', true); SND.engineIdle(false); }
  else { game.mode = game.prevMode; show('pause', false); SND.engineIdle(true); }
}
let hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function updateHud(force) {
  if (force) hudCache = {};
  const r = game.player; if (!r) return;
  const rows = ranked(), place = rows.indexOf(r) + 1;
  setText('h-pos', ord(place)); setText('h-of', '/' + rows.length);
  const trial = game.kind === 'trial';
  setText('h-lap', trial ? String(Math.max(1, r.lap)) : Math.min(LAPS, Math.max(1, r.lap)) + '/' + LAPS);
  setText('h-time', fmt(Math.max(0, trial ? (r.lap ? game.t - r.lapStart : 0) : game.t)));
  setText('h-speed', Math.round(r.speed * 2.237) + '');
  const draft = r.draft > .6 && r.boost <= 0;
  const lit = r.boost > .15 || r.rocket > 0 || r.tier > 0; setText('h-boost', draft && !r.tier ? 'Slipstream' : r.tier ? ['', 'Let go!', 'Bigger…', 'Massive!'][r.tier] : 'Boost'); $('h-boost').classList.toggle('on', draft || lit);
  if (hudCache.tier !== r.tier) { hudCache.tier = r.tier; $('h-boost').style.background = r.tier ? TIER_COL[r.tier] : ''; }
  setText('h-buns', String(r.buns)); if (hudCache.full !== (r.buns >= MAX_BUNS)) { hudCache.full = r.buns >= MAX_BUNS; $('h-bunbox').classList.toggle('full', hudCache.full); }
  // which side you're touching, and how hard
  const edge = r.wall > 0 && r.speed > 2 ? r.wallSide : 0; if (hudCache.edge !== edge) { hudCache.edge = edge; $('edgel').classList.toggle('on', edge < 0); $('edger').classList.toggle('on', edge > 0); }
  $('rainfx').classList.toggle('on', r.rain > 0);
  if (hudCache.spuds !== r.spuds) { hudCache.spuds = r.spuds; $('h-spuds').innerHTML = Array.from({ length: SPUDS }, (_, k) => `<i class="${k < r.spuds ? 'on' : ''}">${ICONS.spud}</i>`).join(''); $('zx').classList.toggle('out', r.spuds <= 0); }
  $('zx').classList.toggle('ready', !!r.item);
  drawMap();
}

// minimap
const map = $('map'), mg = map.getContext('2d'); let mapBg = null, mapT = null;
function setupMap() {
  const dpr = Math.min(2, devicePixelRatio || 1), S = 120;
  map.width = map.height = S * dpr; mg.setTransform(dpr, 0, 0, dpr, 0, 0);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < N; i++) { const p = P[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const s = (S - 16) / Math.max(x1 - x0, z1 - z0), ox = 8 + ((S - 16) - (x1 - x0) * s) / 2, oz = 8 + ((S - 16) - (z1 - z0) * s) / 2;
  mapT = (x, z) => [ox + (x - x0) * s, oz + (z - z0) * s];
  const c = document.createElement('canvas'); c.width = c.height = S * dpr; const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const path = (from, to, close) => { g.beginPath(); for (let i = from; i < to; i++) { const [x, y] = mapT(P[i].x, P[i].z); i > from ? g.lineTo(x, y) : g.moveTo(x, y); } if (close) g.closePath(); };
  g.strokeStyle = 'rgba(10,20,35,.55)'; g.lineWidth = 9; path(0, N, true); g.stroke(); path(LO.start, LO.start + LO.M); g.stroke();
  g.strokeStyle = '#f3efe4'; g.lineWidth = 4.5; path(0, N, true); g.stroke();
  g.strokeStyle = '#c9c4b8'; g.lineWidth = 3; path(LO.start, LO.start + LO.M); g.stroke();
  mapBg = c;
}
function drawMap() {
  if (!mapBg) return;
  const S = 120; mg.clearRect(0, 0, S, S); mg.drawImage(mapBg, 0, 0, S, S);
  if (ghost?.best && ghost.at) { const [x, y] = mapT(ghost.at.x, ghost.at.z); mg.fillStyle = 'rgba(255,255,255,.55)'; mg.beginPath(); mg.arc(x, y, 4, 0, 7); mg.fill(); }
  for (const r of game.racers) {
    const [x, y] = mapT(r.x, r.z);
    mg.fillStyle = r.spec.colour; mg.strokeStyle = r.isPlayer ? '#fff' : '#13293d'; mg.lineWidth = r.isPlayer ? 2.5 : 1.5;
    mg.beginPath(); mg.arc(x, y, r.isPlayer ? 5 : 4, 0, 7); mg.fill(); mg.stroke();
  }
}

// car picker, with each car photographed by the game itself
function carPortraits() {
  const w = 176, h = 88, rt = new THREE.WebGLRenderTarget(w, h);
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Scene(); s.add(new THREE.HemisphereLight('#ffffff', '#8aa', 2.2)); const d = new THREE.DirectionalLight('#fff', 2.2); d.position.set(3, 6, 4); s.add(d);
  const c = new THREE.PerspectiveCamera(30, w / h, .1, 100);
  const out = {}, px = new Uint8Array(w * h * 4), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  for (const key of CAR_KEYS) {
    const m = buildCar(key); m.shadow.visible = false; s.add(m.group); m.group.rotation.y = -2.3;
    const L = m.length; c.position.set(L * .95 + 2.2, 1.9, 0); c.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), .5); c.lookAt(0, .7, 0);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(s, c); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.clearRect(0, 0, w, h); g.putImageData(img, 0, 0); out[key] = cv.toDataURL('image/png');
    s.remove(m.group);
  }
  renderer.setRenderTarget(null); rt.dispose();
  return out;
}
let pics = null;
function showCar(key) {
  game.car = key; const c = CARS[key];
  $('carimg').src = pics[key]; $('carname').textContent = c.name; $('carblurb').textContent = c.blurb;
  $('carstats').innerHTML = Object.entries(c.stats).map(([n, v]) => `<dt>${n}</dt><dd>${[1, 2, 3, 4, 5].map(k => `<i class="${k <= v ? 'on' : ''}"></i>`).join('')}</dd>`).join('');
  const best = parseFloat(store(bestKey(key)));
  $('carbest').textContent = isFinite(best) ? 'Best lap, ' + track.def.name + ': ' + fmt(best) : '';
}
function cycleCar(d) { const i = CAR_KEYS.indexOf(game.car); showCar(CAR_KEYS[(i + d + CAR_KEYS.length) % CAR_KEYS.length]); SND.unlock(); SND.rollTick(); }
function buildMenu() {
  pics = carPortraits();
  showCar(game.car);
  $('prev').addEventListener('click', () => cycleCar(-1));
  $('next').addEventListener('click', () => cycleCar(1));
  // swipe the car box to change car
  let sx = null;
  $('carbox').addEventListener('pointerdown', (e) => { sx = e.clientX; });
  $('carbox').addEventListener('pointerup', (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 40) cycleCar(e.clientX < sx ? 1 : -1); sx = null; });
  $('items-help').innerHTML = ITEM_KEYS.map(k => `<li>${ICONS[k]}<span><b>${ITEMS[k].name}</b>${ITEMS[k].what}</span></li>`).join('');
  $('spud-help').innerHTML = `<li>${ICONS.spud}<span><b>Spud gun</b>${SPUDS} shots a lap. Line up a car and fire</span></li>`;
}

// ---------- online play ----------
// One shared room on the Worker. Each phone drives its own car and sends where it is ~12 times a second;
// everyone else's car is drawn 0.15 s in the past, gliding between those messages.
const remotes = new Map();
const byId = (id) => id === game.myId ? game.player : game.racers.find(r => r.netId === id) || null;
const lobby = { status: 'offline', players: [], phase: 'lobby', results: null };
function myName() { return (store('wcgp-name') || '').slice(0, 12); }
function toLobby() {
  if (game.online) NET.send({ t: 'leaveRace' });      // if this phone was driving the computer cars, someone else's takes over
  game.mode = 'lobby'; game.online = false; SND.stopEngine();
  clearRace(); game.kind = 'race'; resetBand(); SND.playTune('menu');
  show('menu', false); show('solo', false); show('results', false); show('pause', false); show('hud', false); show('pad', false); show('lobby', true);
  $('lname').value = myName(); $('lcarname').textContent = CARS[game.car].name;
  if (NET.isOpen()) { NET.updateMe({ name: myName() || 'Driver', car: game.car }); } else connectRoom();
  drawLobby();
}
function connectRoom() {
  NET.connect({ name: myName() || 'Driver', car: game.car }, {
    status: (s) => { lobby.status = s; drawLobby(); },
    welcome: (m) => {
      const lost = game.online && m.id !== game.myId;       // signal dropped for so long that the room gave the seat away
      game.myId = m.id; lobby.phase = m.phase; if (lost) toLobby();
      else if (game.online && m.phase === 'lobby' && m.results?.length) onlineResults({ results: m.results, final: true });   // it finished while you were cut off
      drawLobby();
    },
    players: (m) => { lobby.players = m.players; lobby.phase = m.phase; lobby.bots = m.bots; lobby.mood = m.mood; lobby.track = m.track; drawLobby(); if (game.mode === 'lobby' && TRACKS[m.track] && track.id !== m.track) preload(m.track); },
    host: (m) => setHost(m.id),
    bs: (m) => { for (const b of m.l) { const r = remotes.get(b.id); if (!r) continue; b.rt = m.rt; r.snaps.push(b); if (r.snaps.length > 40) r.snaps.shift(); } },
    start: (m) => { if (m.grid.some(g => g.id === game.myId)) startOnlineRace(m); else { lobby.phase = 'countdown'; drawLobby(); } },
    s: (m) => { const r = remotes.get(m.id); if (!r) return; r.snaps.push(m); if (r.snaps.length > 40) r.snaps.shift(); },
    box: (m) => { const b = game.boxes[m.b]; if (!b) return; b.active = false; b.t = Math.max(.2, (m.until - NET.serverNow()) / 1000); sparks(b.x, b.y, b.z, 14, '#f2c230', 6); },
    item: (m) => { const r = byId(m.id); if (!r || !game.online || r.remote) return; r.itemAt = game.t; r.roll = .9; r.rollItem = m.item; if (r.isPlayer) SND.itemGet(); },
    fx: (m) => onlineFx(m),
    left: (m) => { const r = remotes.get(m.id); if (r) { scene.remove(r.model.group); remotes.delete(m.id); game.racers = game.racers.filter(x => x !== r); } },
    results: (m) => onlineResults(m),
  });
}
// get the next race's track ready while everyone's still in the lobby
let preT = 0;
function preload(id) { clearTimeout(preT); preT = setTimeout(() => { if (game.mode === 'lobby' && lobby.track === id && track.id !== id) { $('lstatus').textContent = 'Getting ' + TRACKS[id].name + ' ready…'; requestAnimationFrame(() => setTimeout(() => { if (game.mode === 'lobby') { setTrack(id); setMood(lobby.mood); } drawLobby(); }, 30)); } }, 500); }
function drawLobby() {
  if (game.mode !== 'lobby') return;
  const st = { online: '', connecting: 'Connecting…', offline: 'Can\'t reach the room. Trying again…' }[lobby.status] || '';
  const busy = lobby.phase !== 'lobby';
  $('lstatus').textContent = st || (busy ? 'Race on. You\'re in the next one.' : (lobby.players.length < 2 && !lobby.bots ? 'Waiting for others to join.' : 'Ready when you are.') + '');
  $('lbots').setAttribute('aria-pressed', String(!!lobby.bots)); $('lbots').textContent = 'Computer drivers ' + (lobby.bots ? 'on' : 'off'); $('lbots').disabled = busy || lobby.status !== 'online';
  if (TRACKS[lobby.track]) { $('ltrackname').textContent = TRACKS[lobby.track].name; $('ltrackpic').innerHTML = outline(lobby.track); } for (const id of ['ltprev', 'ltnext']) $(id).disabled = $('lbots').disabled;
  const ul = $('lplayers'); ul.innerHTML = '';
  for (const p of lobby.players) {
    const li = document.createElement('li');
    const n = document.createElement('b'); n.textContent = p.name + (p.id === game.myId ? ' (you)' : '');
    const c = document.createElement('span'); c.textContent = (CARS[p.car] || CARS.mercedes).name + (p.racing ? ' · racing' : '') + (p.points ? ' · ' + p.points + ' pts' : '');
    li.append(n, c); if (p.id === game.myId) li.className = 'me'; ul.append(li);
  }
  $('lstart').disabled = lobby.status !== 'online' || busy;
}
function nameTag(text) {
  const t = textTex(text, 256, 64, 'rgba(10,26,63,.85)', '#fff8e7', '700 34px Nunito, Arial, sans-serif');
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  sp.scale.set(2.8, .7, 1); sp.position.y = 3.4; return sp;
}
function startOnlineRace(m) {
  clearTimeout(preT); setTrack(m.track || 'derry'); clearRace(); clearFx();
  game.online = true; game.kind = 'race'; game.level = 1; game.cup = null; game.startAt = m.startAt; game.fxSeq = 0; resetBand(); setMood(m.mood || 'day');
  let bots = 0;
  for (const g of m.grid) {
    const me = g.id === game.myId;
    let r = makeRacer(CARS[g.car] ? g.car : 'mercedes', me, g.slot);
    r.netId = g.id;
    if (g.bot) r = addRival(r, bots++);
    else if (!me) { r.name = g.name; r.tag = nameTag(g.name); r.model.group.add(r.tag); }
    if (me) game.player = r; else { r.remote = true; r.snaps = []; remotes.set(g.id, r); }
    game.racers.push(r);
  }
  game.hostId = 0; setHost(m.host);
  game.finishOrder = []; game.t = -(m.startAt - NET.serverNow()) / 1000; game.mode = 'countdown'; game.lastName = -1; game.gasAt = 9;
  game.sendAcc = 0; lobby.results = null;
  setupBoxes(); clearSkids(); showItemIcon(null);
  enterRace();
}
// one person's phone drives the computer drivers and tells the others where they are. If it drops out, another takes over from where they were
function setHost(id) {
  if (!game.online || game.hostId === id) return;
  game.hostId = id; const mine = id === game.myId;
  for (const r of game.racers) {
    if (!r.isBot || r.remote === !mine) continue;
    r.remote = !mine; r.snaps = [];
    if (mine) { r.drift = r.tier = 0; remotes.delete(r.netId); r.half = r.idx > N * .4; r.item = null; r.spin = r.boost = r.vy = 0; r.air = false; if (game.mode !== 'countdown') updateIdx(r, r.bk < 0); }
    else remotes.set(r.netId, r);
  }
}
function onlineClock() {
  game.t = (NET.serverNow() - game.startAt) / 1000;
  if (game.mode === 'countdown') {
    const n = Math.ceil(-game.t);
    if (n !== game.beeped && n >= 0 && n <= 3) { game.beeped = n; if (n > 0) { SND.beep(false); flash(String(n), .9); } }
    watchGas(-game.t); if (game.t >= 0) goTime();
  }
}
function sendState(dt) {
  const r = game.player; if (!r) return;
  game.sendAcc += dt; if (game.sendAcc < 1 / 12) return; game.sendAcc = 0;
  const f = (v) => Math.round(v * 100) / 100;
  const state = (r) => ({ x: f(r.x), y: f(r.y), z: f(r.z), h: f(r.heading), vx: f(r.vx), vz: f(r.vz), lap: r.lap, idx: r.idx, bk: r.bk, sp: r.spin > 0 ? 1 : 0, b: r.boost > 0 ? 1 : 0, d: r.drift || r.look, tr: r.tier, ar: r.air ? 1 : 0, p: progress(r), fin: r.finished ? 1 : 0 });
  NET.send({ t: 's', rt: f(game.t), ...state(r) });
  if (game.hostId === game.myId) { const l = game.racers.filter(q => q.isBot && !q.remote).map(q => ({ id: q.netId, ...state(q) })); if (l.length) NET.send({ t: 'bs', rt: f(game.t), l }); }
}
function followRemote(r) {
  const s = r.snaps; if (!s.length) { r.model.group.visible = r.isBot; return; }
  r.model.group.visible = true;
  const t = game.t - .15;
  while (s.length > 2 && s[1].rt <= t) s.shift();
  const a = s[0], b = s[1];
  if (b && t >= a.rt && t <= b.rt) {
    const k = (t - a.rt) / ((b.rt - a.rt) || 1);
    r.x = a.x + (b.x - a.x) * k; r.y = a.y + (b.y - a.y) * k; r.z = a.z + (b.z - a.z) * k;
    r.heading = a.h + angDiff(b.h, a.h) * k; r.vx = a.vx + (b.vx - a.vx) * k; r.vz = a.vz + (b.vz - a.vz) * k;
  } else {
    const l = s[s.length - 1], e = clamp(t - l.rt, 0, .25);
    r.x = l.x + l.vx * e; r.y = l.y; r.z = l.z + l.vz * e; r.heading = l.h; r.vx = l.vx; r.vz = l.vz;
  }
  const l = s[s.length - 1];
  r.lap = l.lap; r.idx = l.idx; r.bk = l.bk; if (l.sp && r.spin <= 0) twirl(r, .7); r.spin = l.sp ? .1 : 0; r.boost = l.b ? .12 : 0; r.drift = l.d || 0; r.tier = l.tr || 0; r.air = !!l.ar;
  r.speed = Math.hypot(r.vx, r.vz); r.vl = 0; setLatLon(r);
}
function onlineFx(m) {
  if (!game.online || !game.player) return;
  const from = byId(m.by || m.from), target = m.target ? byId(m.target) : null;
  if (m.k === 'spill') {
    const mesh = makeSpill(); mesh.position.set(m.x, m.y, m.z); mesh.rotation.y = m.ry || 0; scene.add(mesh);
    game.spills.push({ x: m.x, z: m.z, y: m.y, mesh, owner: from, life: 40, arm: 0, id: m.id });
  } else if (m.k === 'spillGone') {
    const i = game.spills.findIndex(s => s.id === m.id); if (i >= 0) { scene.remove(game.spills[i].mesh); game.spills.splice(i, 1); }
  } else if (m.k === 'meg') {
    const mesh = makeCannonball(); scene.add(mesh);
    game.balls.push({ x: m.x, y: m.y, z: m.z, dx: m.dx, dz: m.dz, target, mesh, life: 5, t: 0, id: m.id });
    SND.boom(from ? camera.position.distanceTo(from.model.group.position) : 60);
    if (target === game.player) incoming();
  } else if (m.k === 'spud') {
    if (game.online && from) addSpud({ id: m.id, x: m.x, y: m.y, z: m.z, h: m.h, up: m.up, v: m.v, owner: from, target });
  } else if (m.k === 'spudHit') {
    const s = game.spuds.find(s => s.id === m.id); if (s) endSpud(s);
  } else if (m.k === 'megHit') {
    const i = game.balls.findIndex(b => b.id === m.id); if (i >= 0) { const b = game.balls[i]; sparks(b.x, b.y, b.z, 20, '#ffb02e', 7); scene.remove(b.mesh); game.balls.splice(i, 1); }
  }
}
function onlineFinished() {
  SND.fanfare(); flash('Finished!', 2.5); game.mode = 'finished';
  game.newBest = saveBestLap(game.player);
}
function onlineResults(m) {
  lobby.results = m;
  for (const res of m.results) { const r = byId(res.id); if (r && res.ms != null) { r.finished = true; r.finishTime = res.ms / 1000; } }
  if (m.final) { lobby.phase = 'lobby'; drawLobby(); }
  if (!game.online || !game.player) return;
  if (!game.player.finished && !m.final) return;
  if (m.final && !game.player.finished) { game.mode = 'finished'; }
  const list = m.results, mine = list.findIndex(x => x.id === game.myId);
  $('res-title').textContent = mine === 0 && game.player.finished ? 'Winner!' : mine >= 0 && game.player.finished ? ord(mine + 1) + ' place' : 'Race over';
  $('res-list').innerHTML = ''; $('res-sub').textContent = track.def.name;
  list.forEach((x, n) => {
    const li = document.createElement('li'); if (x.id === game.myId) li.className = 'me';
    const a = document.createElement('b'); a.textContent = x.ms == null ? '–' : ord(n + 1);
    const b = document.createElement('span'); b.textContent = x.name + ' · ' + (CARS[x.car] || CARS.mercedes).name;
    const c = document.createElement('em'); c.textContent = (x.ms == null ? (x.bot ? 'Still going' : 'Did not finish') : fmt(x.ms / 1000)) + (m.final && x.pts ? ' +' + x.pts : '');
    li.append(a, b, c); $('res-list').append(li);
  });
  if (!m.final) { const li = document.createElement('li'); li.textContent = 'Others still racing…'; $('res-list').append(li); }
  const lt = game.player.lapTimes, best = lt.length ? Math.min(...lt) : NaN;
  $('res-laps').innerHTML = lt.map((t, n) => `<span class="${t === best ? 'best' : ''}">Lap ${n + 1} <b>${fmt(t)}</b></span>`).join('');
  $('res-best').textContent = game.newBest ? 'New best lap!' : '';
  $('again').textContent = 'Back to lobby'; $('change').textContent = 'Leave';
  show('results', true); show('pad', false);
}

// ---------- main loop ----------
const menuFocus = new THREE.Vector3();
function step(dt) {
  if (game.mode === 'menu' || game.mode === 'lobby') { const t = performance.now() / 1000; menuCamera(dt); world.update(dt, t); moods.update(dt, camera, menuFocus, renderer.getPixelRatio()); band?.update(t, dt); SND.bandTick(0, false); return; }
  if (game.mode === 'loading' || game.mode === 'paused') return;
  readInput(dt);
  const p = game.player;
  if (game.online) onlineClock();
  else if (game.mode === 'countdown') {
    game.count -= dt;
    const n = Math.ceil(game.count - .6);
    watchGas(game.count - .6);
    if (n !== game.beeped && n >= 0 && n <= 3) { game.beeped = n; if (n > 0) { SND.beep(false); flash(String(n), .9); } else goTime(); }
  }
  if (!game.online && (game.mode === 'race' || game.mode === 'finished')) game.t += dt;
  for (const r of game.racers) {
    if (r.remote) continue;
    if (r.isPlayer && !game.auto && !r.finished && r.rocket <= 0) { r.in.steer = (input.right ? 1 : 0) - (input.left ? 1 : 0); r.in.brake = !!input.brake; r.in.gas = !input.brake; }      // the car goes by itself
    else aiDrive(r, dt);
  }
  if (input.act) { input.act = false; if (p?.item || p?.roll > 0) input.use = p.roll <= 0; else input.fire = true; }      // one button: your power-up if you have one, or else a spud
  if (input.fire) { input.fire = false; if (p && !p.finished) fireSpud(p); }
  if (input.use) { input.use = false; if (p && !p.finished && !spendItem(p) && game.mode === 'race' && game.kind !== 'trial') SND.empty(); }
  for (const r of game.racers) if (!r.remote) updateDraft(r, dt);
  const sub = Math.max(3, Math.ceil(dt * 180)), h = dt / sub;   // keep the driving in real time even when the frame rate drops
  for (const r of game.racers) if (r.remote) followRemote(r);
  for (let s = 0; s < sub; s++) { for (const r of game.racers) if (!r.remote) drive(r, h); collide(); }
  if (game.online) sendState(dt);
  if ((game.mode === 'race' || game.mode === 'finished') && !game.noItems) { updateBoxes(dt); updateItems(dt); }
  updateBuns(dt);
  updateSpuds(dt); updateBand(dt);
  if (ghost && p.lap > 0) { const d = ghost.tick(game.t - p.lapStart, p); if (d !== null && ghost.best) { setText('h-gap', (d < 0 ? '−' : '+') + Math.abs(d).toFixed(1)); $('h-gap').className = d < 0 ? 'up' : 'down'; } }
  for (const r of game.racers) pose(r, dt);
  updateParticles(dt);
  for (let k = puffs.length - 1; k >= 0; k--) {
    const f = puffs[k]; f.life -= dt; f.m.position.addScaledVector(f.v, dt); f.v.multiplyScalar(Math.exp(-dt * 1.5)); f.m.scale.setScalar(1 + (2.2 - f.life) * 2.2); f.m.material.opacity = Math.max(0, f.life / 2.2 * .8);
    if (f.life <= 0) { scene.remove(f.m); f.m.geometry.dispose(); puffs.splice(k, 1); }
  }
  game.cannonTimer -= dt; if (game.cannonTimer <= 0) { game.cannonTimer = 6 + Math.random() * 8; fireCannon(); }
  world.update(dt, game.t);
  followCamera(dt, false); moods.update(dt, camera, p, renderer.getPixelRatio());
  for (const n of track.names) {
    const d = ((p.idx - n.i + N + N / 2) % N) - N / 2;
    if (d >= 0 && d < 4 && game.lastName !== n.i) {
      game.lastName = n.i; const el = $('place');
      el.textContent = n.name === 'Craigavon Bridge' ? (p.bk >= 0 ? 'Craigavon Bridge, lower deck' : 'Craigavon Bridge, upper deck') : n.name;
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    }
  }
  if (game.mode === 'race') $('wrong').hidden = !(p.wrong > .8);
  if (game.msgT > 0) { game.msgT -= dt; if (game.msgT <= 0) $('msg').classList.remove('pop'); }
  if (game.mode === 'finished' && !game.online) { game.endT -= dt; game.resT = (game.resT || 0) - dt; if (game.endT <= 0 && game.resT <= 0) { game.resT = .5; showResults(); } }
  SND.engineUpdate(p.speed, p.spec.top, p.air ? 0 : p.sliding, p.boost > 0 || p.rocket > 0, p.wall > 0 ? Math.min(1, p.speed / 20) : 0, !!p.in.gas);
  updateHud(false);
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (window.__DK && window.__DK.hold) { last = now; return; }
  const raw = (now - last) / 1000, dt = Math.min(.1, Math.max(0, raw)); last = now;
  if (game.mode === 'race' || game.mode === 'finished') quality.frame(raw);
  step(dt); SND.musicTick();
  if (!(window.__DK && window.__DK.noRender)) draw();
}
const sunAt = new THREE.Vector3();
function draw() { post.on = quality.post; post.glow = moods.look.glow; post.tint.set(...moods.look.tint);
  // where the sun is on the screen, for the beams of light (fading out as it leaves the picture)
  sunAt.copy(U.uSun.value).multiplyScalar(1000).add(camera.position).project(camera); const off = Math.max(Math.abs(sunAt.x), Math.abs(sunAt.y));
  post.sun.set(sunAt.x / 2 + .5, sunAt.y / 2 + .5, sunAt.z < 1 ? moods.look.rays * clamp(1.6 - off, 0, 1) : 0); post.render(scene, camera);
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); post.resize(); camera.aspect = w / h; camera.fov = baseFov(); camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- buttons ----------
// online is the main way to play; solo is the main button only when there's no room to join
let canOnline = false;
function play() { SND.unlock(); if (canOnline) toLobby(); else toSolo(); }
function soloFromLobby() { NET.disconnect(); lobby.status = 'offline'; lobby.players = []; game.mode = 'menu'; toSolo(); }

// a track's shape, drawn from its waypoints
function outline(id) {
  const w = TRACKS[id].waypoints, xs = w.map(q => q[0]), zs = w.map(q => q[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), k = 40 / Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0), f = (v) => v.toFixed(1);
  const p = w.map(q => [4 + (q[0] - x0) * k, 4 + (q[1] - z0) * k]), mid = (a, b) => f((a[0] + b[0]) / 2) + ' ' + f((a[1] + b[1]) / 2), n = p.length;
  const wd = 8 + (Math.max(...xs) - x0) * k, hh = 8 + (Math.max(...zs) - z0) * k;
  return `<svg viewBox="0 0 ${f(wd)} ${f(hh)}" aria-hidden="true"><path d="M${mid(p[n - 1], p[0])}${p.map((q, i) => `Q${f(q[0])} ${f(q[1])} ${mid(q, p[(i + 1) % n])}`).join('')}Z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/></svg>`;
}

// the solo screen: what kind of race, how hard, and when
const KINDS = { cup: ['Grand Prix', 'All four tracks, from a summer\'s day in Derry to Christmas Eve on the mountain. Most points wins the cup'], race: ['One race', 'Three laps against five local drivers'], trial: ['Time trial', 'You against the clock, and the ghost of your best lap'] };
function toSolo() {
  try { const o = JSON.parse(store('wcgp-solo') || '{}'); if (KINDS[o.kind]) game.solo.kind = o.kind; if (LEVELS[o.level]) game.solo.level = o.level; if (MOODS[o.mood]) game.solo.mood = o.mood; if (TRACKS[o.track]) game.solo.track = o.track; } catch (e) { }
  show('menu', false); show('lobby', false); show('solo', true); drawSolo();
}
function drawSolo() {
  const o = game.solo, chips = (id, list, cur) => { $(id).innerHTML = list.map(([k, name]) => `<button class="rbtn" data-v="${k}" aria-pressed="${String(k) === String(cur)}">${name}</button>`).join(''); };
  chips('s-kind', Object.entries(KINDS).map(([k, v]) => [k, v[0]]), o.kind); $('s-what').textContent = KINDS[o.kind][1];
  const cups = [0, 1, 2].map(l => parseInt(store('wcgp-cup-' + l)));
  chips('s-level', LEVELS.map((n, l) => [l, n + (cups[l] >= 1 ? `<i class="cup c${cups[l]}" title="${['Gold', 'Silver', 'Bronze'][cups[l] - 1]} cup"></i>` : '')]), o.level);
  chips('s-track', TRACK_KEYS.map(k => [k, outline(k) + '<span>' + TRACKS[k].name + '</span>']), o.track); $('s-where').textContent = TRACKS[o.track].blurb;
  chips('s-mood', [['own', 'Its own'], ['day', 'Day'], ['sunset', 'Sunset'], ['halloween', 'Spooky'], ['christmas', 'Snowy']], o.mood);
  $('s-levelbox').hidden = o.kind === 'trial'; $('s-moodbox').hidden = $('s-trackbox').hidden = o.kind === 'cup'; $('s-namebox').hidden = !(o.kind === 'trial' && canOnline);
  $('sname').value = myName();
  const g = o.kind === 'trial' && loadGhost(store, o.track); $('s-ghost').textContent = g ? 'Ghost to beat: ' + fmt(g.ms / 1000) + ' in the ' + CARS[g.car].name : '';
  if (game.mode === 'menu' && track.id === o.track) setMood(MOODS[o.mood] ? o.mood : track.def.mood);
}
for (const [id, k] of [['s-kind', 'kind'], ['s-level', 'level'], ['s-mood', 'mood'], ['s-track', 'track']]) $(id).addEventListener('click', (e) => {
  const v = e.target.closest('[data-v]')?.dataset.v; if (v === undefined) return;
  game.solo[k] = k === 'level' ? +v : v; store('wcgp-solo', JSON.stringify(game.solo)); if (k === 'track' && track.id !== v) return withTrack(v, () => { drawSolo(); $(id).querySelector(`[data-v="${v}"]`)?.focus(); }); drawSolo(); $(id).querySelector(`[data-v="${v}"]`)?.focus();
});
$('s-go').addEventListener('click', () => { game.cup = null; if (game.solo.kind === 'cup') newCup(); else withTrack(game.solo.track, () => startRace(game.car, game.solo.kind, game.solo.mood)); });
$('s-back').addEventListener('click', () => { show('solo', false); show('menu', true); });
$('sname').addEventListener('change', () => store('wcgp-name', $('sname').value.trim().slice(0, 12)));
$('sname').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

// the fastest laps anyone has set, kept by the room
let recTrack = 'derry';
async function showRecords() {
  show('records', true); $('rec-track').textContent = TRACKS[recTrack].name; $('rec-list').innerHTML = ''; $('rec-note').textContent = 'Loading…';
  const want = recTrack, list = await NET.records(want); if (want !== recTrack) return;
  $('rec-note').textContent = !list ? 'Can\'t reach the board just now' : list.length ? 'Set in the time trial' : 'Nobody yet. Set one in the time trial';
  (list || []).slice(0, 10).forEach((x, n) => {
    const li = document.createElement('li'), a = document.createElement('b'), b = document.createElement('span'), c = document.createElement('em');
    a.textContent = n + 1; b.textContent = x.name + ' · ' + (CARS[x.car]?.name || ''); c.textContent = fmt(x.ms / 1000); li.append(a, b, c); $('rec-list').append(li);
  });
}
for (const [id, d] of [['rec-prev', -1], ['rec-next', 1]]) $(id).addEventListener('click', () => { recTrack = TRACK_KEYS[(TRACK_KEYS.indexOf(recTrack) + d + TRACK_KEYS.length) % TRACK_KEYS.length]; showRecords(); });
$('recbtn').addEventListener('click', () => { recTrack = track.id; showRecords(); }); $('rec-close').addEventListener('click', () => show('records', false));
$('go').addEventListener('click', play);
$('solobtn').addEventListener('click', () => { SND.unlock(); toSolo(); });
$('lsolo').addEventListener('click', soloFromLobby);
$('again').addEventListener('click', raceAgain);
$('change').addEventListener('click', () => { if (game.online) { NET.disconnect(); game.online = false; } toMenu(); });
$('quit').addEventListener('click', () => { pause(false); if (game.online) toLobby(); else toMenu(); });
$('lstart').addEventListener('click', () => NET.send({ t: 'start' }));
for (const [id, d] of [['ltprev', -1], ['ltnext', 1]]) $(id).addEventListener('click', () => NET.send({ t: 'track', id: TRACK_KEYS[(TRACK_KEYS.indexOf(lobby.track) + d + TRACK_KEYS.length) % TRACK_KEYS.length] }));
$('lbots').addEventListener('click', () => NET.send({ t: 'bots', on: !lobby.bots }));
$('lback').addEventListener('click', () => { NET.disconnect(); lobby.status = 'offline'; toMenu(); });
$('lname').addEventListener('change', () => { const v = $('lname').value.trim().slice(0, 12); store('wcgp-name', v); NET.updateMe({ name: v || 'Driver' }); });
$('lname').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
for (const [id, d] of [['lprev', -1], ['lnext', 1]]) $(id).addEventListener('click', () => { cycleCar(d); $('lcarname').textContent = CARS[game.car].name; NET.updateMe({ car: game.car }); });
$('resume').addEventListener('click', () => pause(false));
$('restart').addEventListener('click', () => { pause(false); if (!game.online) startRace(game.car, game.kind, moods.key); });
$('helpbtn').addEventListener('click', () => show('helpsheet', true));
$('helpclose').addEventListener('click', () => show('helpsheet', false));
$('pausebtn').addEventListener('click', () => { if (game.mode === 'race' || game.mode === 'countdown') pause(true); });
function setMute(m) { game.muted = m; SND.setMuted(m); for (const b of document.querySelectorAll('.mute')) { b.setAttribute('aria-pressed', String(m)); b.textContent = m ? 'Sound off' : 'Sound on'; } store('wcgp-muted', m ? '1' : '0'); }
for (const b of document.querySelectorAll('.mute')) b.addEventListener('click', () => setMute(!game.muted));
function toMenu() {
  game.mode = 'menu'; game.online = false; game.cup = null; SND.stopEngine(); SND.playTune('menu'); clearRace(); game.kind = 'race'; resetBand(); show('solo', false); show('results', false); show('hud', false); show('pad', false); show('lobby', false); show('menu', true);
  $('again').textContent = 'Race again'; $('change').textContent = 'Change car';
  showCar(game.car);
}

// ---------- boot ----------
function boot(saved) {
  if (saved && saved.car && CARS[saved.car]) game.car = saved.car;
  setMute(store('wcgp-muted') === '1');
  resize();
  requestAnimationFrame(() => setTimeout(() => {
    setTrack(new URLSearchParams(location.search).get('track') || 'derry'); quality = makeQuality(renderer, world.sun, store, resize);
    buildMenu();
    const ready = () => { if (game.mode === 'loading') { game.mode = 'menu'; show('loading', false); show('menu', true); } };
    NET.available().then(ok => { canOnline = ok; $('golabel').textContent = ok ? 'Race online' : 'Press Start'; $('solobtn').hidden = $('recbtn').hidden = !ok; ready(); });
    setTimeout(ready, 2500);      // on a slow connection, let them in to play solo meanwhile
    SND.setMusic(true);
    requestAnimationFrame(frame);
  }, 30));
}
window.claude?.hot?.snapshot?.(() => ({ car: game.car }));
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});

// hooks for automated testing
window.__DK = { game, step, startRace, toLobby, lobby, remotes, NET, render: draw, setTrack, get world() { return world; }, post, setMood, camera, scene, get track() { return track; }, toMenu, showResults, resize, useItem, spinOut, fireSpud, input, get band() { return band; }, get moods() { return moods; }, get quality() { return quality; }, get ghost() { return ghost; }, spendItem, renderer };

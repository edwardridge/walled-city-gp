// Turns a track's waypoints (tracks.js) into the road everything else works from: evenly spaced samples, bridges, ramps,
// boost pads, buns to pick up, and the shape of the land with the road cut into it.
import * as THREE from '../lib/three.module.min.js';
import { TRACKS, smooth, lerp } from './tracks.js';

// The tracks are laid out in tracks.js at drawing size, and so is their scenery. The race is run at SCALE times that, so the
// same layout has longer straights and bigger bends. Roads grow a bit less (ROAD), so there's room for a line but not to wander.
export const SCALE = 1.5, ROAD = 1.2;
const STEP = 2;
export const SPACING = STEP * SCALE;       // metres between samples in the race

// The race's track, with the drawing-size one it came from as .base (world.js builds from that, then grows what it built)
export function buildTrack(id) {
  const b = layOut(id), S = SCALE, up = (l) => l.map(v => v * S), wide = (l) => l.map(q => ({ ...q, lat: q.lat * S }));
  const { lower: L } = b;
  return {
    ...b, base: b, length: b.length * S, P: b.P.map(p => p.clone().multiplyScalar(S)), W: up(b.W), Y: up(b.Y), YP: up(b.YP), K: b.K.map(k => k / S),
    ramps: b.ramps.map(q => ({ ...q, h: q.h * S })), pads: wide(b.pads), boxes: wide(b.boxes), buns: wide(b.buns),
    lower: { ...L, offAt: (k) => L.offAt(k) * S, width: L.width * S, lowY: L.lowY * S },
    center: b.def.center.map(v => v * S), view: b.def.view.map(v => v * S),
    near: (x, z, reach, from) => { const n = b.near(x / S, z / S, reach, from); return n && { i: n.i, d: n.d * S }; },
    nearest: (x, z) => b.nearest(x / S, z / S), groundHeight: (x, z) => b.groundHeight(x / S, z / S) * S,
  };
}

function layOut(id) {
  const thin = ROAD / SCALE;
  const def = TRACKS[id], WAYPOINTS = def.waypoints;
  const nW = WAYPOINTS.length;
  const pts = WAYPOINTS.map(w => new THREE.Vector3(w[0], w[2], w[1]));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
  const length = curve.getLength();
  const N = Math.round(length / STEP);
  const P = [], T = [], R = [], W = [], Z = [], Y = [];
  const names = [];
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const t = curve.getUtoTmapping(u);
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const tx = tan.x, tz = tan.z, tl = Math.hypot(tx, tz) || 1;
    const seg = t * nW, i0 = Math.floor(seg) % nW, i1 = (i0 + 1) % nW, f = seg - Math.floor(seg);
    P.push(new THREE.Vector3(p.x, p.y, p.z));
    T.push({ x: tx / tl, z: tz / tl });
    R.push({ x: -tz / tl, z: tx / tl });
    W.push(thin * lerp(WAYPOINTS[i0][3], WAYPOINTS[i1][3], smooth(0, 1, f)));
    Z.push(f < 0.5 ? WAYPOINTS[i0][4] : WAYPOINTS[i1][4]);
    Y.push(p.y);
  }
  // bridges are wherever the road is over the river
  const bridge = P.map((p, i) => def.water(p.x, p.z) || !!def.bridgeZones?.includes(Z[i]));
  const surf = Z.map(z => def.zones[z][0]), edge = Z.map(z => def.zones[z][1]), grip = Z.map(z => def.grip?.[z] || 1);
  if (def.lower) for (let i = 0; i < N; i++) if (bridge[i]) Z[i] = 'bridge';

  // nearest sample to each named waypoint
  const nearest = (x, z) => { let b = 0, bd = 1e9; for (let i = 0; i < N; i++) { const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  WAYPOINTS.forEach(w => { if (w[5]) names.push({ i: nearest(w[0], w[1]), name: w[5] }); });

  // curvature, from heading change over 12 m
  const K = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = T[(i - 3 + N) % N], b = T[(i + 3) % N];
    let d = Math.atan2(b.x, b.z) - Math.atan2(a.x, a.z);
    while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    K[i] = Math.abs(d) / (6 * STEP);
  }

  // kicker ramps: physics heights include them
  const YP = Y.slice();
  const ramps = def.ramps.map(([x, z, h]) => ({ i: nearest(x, z), len: 4, h }));
  for (const q of ramps) for (let k = 0; k < q.len; k++) YP[(q.i + k) % N] += q.h * (k + 1) / q.len;

  // boost pads: [x, z near], lateral offset
  const pads = def.pads.map(([x, z, lat]) => ({ i: nearest(x, z), lat: lat * thin }));

  // ---- Craigavon Bridge's lower deck: a second road that splits off before the bridge
  // and rejoins after it. Its samples are appended after the main loop's N samples,
  // and branch sample k runs alongside main sample lower.a + k.
  let lower = { a: -1e6, b: 0, M: 0, start: N, offAt: () => 0, width: 9, fork: -100, side: -1 };      // tracks with no second road
  if (def.lower) {
  const cb = []; for (let i = Math.floor(N / 3); i < N; i++) if (bridge[i]) cb.push(i);
  const LOW_Y = 2.0, OFF = 13, FORK = 22, LW = 9 * thin, SIDE = -1;   // SIDE -1: the lower road runs on the left, round the outside of the bend
  const a = cb[0] - 40, b = cb[cb.length - 1] + 40, M = b - a + 1;
  const wIn = cb[0] - a, wOut = cb[cb.length - 1] - a;      // where the water starts and ends, in branch samples
  const offAt = (k) => {
    let o = OFF * smooth(0, FORK, k) * smooth(M - 1, M - 1 - FORK, k);
    o *= 1 - smooth(wIn - 6, wIn + 12, k) * (1 - smooth(wOut - 12, wOut + 6, k));
    return o;
  };
  const dropAt = (k) => smooth(FORK - 2, wIn - 6, k) * smooth(M - 1 - (FORK - 2), wOut + 6, k);
  lower = { a, b, M, start: N, offAt, dropAt, width: LW, fork: FORK, lowY: LOW_Y, side: SIDE };
  for (let k = 0; k < M; k++) {
    const m = a + k, o = offAt(k);
    const p = new THREE.Vector3(P[m].x + R[m].x * o * SIDE, 0, P[m].z + R[m].z * o * SIDE);
    p.y = Y[m] + (LOW_Y - Y[m]) * dropAt(k);
    P.push(p); Y.push(p.y); W.push(LW); Z.push('lower');
  }
  for (let k = 0; k < M; k++) {
    const g = N + k, p0 = P[N + Math.max(0, k - 1)], p1 = P[N + Math.min(M - 1, k + 1)];
    const dx = p1.x - p0.x, dz = p1.z - p0.z, l = Math.hypot(dx, dz) || 1;
    T.push({ x: dx / l, z: dz / l }); R.push({ x: -dz / l, z: dx / l });
    bridge.push(def.water(P[g].x, P[g].z)); surf.push('asphalt'); edge.push('kerb'); grip.push(1);
  }
  pads.push({ i: N + Math.round((wIn + wOut) / 2) + 6, lat: 0 });   // a boost pad under the bridge, to make the lower deck worth it
  }
  const M = lower.M, LW = lower.width;
  const Kb = new Float32Array(N + M); Kb.set(K); for (let k = 0; k < M; k++) Kb[N + k] = K[lower.a + k];
  const YPb = YP.concat(Y.slice(N));

  // spatial hash of samples for fast "how far is the road" lookups
  const CELL = 16, hash = new Map();
  const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;
  for (let i = 0; i < N + M; i++) {
    const k = key(Math.floor(P[i].x / CELL), Math.floor(P[i].z / CELL));
    if (!hash.has(k)) hash.set(k, []);
    hash.get(k).push(i);
  }
  // nearest road sample within ~2 cells; returns {i, d} or null
  function near(x, z, reach = 2, from = 0) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = -1, bd = 1e18;
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) {
      const l = hash.get(key(cx + a, cz + b)); if (!l) continue;
      for (const i of l) { if (i < from) continue; const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    }
    return best < 0 ? null : { i: best, d: Math.sqrt(bd) };
  }

  // where the marching band (or the sheep) cross
  const parade = def.parade ? { i: nearest(def.parade.x, def.parade.z), gap: 4, kind: def.parade.kind } : null;

  // power-up boxes and buns: { g: sample, lat }
  const boxes = def.boxes.flatMap(([x, z, lats]) => { const g = x === 'lower' ? lower.start + Math.round((M - 1) / 2) : nearest(x, z); return lats.map(lat => ({ g, lat: lat * thin })); });
  // and a row of three in the middle of each long stretch without any
  {
    const at = [...new Set(boxes.map(q => q.g).filter(g => g < N))].sort((a, b) => a - b);
    if (M) at.push(lower.a + Math.round(M / 2)); at.sort((a, b) => a - b);
    at.forEach((g, n) => {
      const gap = (at[(n + 1) % at.length] - g + N) % N || N, rows = Math.floor(gap / 105);
      for (let k = 1; k <= rows; k++) { let i = Math.round(g + gap * k / (rows + 1)) % N; while (ramps.some(q => Math.abs(((i - q.i + N * 1.5) % N) - N / 2) < 14) || Math.min(i, N - i) < 12) i = (i + 5) % N; for (const l of [-.55, 0, .55]) boxes.push({ g: i, lat: l * W[i] / 2 }); }
    });
  }
  const buns = [], busy = (i) => [...ramps.map(q => q.i), ...boxes.map(q => q.g)].some(q => Math.abs(((i - q + N * 1.5) % N) - N / 2) < 9);
  for (let n = 0, i = 22; i < N - 20; n++, i += 31) {
    if (busy(i) || busy(i + 8)) continue;
    // a row of four that slants across the road, always inside its edges
    const far = W[i] / 2 - 2.2, from = [-.8, .7, 0, -.4, .9][n % 5] * far, slant = [.35, -.4, 0, .3, -.35][n % 5] * far;
    for (let k = 0; k < 4; k++) buns.push({ g: i + k * 3, lat: Math.max(-far, Math.min(far, from + slant * k / 3)) });
  }
  if (M) for (let k = Math.round(M * .3); k < M * .7; k += 5) if (Math.abs(k - M / 2) > 5) buns.push({ g: N + k, lat: 2.2 * Math.sin(k) });

  // land height with the roads cut in
  function groundHeight(x, z) {
    const b = def.base(x, z);
    const n = near(x, z, 3);
    if (!n || bridge[n.i]) return b;
    const half = W[n.i] / 2;
    const t = smooth(half + 3.5, half + 30, n.d);
    let h = lerp(Y[n.i] - 0.05, b, t);
    // beside Craigavon's lower road the ground drops to its level (the upper road stands on a wall)
    const l = M ? near(x, z, 2, N) : null;
    if (l && !bridge[l.i] && l.d < LW / 2 + 11 && Y[l.i] < h - .3) h = Math.min(h, Y[l.i] - .1);
    return h;
  }

  return { id, def, surf, edge, grip, ramps, boxes, buns, N, P, T, R, W, Z, Y, YP: YPb, K: Kb, bridge, parade, names, pads, near, nearest, groundHeight, length, lower };
}

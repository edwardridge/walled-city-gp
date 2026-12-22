// The race track: a loop through cartoon Derry, plus the shape of the land around it.
// Coordinates are metres. x runs east, z runs south (so north is -z), y is up.
import * as THREE from '../lib/three.module.min.js';

// [x, z, height, road width, zone, place name shown when you pass]
export const WAYPOINTS = [
  [-86, 22, 2.2, 28, 'square', 'Guildhall Square'],
  [-72, 0, 2.2, 22, 'square'],
  [-56, -16, 2.8, 12, 'street'],
  [-34, -30, 4.4, 9, 'street', 'Peace Bridge'],
  [-4, -20, 5.6, 9, 'street'],
  [24, -36, 4.4, 9, 'street'],
  [50, -50, 3.0, 12, 'street'],
  [86, -64, 3.2, 22, 'ebrington', 'Ebrington Square'],
  [128, -52, 3.4, 22, 'ebrington'],
  [144, -12, 3.4, 22, 'ebrington'],
  [114, 22, 3.0, 14, 'street'],
  [76, 62, 2.4, 14, 'riverside', 'The Waterside'],
  [66, 130, 2.4, 14, 'riverside'],
  [80, 196, 4.0, 14, 'riverside'],
  [58, 250, 7.0, 15, 'street'],
  [22, 268, 8.4, 15, 'street', 'Craigavon Bridge'],
  [-20, 268, 8.4, 15, 'street'],
  [-56, 262, 8.0, 14, 'street'],
  [-86, 238, 8.6, 14, 'street', 'Carlisle Road'],
  [-108, 202, 10.0, 13, 'street'],
  [-124, 168, 11.6, 12, 'street', 'Ferryquay Gate'],
  [-140, 144, 12.8, 12, 'walls'],
  [-160, 122, 13.0, 13, 'walls'],
  [-184, 117, 13.0, 13, 'diamond', 'The Diamond'],
  [-203, 96, 13.0, 13, 'diamond'],
  [-187, 74, 13.0, 13, 'diamond'],
  [-164, 76, 12.8, 13, 'walls', 'Shipquay Street'],
  [-144, 68, 11.0, 12, 'walls'],
  [-123, 59, 7.2, 12, 'walls'],
  [-104, 46, 3.4, 24, 'square'],
];

export const DIAMOND = { x: -184, z: 95 };
export const WALL = { x: -170, z: 106, rx: 66, rz: 77 };
export const SPACING = 2;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

export function riverX(z) { return 5 * Math.sin(z / 160) + 3 * Math.sin(z / 61 + 1); }
export const RIVER_HALF = 36;

// 0 at the middle of the walled city, 1 on the line of the walls
export function wallE(x, z) {
  const dx = (x - WALL.x) / WALL.rx, dz = (z - WALL.z) / WALL.rz;
  return Math.sqrt(dx * dx + dz * dz);
}

// Height of the land before the roads are cut in
export function baseHeight(x, z) {
  const rd = Math.abs(x - riverX(z));
  const land = smooth(RIVER_HALF - 6, RIVER_HALF + 16, rd);
  let h = lerp(-4, 2.2, land);
  // Waterside rises to the east, Creggan rises to the west
  if (x > 0) h += Math.max(0, x - 165) * 0.075 + Math.max(0, x - 420) * 0.06;
  else h += Math.max(0, -x - 245) * 0.09 + Math.max(0, -x - 460) * 0.05;
  // gentle rolling
  if (land > 0.5) h += (Math.sin(x / 47) * Math.cos(z / 39) + Math.sin(x / 113 + z / 91)) * 1.2 * land * Math.min(1, Math.abs(x) / 150);
  // the walled city sits on its hill
  const e = wallE(x, z);
  h = lerp(13, h, smooth(1.0, 1.6, e));
  // far north, the Foyle opens out towards the lough
  if (z < -420) h = lerp(h, -4, smooth(-420, -700, z) * (1 - smooth(80, 260, Math.abs(x - riverX(z)))));
  return h;
}

export function overWater(x, z) { return Math.abs(x - riverX(z)) < RIVER_HALF + 4; }

export function buildTrack() {
  const nW = WAYPOINTS.length;
  const pts = WAYPOINTS.map(w => new THREE.Vector3(w[0], w[2], w[1]));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
  const length = curve.getLength();
  const N = Math.round(length / SPACING);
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
    W.push(lerp(WAYPOINTS[i0][3], WAYPOINTS[i1][3], smooth(0, 1, f)));
    Z.push(f < 0.5 ? WAYPOINTS[i0][4] : WAYPOINTS[i1][4]);
    Y.push(p.y);
  }
  // bridges are wherever the road is over the river
  const bridge = P.map(p => overWater(p.x, p.z));
  for (let i = 0; i < N; i++) if (bridge[i]) Z[i] = 'bridge';

  // nearest sample to each named waypoint
  const nearest = (x, z) => { let b = 0, bd = 1e9; for (let i = 0; i < N; i++) { const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  WAYPOINTS.forEach(w => { if (w[5]) names.push({ i: nearest(w[0], w[1]), name: w[5] }); });

  // curvature, from heading change over 12 m
  const K = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = T[(i - 3 + N) % N], b = T[(i + 3) % N];
    let d = Math.atan2(b.x, b.z) - Math.atan2(a.x, a.z);
    while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    K[i] = Math.abs(d) / (6 * SPACING);
  }

  // the kicker ramp just outside Shipquay Gate: physics heights include it
  const YP = Y.slice();
  const rampAt = nearest(-114, 52);
  const ramp = { i: rampAt, len: 4, h: 1.4 };
  for (let k = 0; k < ramp.len; k++) YP[(rampAt + k) % N] += ramp.h * (k + 1) / ramp.len;

  // boost pads: [x, z near], lateral offset, sample count
  const padDefs = [[70, 100, -3], [74, 170, 3], [0, 268, 0], [-150, 70, 0], [118, -60, -4]];
  const pads = padDefs.map(([x, z, lat]) => ({ i: nearest(x, z), lat }));

  // ---- Craigavon Bridge's lower deck: a second road that splits off before the bridge
  // and rejoins after it. Its samples are appended after the main loop's N samples,
  // and branch sample k runs alongside main sample lower.a + k.
  const cb = []; for (let i = Math.floor(N / 3); i < N; i++) if (bridge[i]) cb.push(i);
  const LOW_Y = 2.0, OFF = 13, FORK = 22, LW = 9, SIDE = -1;   // SIDE -1: the lower road runs on the left, round the outside of the bend
  const a = cb[0] - 40, b = cb[cb.length - 1] + 40, M = b - a + 1;
  const wIn = cb[0] - a, wOut = cb[cb.length - 1] - a;      // where the water starts and ends, in branch samples
  const offAt = (k) => {
    let o = OFF * smooth(0, FORK, k) * smooth(M - 1, M - 1 - FORK, k);
    o *= 1 - smooth(wIn - 6, wIn + 12, k) * (1 - smooth(wOut - 12, wOut + 6, k));
    return o;
  };
  const dropAt = (k) => smooth(FORK - 2, wIn - 6, k) * smooth(M - 1 - (FORK - 2), wOut + 6, k);
  const lower = { a, b, M, start: N, offAt, dropAt, width: LW, fork: FORK, lowY: LOW_Y, side: SIDE };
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
    bridge.push(overWater(P[g].x, P[g].z));
  }
  pads.push({ i: N + Math.round((wIn + wOut) / 2) + 6, lat: 0 });   // a boost pad under the bridge, to make the lower deck worth it
  const Kb = new Float32Array(N + M); Kb.set(K); for (let k = 0; k < M; k++) Kb[N + k] = K[a + k];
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

  // where the marching band crosses
  const parade = { i: nearest(135.5, -42), gap: 4 };

  // land height with the roads cut in
  function groundHeight(x, z) {
    const b = baseHeight(x, z);
    const n = near(x, z, 3);
    if (!n || bridge[n.i]) return b;
    const half = W[n.i] / 2;
    const t = smooth(half + 3.5, half + 30, n.d);
    let h = lerp(Y[n.i] - 0.05, b, t);
    // beside Craigavon's lower road the ground drops to its level (the upper road stands on a wall)
    const l = near(x, z, 2, N);
    if (l && !bridge[l.i] && l.d < LW / 2 + 11 && Y[l.i] < h - .3) h = Math.min(h, Y[l.i] - .1);
    return h;
  }

  return { N, P, T, R, W, Z, Y, YP: YPb, K: Kb, bridge, parade, names, ramp, pads, near, nearest, groundHeight, length, lower };
}

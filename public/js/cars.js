// The six cars: what they look like and how they drive.
import * as THREE from '../lib/three.module.min.js';
import { mat as flat, glowTex } from './kit.js';
import { share, clean } from './look.js';

// top: top speed (m/s), accel: pull, steer: turning, grip: how quickly the car stops sliding, mu: tyre grip (m/s²),
// mass: who wins a shove, boost: how long boosts last, driver: who drives it when the computer does
export const CARS = {
  daihatsu: {
    name: 'Daihatsu', driver: 'Wee Una', colour: '#f2c230',
    blurb: 'Quick off the line and great in the corners.',
    top: 29.6, accel: 19.1, steer: 1.4, grip: 1.3, mu: 20.8, mass: .7, boost: 1,
    stats: { Speed: 2, Accel: 5, Grip: 5, Weight: 1 },
  },
  mercedes: {
    name: 'Mercedes', driver: 'Big Frank', colour: '#efe3c2',
    blurb: 'Fastest on the straights, slow in the corners.',
    top: 36.1, accel: 10.9, steer: .82, grip: .85, mu: 15.6, mass: 1.75, boost: 1,
    stats: { Speed: 5, Accel: 2, Grip: 2, Weight: 5 },
  },
  nissan: {
    name: 'Nissan', driver: 'Shauna', colour: '#c8202f',
    blurb: 'All-rounder with the longest boosts.',
    top: 32.8, accel: 14.6, steer: 1.08, grip: 1.05, mu: 18.5, mass: 1, boost: 1.45,
    stats: { Speed: 3, Accel: 4, Grip: 3, Weight: 3 },
  },
  taxi: {
    name: 'Black Taxi', driver: 'Dessie', colour: '#3a4152',
    blurb: 'Knows every street in the town. Fast, and hard to shove.',
    top: 34.4, accel: 12.5, steer: .94, grip: .95, mu: 17.1, mass: 1.5, boost: 1.1,
    stats: { Speed: 4, Accel: 3, Grip: 2, Weight: 4 },
  },
  poke: {
    name: 'Poke Van', driver: 'Concepta', colour: '#ff9fc0',
    blurb: 'Ice cream in a hurry. Nippy for a van, with a long boost.',
    top: 31.1, accel: 16.6, steer: 1.2, grip: 1.1, mu: 19.1, mass: 1.35, boost: 1.3,
    stats: { Speed: 3, Accel: 4, Grip: 4, Weight: 3 },
  },
  tractor: {
    name: 'Tractor', driver: 'Farmer Hugh', colour: '#2f9e4b',
    blurb: 'Down from Donegal. Pulls like a train and nothing budges it.',
    top: 31.0, accel: 20.4, steer: 1.28, grip: 1.2, mu: 20.0, mass: 2.3, boost: .9,
    stats: { Speed: 2, Accel: 5, Grip: 4, Weight: 5 },
  },
};
export const CAR_KEYS = Object.keys(CARS);
// how big each one is: length and width in metres
const SIZE = { mercedes: [4.85, 1.9], daihatsu: [3.3, 1.56], nissan: [3.7, 1.68], taxi: [4.5, 1.8], poke: [4.3, 1.85], tractor: [3.7, 1.95] };

// Each paint, glass, chrome or rubber is a colour and a shine: 0 dull, up to 1 glossy, 2 mirror
const mat = (c, extra) => { const m = flat(c, extra); m.userData.gl ??= .75; return m; };
const shiny = (c, gl, extra = {}) => { const m = flat(c, { name: 'gl' + gl, ...extra }); m.userData.gl = gl; return m; };
const glass = () => shiny('#0d141b', .95), chromeMat = (c = '#d9dde0') => shiny(c, 1.8), dull = (c) => shiny(c, .12);

// The paint reflects the sky, the ground, and streets that slide past as you drive
const PAINT = clean(new THREE.MeshLambertMaterial({ vertexColors: true }));
PAINT.onBeforeCompile = (sh) => {
  share(sh); sh.vertexShader = 'attribute float gl; varying float vGl;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = gl;');
  sh.fragmentShader = 'varying float vGl;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
  { vec3 eye = normalize(cameraPosition - wPos), rf = reflect(-eye, wNor); float nv = max(0., dot(eye, wNor));
    float town = .5; if (uLite < .5) town = texture2D(uNoise, vec2(rf.x - rf.z, rf.y * .6) * .3 + wPos.xz * .006).r;
    vec3 env = mix(vec3(.05, .05, .055) + uSkyC * .12, skyAt(rf) * 1.05, smoothstep(-.03, .05, rf.y - .5 * smoothstep(.46, .56, town) * smoothstep(.55, .1, rf.y)));
    float g = min(vGl, 1.), m = max(0., vGl - 1.), k = clamp(g * (.05 + .7 * pow(1. - nv, 3.5)) + m * .75, 0., 1.);
    outgoingLight = mix(outgoingLight, env * mix(vec3(1.), diffuseColor.rgb * 1.3, m * .7), k);
    outgoingLight += uSunC * g * (pow(max(0., dot(rf, uSun)), 90.) * 1.5 + pow(max(0., dot(rf, uSun)), 12.) * .1) * uHaze; }
  #include <opaque_fragment>`);
};
const LAMP = clean(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#fff0c8', emissiveIntensity: .7 })), TAIL = clean(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ff2010', emissiveIntensity: .35 }));

// smooth across gentle bends, crisp at real edges
function crease(pos, limit = .62) {
  const n = pos.length / 9, fn = new Float32Array(n * 3), at = new Map(), out = new Float32Array(pos.length), a = new THREE.Vector3(), b = new THREE.Vector3(), key = (i) => Math.round(pos[i] * 500) + ',' + Math.round(pos[i + 1] * 500) + ',' + Math.round(pos[i + 2] * 500), keys = [];
  for (let f = 0; f < n; f++) {
    const i = f * 9; a.set(pos[i + 3] - pos[i], pos[i + 4] - pos[i + 1], pos[i + 5] - pos[i + 2]); b.set(pos[i + 6] - pos[i], pos[i + 7] - pos[i + 1], pos[i + 8] - pos[i + 2]); a.cross(b); const area = a.length() || 1; fn.set([a.x / area, a.y / area, a.z / area], f * 3);
    for (let v = 0; v < 3; v++) { const k = key(i + v * 3); keys.push(k); if (!at.has(k)) at.set(k, []); at.get(k).push(f, area); }
  }
  keys.forEach((k, v) => {
    const f = Math.floor(v / 3) * 3, l = at.get(k); let x = 0, y = 0, z = 0;
    for (let q = 0; q < l.length; q += 2) { const j = l[q] * 3; if (fn[f] * fn[j] + fn[f + 1] * fn[j + 1] + fn[f + 2] * fn[j + 2] > limit) { x += fn[j] * l[q + 1]; y += fn[j + 1] * l[q + 1]; z += fn[j + 2] * l[q + 1]; } }
    const d = Math.hypot(x, y, z) || 1; out.set([x / d, y / d, z / d], v * 3);
  });
  return out;
}

// Welds everything inside a group into one painted mesh (and one each for the head and tail lamps), so a car costs a handful of draws, not dozens
const welded = new Map();      // shapes are worked out once for each car
function weld(group, id) {
  if (!welded.has(id)) {
    group.updateMatrixWorld(true);
    const back = group.matrixWorld.clone().invert(), sets = [[], [], []];
    group.traverse(o => { if (o.isMesh) { const e = o.material.emissive; sets[e.r > .02 ? (e.g < e.r * .3 ? 2 : 1) : 0].push(o); } });
    welded.set(id, sets.map((list) => {
      if (!list.length) return null;
      const pos = [], nor = [], col = [], gl = [];
      for (const o of list) {
        const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld.clone().premultiply(back)), c = o.material.color, p = g.attributes.position.array;
        for (const v of p) pos.push(v); for (const v of crease(p)) nor.push(v);
        for (let k = 0; k < p.length / 3; k++) { col.push(c.r, c.g, c.b); gl.push(o.material.userData.gl ?? .1); }
      }
      const g = new THREE.BufferGeometry();
      for (const [name, a, n] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['gl', gl, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
      return g;
    }));
  }
  group.clear(); let tail = null;
  welded.get(id).forEach((g, n) => { if (!g) return; const m = new THREE.Mesh(g, n === 2 ? (tail = TAIL.clone()) : n ? LAMP : PAINT); m.castShadow = true; group.add(m); });
  return tail;
}

const B = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
// a side-on outline, [z, y, corner radius] from front to back, with wheel arches cut in the bottom
function outline(pts, arches = [], bot = pts[0][1]) {
  const s = new THREE.Shape(), n = pts.length;
  pts.forEach(([z, y, r = 0], i) => {
    if (!r || !i || i === n - 1) { i ? s.lineTo(z, y) : s.moveTo(z, y); return; }
    const to = ([a, b]) => { const d = Math.hypot(a - z, b - y), k = Math.min(r, d * .48) / d; return [z + (a - z) * k, y + (b - y) * k]; }, p = to(pts[i - 1]), q = to(pts[i + 1]);
    s.lineTo(...p); s.quadraticCurveTo(z, y, ...q);
  });
  for (const [z, cy, r] of [...arches].sort((a, b) => a[0] - b[0])) { const a = Math.asin(Math.max(-1, Math.min(1, (bot - cy) / r))); s.lineTo(z - Math.cos(a) * r, bot); s.absarc(z, cy, r, Math.PI - a, a, true); }
  return s;
}
// that outline given a width and rounded edges. taper: how much narrower it gets for each metre above y0
function slab(shape, w, m, { b = .07, taper = 0, y0 = 0, x = 0, seg = 2 } = {}) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(.001, w - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: seg, curveSegments: 7 });
  g.translate(0, 0, -Math.max(.001, w - 2 * b) / 2).rotateY(-Math.PI / 2);
  if (taper) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - taper * Math.max(0, p.getY(i) - y0))); }
  const o = new THREE.Mesh(g, m); o.position.x = x; return o;
}
const rbox = (w, h, d, m, x, y, z, b = .06) => slab(outline([[z + d / 2, y - h / 2], [z + d / 2, y + h / 2, b], [z - d / 2, y + h / 2, b], [z - d / 2, y - h / 2]]), w, m, { b, x });
// a pane of glass sitting just proud of the bodywork, from (z0, y0) up to (z1, y1)
function pane(z0, y0, z1, y1, w0, w1, m) {
  const L = Math.hypot(z1 - z0, y1 - y0), f = z0 > z1 || (z0 === z1 && z0 > 0) ? 1 : -1, nz = f * Math.abs(y1 - y0) / L * .02, ny = Math.abs(z1 - z0) / L * .02;
  const a = [-w0 / 2, y0 + ny, z0 + nz], b = [w0 / 2, y0 + ny, z0 + nz], c = [w1 / 2, y1 + ny, z1 + nz], d = [-w1 / 2, y1 + ny, z1 + nz], g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(f > 0 ? [...a, ...b, ...c, ...a, ...c, ...d] : [...a, ...c, ...b, ...a, ...d, ...c], 3)); return new THREE.Mesh(g, m);
}
// a cabin: roof and pillars in one piece, with glass laid on the front, the back and each side in a dark rubber seal
function cabin(body, m, w, pts, windows, { taper = .16, b = .07 } = {}) {
  const y0 = pts[0][1], wAt = (y) => w * (1 - taper * (y - y0)), n = pts.length, g = glass(), seal = dull('#101214');
  body.add(slab(outline(pts), w, m, { b, taper, y0 }));
  for (const [p, q] of [[pts[0], pts[1]], [pts[n - 1], pts[n - 2]]]) { const l = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; for (const [lo, hi, inset, mm, lift] of [[.07, .87, .15, seal, 0], [.11, .83, .22, g, 1]]) { const [az, ay] = l(lo), [bz, by] = l(hi), o = pane(az, ay, bz, by, wAt(ay) - inset, wAt(by) - inset, mm); if (lift) { o.position.set(0, .006, (p === pts[0] ? 1 : -1) * .008); } body.add(o); } }
  for (const q of windows) for (const side of [-1, 1]) for (const [mm, grow, out] of [[seal, .035, .008], [g, 0, .016]]) {
    const cz = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, v = q.map(([z, y]) => { const Z = z + Math.sign(z - cz) * grow, Y = y + Math.sign(y - cy) * grow; return [side * (wAt(Y) / 2 + out), Y, Z]; }), ge = new THREE.BufferGeometry(), [A, B2, C, D] = v;
    ge.setAttribute('position', new THREE.Float32BufferAttribute(side > 0 ? [...A, ...C, ...B2, ...A, ...D, ...C].slice() : [...A, ...B2, ...C, ...A, ...C, ...D], 3));
    // whichever way round the corners were given, face outwards
    const e = ge.attributes.position.array, nx = (e[4] - e[1]) * (e[8] - e[2]) - (e[5] - e[2]) * (e[7] - e[1]); if (nx * side < 0) for (const t of [0, 9]) for (let k = 0; k < 3; k++) { const x = e[t + 3 + k]; e[t + 3 + k] = e[t + 6 + k]; e[t + 6 + k] = x; }
    body.add(new THREE.Mesh(ge, mm));
  }
}
const lamp = (r, x, y, z, m, d = .08) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, d, 14), m); l.rotation.x = Math.PI / 2; l.position.set(x, y, z); return l; };
const HEAD = () => flat('#fff8e0', { emissive: '#8a7a50' }), REAR = () => flat('#c0302a', { emissive: '#4a0d0b' });

function wheel(r, w, rim = '#c9ccd0', lugs = false) {
  const g = new THREE.Group(), h = w / 2, prof = [[r * .6, -h], [r * .9, -h], [r * .98, -h * .72], [r, -h * .4], [r, h * .4], [r * .98, h * .72], [r * .9, h], [r * .6, h]].map(p => new THREE.Vector2(...p));
  const t = new THREE.Mesh(new THREE.LatheGeometry(prof, 16), dull('#1a1a1c')); t.rotation.z = Math.PI / 2; g.add(t);
  const metal = shiny(rim, 1.35), disc = new THREE.Mesh(new THREE.CylinderGeometry(r * .62, r * .62, w * .5, 16), dull('#2a2c30')), hub = new THREE.Mesh(new THREE.CylinderGeometry(r * .2, r * .2, w * 1.02, 10), metal); disc.rotation.z = hub.rotation.z = Math.PI / 2; g.add(disc, hub);
  for (const s of [-1, 1]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * .61, r * .05, 4, 14), metal); ring.rotation.y = Math.PI / 2; ring.position.x = s * h * .94; g.add(ring);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2, sp = B(w * .1, r * .52, r * .17, metal, s * h * .86, Math.cos(a) * r * .36, Math.sin(a) * r * .36); sp.rotation.x = a; g.add(sp); }
  }
  if (lugs) for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, l = B(w * .98, r * .1, r * .1, dull('#141416'), 0, Math.cos(a) * r * 1.01, Math.sin(a) * r * 1.01); l.rotation.x = a; g.add(l); }
  return g;
}

const parts = {}, part = (k, make) => parts[k] ||= make();
// Every model faces +z; y = 0 is the road.
export function buildCar(key) {
  const car = new THREE.Group();
  const body = new THREE.Group(); car.add(body);
  const wheels = [], front = [];
  let wheelR, track, base, exhaust;
  const addWheels = (r, wdt, xs, zf, zr, rim, lugs) => {
    for (const [z, isFront] of [[zf, true], [zr, false]]) if (z != null) for (const s of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(s * xs, r, z); car.add(pivot);
      const w = wheel(r, wdt, rim, lugs); w.userData.r = r; w.userData.id = 'w' + [r, wdt, rim, lugs]; pivot.add(w); wheels.push(w); if (isFront) front.push(pivot);
    }
  };
  const chrome = chromeMat(), trim = dull('#26282b');
  if (key === 'daihatsu') {
    // tall little kei hatchback, mustard yellow
    const paint = mat('#f0b81c');
    body.add(slab(outline([[1.6, .3], [1.66, .74, .16], [1.42, .97, .16], [.9, 1.02, .1], [-1.56, 1, .12], [-1.64, .3]], [[1.05, .32, .41], [-1.1, .32, .41]]), 1.52, paint, { b: .1 }));
    cabin(body, paint, 1.44, [[1.02, .97], [.56, 1.72, .16], [-1.34, 1.74, .18], [-1.58, .97]], [[[.78, 1.08], [.46, 1.58], [-.28, 1.6], [-.28, 1.08]], [[-.4, 1.08], [-.4, 1.6], [-1.22, 1.58], [-1.4, 1.08]]]);
    body.add(rbox(1.56, .2, .2, trim, 0, .4, 1.62), rbox(1.56, .2, .2, trim, 0, .4, -1.62), B(.8, .12, .04, trim, 0, .66, 1.66), B(1.54, .05, 2.6, trim, 0, .62, -.02));
    for (const s of [-1, 1]) body.add(lamp(.16, s * .52, .75, 1.63, HEAD()), lamp(.185, s * .52, .75, 1.62, chrome, .07), rbox(.2, .26, .06, REAR(), s * .6, .82, -1.62, .02), rbox(.1, .12, .16, paint, s * .82, 1.12, .72, .03), B(.04, .05, 1.5, trim, s * .5, 1.8, -.4));
    for (const z of [.2, -1]) body.add(B(1.1, .04, .06, trim, 0, 1.82, z));
    wheelR = .32; addWheels(.32, .24, .68, 1.05, -1.1); exhaust = new THREE.Vector3(.45, .34, -1.68);
  } else if (key === 'mercedes') {
    // vintage two-tone saloon: chocolate brown below the chrome line, cream above, upright grille and round lamps
    const upper = mat('#efe0b8'), lower = mat('#7d4524'), ar = [[1.5, .36, .45], [-1.5, .36, .45]];
    body.add(slab(outline([[2.4, .3], [2.42, .62, .06], [-2.42, .62, .06], [-2.36, .3]], ar), 1.86, lower, { b: .07 }));
    body.add(slab(outline([[2.36, .6], [2.36, .92, .14], [1, 1.04, .3], [-1.4, 1.03, .3], [-2.3, .93, .16], [-2.4, .6]], ar, .6), 1.84, upper, { b: .12 }));
    body.add(B(1.88, .05, 2.05, chrome, 0, .63, 0), B(1.87, .05, .42, chrome, 0, .63, 2.2), B(1.87, .05, .42, chrome, 0, .63, -2.2));
    cabin(body, upper, 1.62, [[.94, 1], [.4, 1.62, .2], [-1.12, 1.62, .26], [-1.62, 1]], [[[.7, 1.08], [.34, 1.5], [-.3, 1.52], [-.3, 1.08]], [[-.4, 1.08], [-.4, 1.52], [-1.02, 1.5], [-1.34, 1.08]]], { taper: .2, b: .1 });
    body.add(rbox(.56, .5, .14, chrome, 0, .82, 2.4, .04)); for (let k = 0; k < 5; k++) body.add(B(.04, .4, .06, dull('#3b3f44'), -.18 + k * .09, .8, 2.46));
    body.add(lamp(.03, 0, 1.12, 2.38, chrome, .03), B(.02, .1, .02, chrome, 0, 1.1, 2.38));
    for (const s of [-1, 1]) body.add(lamp(.17, s * .62, .82, 2.39, HEAD()), lamp(.2, s * .62, .82, 2.375, chrome), lamp(.1, s * .36, .72, 2.4, HEAD()), rbox(.3, .2, .08, REAR(), s * .68, .8, -2.38, .03), rbox(.1, .1, .16, chrome, s * .96, 1.1, .8, .03), B(.03, .03, 1.7, chrome, s * .83, 1.05, -.3));
    body.add(rbox(1.96, .17, .2, chrome, 0, .4, 2.46), rbox(1.96, .17, .2, chrome, 0, .4, -2.44));
    wheelR = .36; addWheels(.36, .26, .8, 1.5, -1.5, '#efe0b8'); exhaust = new THREE.Vector3(.6, .3, -2.45);
  } else if (key === 'taxi') {
    // black cab: tall upright cabin, orange light on the roof
    const paint = mat('#141923');
    body.add(slab(outline([[2.12, .3], [2.2, .74, .16], [2.02, 1.02, .2], [.8, 1.12, .2], [-1.9, 1.06, .2], [-2.2, .8, .2], [-2.2, .3]], [[1.4, .36, .46], [-1.35, .36, .46]]), 1.76, paint, { b: .13 }));
    cabin(body, paint, 1.64, [[.98, 1.04], [.62, 1.78, .2], [-1.45, 1.8, .34], [-1.94, 1.04]], [[[.76, 1.14], [.5, 1.64], [-.1, 1.66], [-.1, 1.14]], [[-.22, 1.14], [-.22, 1.66], [-.9, 1.66], [-.9, 1.14]], [[-1.02, 1.14], [-1.02, 1.64], [-1.4, 1.6], [-1.66, 1.14]]], { taper: .12, b: .1 });
    body.add(rbox(.6, .46, .12, chrome, 0, .82, 2.19, .04)); for (let k = 0; k < 6; k++) body.add(B(.035, .36, .06, dull('#2a2e34'), -.2 + k * .08, .82, 2.24));
    for (const s of [-1, 1]) body.add(lamp(.17, s * .6, .84, 2.15, HEAD(), .12), lamp(.2, s * .6, .84, 2.13, chrome, .12), rbox(.16, .32, .06, REAR(), s * .72, .84, -2.2, .02), rbox(.1, .14, .16, paint, s * .92, 1.2, .72, .03), B(.03, .03, 2.7, chrome, s * .86, 1.02, -.4));
    body.add(rbox(1.84, .16, .18, chrome, 0, .42, 2.24), rbox(1.84, .16, .18, chrome, 0, .42, -2.24));
    body.add(rbox(.66, .2, .26, flat('#ffa31a', { emissive: '#b85e00' }), 0, 1.9, .4, .05), B(.5, .16, .04, shiny('#f2c230', .3), 0, .6, -2.23), B(.5, .14, .04, shiny('#f4f4ee', .3), 0, .56, 2.27));
    wheelR = .36; addWheels(.36, .26, .76, 1.4, -1.35); exhaust = new THREE.Vector3(.5, .32, -2.3);
  } else if (key === 'poke') {
    // ice cream van: cream and pink, with a whopping great 99 on the roof
    const cream = mat('#fff0d6'), pink = mat('#ff86b0'), ar = [[1.3, .34, .43], [-1.25, .34, .43]];
    body.add(slab(outline([[2, .3], [2.06, .7, .14], [1.98, .9, .1], [-2.04, .9, .06], [-2.04, .3]], ar), 1.8, pink, { b: .1 }));
    cabin(body, cream, 1.74, [[1.98, .86], [1.05, 1.92, .3], [-1.9, 1.96, .16], [-2.03, .86]], [[[1.4, 1.12], [.92, 1.68], [.42, 1.72], [.42, 1.12]]], { taper: .07, b: .1 });
    for (const s of [-1, 1]) {
      body.add(B(.03, .56, 1.5, shiny('#9fe0ee', .9), s * .855, 1.44, -.85), B(.1, .05, 1.6, chrome, s * .88, 1.14, -.85));      // the serving hatch
      for (let k = 0; k < 6; k++) { const a = B(.36, .04, .27, k % 2 ? cream : pink, s * 1, 1.78, -.18 - k * .27); a.rotation.z = -s * .35; body.add(a); }      // striped awnings
      body.add(rbox(.3, .2, .08, HEAD(), s * .6, .74, 2.03, .03), rbox(.18, .3, .06, REAR(), s * .74, .78, -2.04, .02), rbox(.1, .2, .14, pink, s * .96, 1.2, 1.3, .03));
    }
    body.add(rbox(1.84, .16, .18, chrome, 0, .4, 2.08), rbox(1.84, .16, .18, chrome, 0, .4, -2.08), rbox(1.1, .42, .06, shiny('#ffd84a', .5), 0, 1.5, -2.02, .02), lamp(.22, 0, .72, 2.04, chrome, .05));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(.32, .85, 14), dull('#d99a4e')); cone.rotation.x = Math.PI; cone.position.set(0, 2.36, -.5); body.add(cone);
    for (const [r2, y] of [[.38, 2.84], [.3, 3.08], [.21, 3.28], [.11, 3.44]]) { const w = new THREE.Mesh(new THREE.TorusGeometry(r2 * .55, r2 * .55, 8, 14).rotateX(Math.PI / 2), shiny('#fffdf6', .3)); w.position.set(0, y, -.5); body.add(w); }
    const flake = B(.12, .66, .12, dull('#4a2816'), .2, 3.26, -.5); flake.rotation.z = -.45; body.add(flake);
    wheelR = .34; addWheels(.34, .26, .78, 1.3, -1.25, '#ffd3e2'); exhaust = new THREE.Vector3(.55, .3, -2.12);
  } else if (key === 'tractor') {
    // green tractor: big wheels at the back, wee ones at the front, chimney on the bonnet
    const paint = mat('#22903f'), dark = dull('#22252b'), yel = mat('#ffd02e');
    body.add(slab(outline([[1.8, .72], [1.86, 1.22, .14], [1.6, 1.38, .16], [-.12, 1.46, .1], [-.12, .72]]), .84, paint, { b: .1 }), rbox(.9, .1, 1.9, yel, 0, .7, .85, .03));
    body.add(rbox(.64, .5, .06, dark, 0, 1.02, 1.84, .02)); for (let k = 0; k < 5; k++) { body.add(B(.6, .03, .05, chrome, 0, .84 + k * .09, 1.88)); for (const s of [-1, 1]) body.add(B(.03, .04, .6, dark, s * .42, .95 + k * .08, 1.1)); }
    body.add(rbox(1.1, .55, 1.4, dark, 0, .84, -.75));
    cabin(body, paint, 1.2, [[-.1, 1.1], [-.24, 2.36, .06], [-1.38, 2.36, .06], [-1.44, 1.1]], [[[-.22, 1.3], [-.32, 2.24], [-1.28, 2.24], [-1.34, 1.3]]], { taper: 0, b: .04 }); body.add(rbox(1.36, .1, 1.44, paint, 0, 2.4, -.8, .04));
    for (const s of [-1, 1]) {
      body.add(slab(outline([[-.02, 1.2], [-.1, 1.5, .2], [-.5, 1.68, .2], [-1.2, 1.68, .2], [-1.6, 1.44, .2], [-1.68, 1.2]], [[-.85, .72, .8]]), .42, paint, { b: .04, x: s * .78 }));
      body.add(lamp(.1, s * .28, 1.2, 1.84, HEAD()), rbox(.16, .16, .06, REAR(), s * .78, 1.36, -1.66, .02), lamp(.08, s * .5, 2.5, -.12, HEAD()));
    }
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .95, 10), chrome); pipe.position.set(.28, 1.85, 1.1); body.add(pipe);
    wheelR = .7; addWheels(.42, .24, .62, 1.25, null, '#ffd02e'); addWheels(.72, .38, .76, null, -.85, '#ffd02e', true); exhaust = new THREE.Vector3(.28, .7, -1.55);
  } else {
    // rounded red hatchback
    const paint = mat('#d0131f');
    body.add(slab(outline([[1.78, .28], [1.88, .62, .16], [1.7, .88, .22], [.85, 1.03, .3], [-1.5, 1.05, .2], [-1.82, .92, .18], [-1.84, .28]], [[1.15, .33, .42], [-1.2, .33, .42]]), 1.66, paint, { b: .14 }));
    cabin(body, paint, 1.52, [[1.02, .98], [.28, 1.52, .24], [-1.12, 1.54, .26], [-1.74, .98]], [[[.74, 1.06], [.22, 1.42], [-.34, 1.44], [-.34, 1.06]], [[-.44, 1.06], [-.44, 1.44], [-1.02, 1.42], [-1.36, 1.06]]], { taper: .24, b: .1 });
    body.add(rbox(1.7, .22, .2, trim, 0, .38, 1.8), rbox(1.7, .22, .2, trim, 0, .38, -1.8), rbox(.9, .15, .06, trim, 0, .66, 1.86, .02), B(.44, .12, .04, shiny('#f2c230', .3), 0, .6, -1.86), lamp(.07, 0, .8, 1.83, chrome, .05));
    for (const s of [-1, 1]) body.add(rbox(.36, .17, .1, HEAD(), s * .58, .78, 1.8, .04), rbox(.18, .34, .06, REAR(), s * .68, .88, -1.83, .02), rbox(.12, .12, .16, paint, s * .88, 1.08, .68, .04), B(.03, .05, 1.5, trim, s * .83, .6, 0));
    body.add(rbox(1.24, .06, .32, paint, 0, 1.56, -1.24, .025), lamp(.05, .5, .32, -1.86, chrome, .14));
    wheelR = .33; addWheels(.33, .26, .74, 1.15, -1.2); exhaust = new THREE.Vector3(.5, .32, -1.86);
  }
  // soft shadow
  const sh = new THREE.Mesh(part('s' + key, () => new THREE.PlaneGeometry(2.6, SIZE[key][0] * 1.17)), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, opacity: .55 }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = .04; sh.renderOrder = 3; car.add(sh);
  // headlights on the road, switched on after dark
  const beams = new THREE.Mesh(part('beam', () => new THREE.PlaneGeometry(7, 13).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ map: glowTex(), color: '#ffe9b0', transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  beams.position.set(0, .12, SIZE[key][0] / 2 + 5.5); beams.renderOrder = 3; beams.visible = false; car.add(beams);
  const tail = weld(body, key); for (const w of wheels) weld(w, w.userData.id);
  // boost flame
  const flame = new THREE.Mesh(part('flame', () => new THREE.ConeGeometry(.18, 1, 8)), new THREE.MeshBasicMaterial({ color: '#ffb02e', transparent: true, opacity: .9 }));
  flame.rotation.x = -Math.PI / 2; flame.position.copy(exhaust).add(new THREE.Vector3(0, 0, -.5)); flame.visible = false; car.add(flame);
  return { group: car, body, wheels, front, wheelR, flame, shadow: sh, length: SIZE[key][0], width: SIZE[key][1], beams, tail };
}

let _shadow;
function shadowTex() {
  if (_shadow) return _shadow;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _shadow = new THREE.CanvasTexture(c); return _shadow;
}

// Inishowen: a mountain road through bog and heather, the ring fort on top, pine woods and a village by the lough.
import * as THREE from '../lib/three.module.min.js';
import { mat, box, cyl, textTex, roofGeometry, Beams } from './kit.js';
import { FORT } from './tracks.js';

const C = (c) => new THREE.Color(c), field = C('#6fae48'), field2 = C('#8dbb55'), moor = C('#8d8148'), heath = C('#86587c'), bog = C('#5d4a38'), rock = C('#8b8880'), shore = C('#b8ab84');
const inWoods = (x, z) => x > 48 && x < 215 && z > -34 && z < 128;

export const INISHOWEN = {
  banner: 'INISHOWEN', verge: '#9a9a70', trees: 900, flowers: ['#d79ad0', '#ffffff', '#ffd84a', '#b684c4'],
  paint(x, z, h, steep, c) {
    if (h < 2.4) { c.copy(shore); return false; }
    const patch = Math.sin(Math.floor(x / 46) * 12.9 + Math.floor(z / 38) * 7.7), up = Math.min(1, Math.max(0, (h - 15) / 13));
    c.copy(field).lerp(field2, patch * .5 + .5).lerp(moor, up);
    if (up > .3) { const n = Math.sin(x / 9) * Math.cos(z / 11) + Math.sin(x / 23 + z / 17); if (n > .5) c.lerp(heath, Math.min(1, (n - .5) * 1.4) * up); else if (n < -1.05) c.lerp(bog, .75 * up); }
    if (Math.hypot(x - FORT.x, z - FORT.z) < FORT.r - 2) c.copy(field);
    if (steep > .16) c.lerp(rock, Math.min(1, (steep - .16) * 6)); return steep < .2;
  },
  build(ctx) {
    const { scene, track, tex, R1, keepClear, animated, roadClear, clearOf, ground, snowy } = ctx, { N, P, T, R, W, Z, Y } = track;

    // Grianán of Aileach: a ring of dry stone, open where the road goes through, with steps up the inside
    {
      const list = [], o = new THREE.Object3D(), sm = new THREE.MeshLambertMaterial({ map: tex.stones }), g0 = Y[track.nearest(FORT.x, FORT.z)], n = 78;
      for (const [r, h, w] of [[FORT.r + 1.4, 6.4, 2.6], [FORT.r - .8, 4.4, 2.2], [FORT.r - 2.7, 2.3, 2]]) for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2, x = FORT.x + Math.cos(a) * r, z = FORT.z + Math.sin(a) * r, q = track.near(x, z, 1); if (q && q.d < W[q.i] / 2 + 1.5) continue;
        const y = Math.min(g0, ground(x, z)) - 1.5; list.push([x, y, z, -a + Math.PI / 2, 2 * Math.PI * r / n + .3, h + g0 - y, w, R1()]);
      }
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), sm, list.length), cs = ['#a8a69c', '#97958b', '#b5b2a6'].map(C), sn = C('#eef3fa');
      list.forEach(([x, y, z, a, l, h, w, c], k) => { o.position.set(x, y, z); o.rotation.y = a; o.scale.set(l, h, w); o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, cs[Math.floor(c * 3)]); }); scene.add(im);
      snowy.push((on) => { list.forEach((q, k) => im.setColorAt(k, on ? sn : cs[Math.floor(q[7] * 3)])); im.instanceColor.needsUpdate = true; });
      for (const s of [-1, 1]) { const i = track.nearest(FORT.x + s * (FORT.r + 1), FORT.z), hf = W[i] / 2 + 2.2, y = Y[i], lin = box(hf * 2 + 2, 1.5, 4, sm, P[i].x, y + 8, P[i].z); lin.rotation.y = Math.atan2(-R[i].z, R[i].x); scene.add(lin); for (const q of [-1, 1]) { const b = box(2, 8, 4, sm, P[i].x + R[i].x * q * hf, y + 3.6, P[i].z + R[i].z * q * hf); b.rotation.y = lin.rotation.y; scene.add(b); } }
    }

    // the village: a row of cottages, the chapel and Biddy's
    const houses = [], cs = ['#faf7ee', '#f3d9a0', '#cfe3ea', '#f6c7b0', '#d9ecc7', '#fbfbf7'].map(C);
    const put = (x, z, yaw) => { const h = 4.4 + R1() * 2; houses.push({ x, z, y: ground(x, z), yaw, w: 11 + R1() * 2, d: 7.6, h, c: cs[Math.floor(R1() * 6)] }); keepClear.push([x, z, 7]); };
    { const [x, z] = [-20, 214], y = ground(x, z), g = new THREE.Group(), w = mat('#e8e4d8'), s = mat('#4a5260'); keepClear.push([x, z, 17]); g.position.set(x, y, z); g.add(box(22, 8, 10, w, 0, 4, 0), box(6, 17, 6, w, -13, 8.5, 0)); const r = new THREE.Mesh(roofGeometry(), s); r.scale.set(23, 6, 11.4); r.position.y = 8; const sp = new THREE.Mesh(new THREE.ConeGeometry(4.4, 13, 4), s); sp.rotation.y = Math.PI / 4; sp.position.set(-13, 23.5, 0); g.add(r, sp); for (let k = -1; k < 3; k++) g.add(box(1.4, 4, 10.1, mat('#33405c', { emissive: '#7a5a2a' }), k * 4.4, 4.2, 0)); scene.add(g); }
    for (let i = 0; i < N; i += 8) if (Z[i] === 'village') for (const s of [-1, 1]) { const d = W[i] / 2 + 8.6, x = P[i].x + R[i].x * s * d, z = P[i].z + R[i].z * s * d; if (roadClear(x, z, 3.6) && clearOf(x, z, 5)) put(x, z, Math.atan2(-T[i].z, T[i].x)); }
    for (let k = 0; k < 130; k++) { const x = -290 + R1() * 560, z = -300 + R1() * 620, h = ground(x, z); if (h > 3.5 && h < 17 && !inWoods(x, z) && roadClear(x, z, 9) && clearOf(x, z, 18)) put(x, z, R1() * 3); }
    ctx.houses(houses, ['#4d5868', '#5b6575', '#6a5148']);
    const by = (x, z, side, text, bg, fg) => { const i = track.nearest(x, z), d = W[i] / 2 + 4, f = (i - 14 + N) % N, X = P[i].x + R[i].x * side * d, Q = P[i].z + R[i].z * side * d, y = ground(X, Q), g = new THREE.Group(); g.position.set(X, y, Q); g.lookAt(P[f].x, y, P[f].z); const m = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.5), new THREE.MeshLambertMaterial({ map: textTex(text, 512, 142, bg, fg, '900 56px Bungee, Impact, sans-serif') })); m.position.set(0, 3, .14); g.add(box(.2, 3.4, .2, mat('#6e4d2c'), -2, 1.7, 0), box(.2, 3.4, .2, mat('#6e4d2c'), 2, 1.7, 0), box(5.6, 1.7, .2, mat('#f7f5ee'), 0, 3, 0), m); scene.add(g); };
    by(-84, 58, 1, 'SHEEP. JUST SHEEP.', '#f2c230', '#1b1b1b'); by(-30, 182, -1, "BIDDY'S BAR", '#123b2a', '#e8c66a'); by(-116, -84, -1, 'GRIANÁN OF AILEACH', '#5b3a1e', '#ffffff'); by(40, -124, 1, 'HOUL ON TIGHT', '#d8342c', '#ffffff');

    // wind turbines turning on the hill, turf stacks on the bog
    const vane = new THREE.BoxGeometry(.9, 15, .25).translate(0, 7.8, 0);
    for (const [x, z, s] of [[-215, -110, 1], [-190, -190, 1.1], [-120, -215, 1], [-40, -225, 1.15], [60, -215, 1]]) { const y = ground(x, z), g = new THREE.Group(), w = mat('#f4f6f7'); scene.add(cyl(.7 * s, 1.3 * s, 34 * s, w, 10, x, y + 16 * s, z)); g.position.set(x, y + 33 * s, z + 1.6); g.scale.setScalar(s); g.userData.live = true; for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(vane, w); b.rotation.z = k * 2.0944; g.add(b); } g.add(cyl(.9, .9, 1.6, w, 10)); g.children[3].rotation.x = Math.PI / 2; scene.add(g); animated.push((dt) => { g.rotation.z += dt * .9; }); keepClear.push([x, z, 4]); }
    { const o = new THREE.Object3D(), list = []; for (let k = 0; k < 400 && list.length < 60; k++) { const x = -170 + R1() * 280, z = -170 + R1() * 230; if (ground(x, z) > 27 && roadClear(x, z, 3) && Math.hypot(x - FORT.x, z - FORT.z) > 36) list.push([x, ground(x, z), z]); } const im = new THREE.InstancedMesh(new THREE.ConeGeometry(1.4, 1.7, 6).translate(0, .8, 0), new THREE.MeshLambertMaterial({ color: '#4a3527', flatShading: true }), list.length); list.forEach(([x, y, z], k) => { o.position.set(x, y, z); o.scale.setScalar(.7 + (k % 5) * .12); o.updateMatrix(); im.setMatrixAt(k, o.matrix); }); scene.add(im); }
    ctx.gulls(8, -40, 60, 420, 34); ctx.bunting(Array.from({ length: N }, (_, i) => i).filter(i => Z[i] === 'village' && i % 12 === 4));
    return { cannons: [], tree: (x, z, r) => { const h = ground(x, z); if (h < 3.5) return null; if (inWoods(x, z)) return 'pine'; if (Math.hypot(x - FORT.x, z - FORT.z) < 36) return null; if (h > 24) return r < .5 ? 'heather' : r < .62 ? 'gorse' : null; return r < .4 ? 'round' : r < .6 ? 'gorse' : null; } };
  },
};

// The north coast: Dunluce Castle, the cliffs, a long strand, the hexagonal stones and the rope bridge.
import * as THREE from '../lib/three.module.min.js';
import { mat, box, cyl, textTex, roofGeometry, Beams } from './kit.js';
import { NOTCH } from './tracks.js';

const C = (c) => new THREE.Color(c), grassA = C('#74b04a'), grassB = C('#8fbb52'), dry = C('#a9b35c'), rock = C('#5a5450'), rock2 = C('#7b7066'), sand = C('#ead59d'), wet = C('#b99f6c');

export const CAUSEWAY = {
  banner: 'CAUSEWAY COAST', verge: '#a8a07c', squares: 9, trees: 420, flowers: ['#e98ac0', '#f3a6d0', '#ffffff', '#ffd84a'],
  paint(x, z, h, steep, c) {
    if (h < 6.5 && z < -30) { c.copy(sand).lerp(wet, h < 1.5 ? 1 - Math.max(0, (h + .5) / 2) : 0); if (steep > .2) c.lerp(rock2, .8); return false; }
    c.copy(grassA).lerp(grassB, Math.sin(x / 31) * Math.cos(z / 23) * .5 + .5).lerp(dry, Math.max(0, Math.sin(x / 71 + z / 53)) * .5);
    if (steep > .1) { c.lerp(Math.sin(h * 1.4 + x * .08) > 0 ? rock : rock2, Math.min(1, (steep - .1) * 7)); return steep < .14; }
    return h > 1.5;
  },
  build(ctx) {
    const { scene, track, R1, keepClear, animated, roadClear, clearOf, ground } = ctx, { N, P, T, R, W, Z, Y, bridge } = track;
    const old = mat('#8d8474'), oldDark = mat('#6f675a'), basalt = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });

    // Dunluce Castle: ruined towers and walls on the edge of the cliff
    {
      const g = new THREE.Group(), x = -12, z = -22, y = ground(x, z) - 3; g.position.set(x, y, z); keepClear.push([x, z, 24]);
      const wall = (x0, z0, x1, z1, h) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 2.2); for (let k = 0; k < n; k++) { const t = (k + .5) / n, hh = h * (.72 + .45 * Math.abs(Math.sin(k * 2.3 + x0))); const b = box(l / n + .05, hh, 1.4, k % 3 ? old : oldDark, x0 + (x1 - x0) * t, hh / 2, z0 + (z1 - z0) * t); b.rotation.y = -Math.atan2(z1 - z0, x1 - x0); g.add(b); } };
      wall(-17, 8, 15, 8, 9); wall(-17, 8, -15, -7, 11); wall(15, 8, 14, -8, 8); wall(-6, 8, -6, -6, 13);
      for (const [a, b, r, h] of [[-17, 8, 3.6, 17], [15, 8, 3.2, 14], [-15, -8, 2.6, 12]]) { g.add(cyl(r, r * 1.12, h, old, 12, a, h / 2, b)); for (let k = 0; k < 8; k++) { const q = k / 8 * 6.283; if (k % 4 !== 1) g.add(box(1, 1.3, 1, oldDark, a + Math.cos(q) * (r - .4), h + .5, b + Math.sin(q) * (r - .4))); } }
      for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.ConeGeometry(4.6, 6, 4), oldDark); m.position.set(-2 + s * 6, 14.5, 4); m.scale.z = .22; m.rotation.y = Math.PI / 4; g.add(m); }      // the gables still standing
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.2, 6, 1).translate(2, 0, 0), mat('#d8342c', { side: THREE.DoubleSide })); flag.userData.live = true; flag.position.set(-17, 23, 8); g.add(cyl(.09, .09, 8, mat('#ddd'), 6, -17, 20.5, 8), flag);
      animated.push((dt, t) => { const p = flag.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(t * 6 - p.getX(i) * 1.7) * .16 * p.getX(i)); p.needsUpdate = true; });
      scene.add(g);
    }

    // the Causeway: thousands of six-sided stones, stepping down into the sea on both sides of the road
    {
      const list = [], s = 1.55;
      for (let q = -46; q <= 34; q++) for (let r = -30; r <= 26; r++) {
        const x = -96 + s * 1.5 * q * .98, z = -112 + s * 1.732 * (r + (q & 1) / 2) * .98, n = track.near(x, z, 2), near = n ? n.d - W[n.i] / 2 : 99;
        const hump = Math.sin(x * .13) * Math.cos(z * .17) + Math.sin(x * .05 + z * .09), far = Math.hypot((x + 96) / 52, (z + 116) / 34);
        if (near < 1.3 || far > 1 + .12 * hump) continue;
        const base = Math.max(-.6, ground(x, z)), up = near < 3 ? .5 : (1.6 + hump * 1.5) * (1 - far * .7) + (z < -132 ? -1.5 : 0) + R1() * .9 + (near > 6 && hump > .6 ? 3 * (hump - .6) : 0);
        list.push([x, base + Math.max(.15, up), z, R1()]);
      }
      const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(s, s, 9, 6).translate(0, -4.5, 0), basalt, list.length), o = new THREE.Object3D(), cs = ['#6d6863', '#5b5754', '#7f786f', '#4e4b4a', '#8a7f6a'].map(C);
      list.forEach(([x, y, z, r], k) => { o.position.set(x, y, z); o.rotation.y = Math.PI / 6; o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, cs[Math.floor(r * 5)]); });
      scene.add(im); keepClear.push([-96, -128, 26]);
    }

    // sea stacks and an arch off the strand
    {
      const o = new THREE.Object3D(), list = [[60, -172, 9, 26], [92, -196, 6, 17], [-10, -186, 8, 20], [170, -150, 10, 30], [196, -186, 7, 19], [-190, -140, 11, 28], [-235, -100, 9, 24], [-280, -40, 8, 22], [-300, 60, 12, 30], [140, -215, 5, 12]];
      const g = new THREE.CylinderGeometry(.62, 1, 1, 9, 5); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + .2 * Math.sin(p.getY(i) * 17 + Math.atan2(p.getX(i), p.getZ(i)) * 3); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
      const im = new THREE.InstancedMesh(g.toNonIndexed(), new THREE.MeshLambertMaterial({ color: '#77695c', flatShading: true }), list.length), cap = new THREE.InstancedMesh(new THREE.CylinderGeometry(.6, .7, 1, 9), new THREE.MeshLambertMaterial({ color: '#86a94e', flatShading: true }), list.length);
      im.geometry.computeVertexNormals();
      list.forEach(([x, z, r, h], k) => { o.position.set(x, h / 2 - 5, z); o.scale.set(r, h, r); o.rotation.y = k; o.updateMatrix(); im.setMatrixAt(k, o.matrix); o.position.y = h - 5; o.scale.set(r, 1.2, r); o.updateMatrix(); cap.setMatrixAt(k, o.matrix); });
      scene.add(im, cap);
      const m = new THREE.Mesh(new THREE.TorusGeometry(11, 4.5, 6, 12, Math.PI), new THREE.MeshLambertMaterial({ color: '#8b7b69', flatShading: true })); m.position.set(28, -3, -182); m.scale.y = 1.25; m.rotation.y = .4; scene.add(m);
    }

    // the rope bridge: two posts at each end, and sagging ropes with netting
    {
      const wood = mat('#6e4d2c'), rope = new Beams(mat('#c9ab74'), .14), at = []; for (let i = 0; i < N; i++) if (bridge[i]) at.push(i);
      const a = at[0] - 1, b = at[at.length - 1] + 1, top = (i, s) => { const t = (i - a) / (b - a); return new THREE.Vector3(P[i].x + R[i].x * s * (W[i] / 2 + 1.7), Y[i] + 6.2 - 4.6 * Math.sin(t * Math.PI), P[i].z + R[i].z * s * (W[i] / 2 + 1.7)); };
      for (const i of [a, b]) { for (const s of [-1, 1]) { const p = top(i, s); scene.add(cyl(.34, .42, 9, wood, 8, p.x, Y[i] + 2.5, p.z)); } const p = top(i, 1), q = top(i, -1), bm = box(p.distanceTo(q), .45, .45, wood, P[i].x, Y[i] + 6.7, P[i].z); bm.rotation.y = Math.atan2(-R[i].z, R[i].x); scene.add(bm); }
      for (const s of [-1, 1]) for (let i = a; i < b; i++) { const p = top(i, s), q = top(i + 1, s), base = p.clone().setY(Y[i] + .2); rope.add(p, q, .2); rope.add(base, p, .09); rope.add(base, q, .07); }
      scene.add(rope.mesh());
    }

    // whitewashed cottages with thatch, in the village and dotted over the fields
    const houses = [], white = ['#faf7ee', '#f4efdf', '#fbfbf7', '#f0e2c8', '#cfe3ea'].map(C);
    const put = (x, z, yaw, w = 11) => { houses.push({ x, z, y: ground(x, z), yaw, w: w + R1() * 3, d: 7.4, h: 4 + R1() * 1.6, c: white[Math.floor(R1() * 5)], r: 7 }); keepClear.push([x, z, 7]); };
    for (let i = 0; i < N; i += 8) if (Z[i] === 'village') for (const s of [-1, 1]) { const d = W[i] / 2 + 8.4, x = P[i].x + R[i].x * s * d, z = P[i].z + R[i].z * s * d; if (roadClear(x, z, 3.6)) put(x, z, Math.atan2(-T[i].z, T[i].x)); }
    for (let k = 0; k < 160; k++) { const x = -260 + R1() * 620, z = 40 + R1() * 330; if (ground(x, z) > 18 && roadClear(x, z, 9) && clearOf(x, z, 26)) put(x, z, R1() * 3); }
    ctx.houses(houses, ['#c8a55a', '#b8924a', '#d0ae66', '#a98645']);
    const sign = (text, x, z, tx, tz, bg, fg) => { const y = ground(x, z), g = new THREE.Group(); g.position.set(x, y, z); g.lookAt(tx, y, tz); g.add(box(.2, 3.4, .2, mat('#6e4d2c'), -2, 1.7, 0), box(.2, 3.4, .2, mat('#6e4d2c'), 2, 1.7, 0)); const m = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.5), new THREE.MeshLambertMaterial({ map: textTex(text, 512, 142, bg, fg, '900 56px Bungee, Impact, sans-serif') })); m.position.set(0, 3, .14); g.add(m, box(5.6, 1.7, .2, mat('#f7f5ee'), 0, 3, 0)); scene.add(g); };
    const by = (x, z, side, text, bg, fg) => { const i = track.nearest(x, z), d = W[i] / 2 + 4, f = (i - 14 + N) % N; sign(text, P[i].x + R[i].x * side * d, P[i].z + R[i].z * side * d, P[f].x, P[f].z, bg, fg); };
    by(150, 14, 1, "MIND THE EDGE", '#f2c230', '#1b1b1b'); by(100, -101, -1, "MR WHIPPY'S POKES", '#ffffff', '#d8447f'); by(-60, -108, 1, "FINN McCOOL'S", '#1d3557', '#ffffff'); by(-232, 10, 1, 'ROPE BRIDGE AHEAD', '#2e6b45', '#ffffff');

    // striped beach huts and windbreaks at the back of the strand
    for (let k = 0, i = track.nearest(120, -100); k < 13; k++, i += 5) {
      const side = 1, d = W[i] / 2 + 6.5, x = P[i].x - R[i].x * side * d, z = P[i].z - R[i].z * side * d, y = ground(x, z), land = ground(P[i].x + R[i].x * 20, P[i].z + R[i].z * 20) > ground(P[i].x - R[i].x * 20, P[i].z - R[i].z * 20) ? 1 : -1;
      const X = P[i].x + R[i].x * land * d, ZZ = P[i].z + R[i].z * land * d, g = new THREE.Group(), c = mat(['#e2574c', '#3f8fd2', '#f2c230', '#5bb98c', '#d88ab8'][k % 5]); g.position.set(X, ground(X, ZZ), ZZ); g.rotation.y = Math.atan2(-R[i].x * land, -R[i].z * land);
      g.add(box(3, 2.8, 3, mat('#fbf7ea'), 0, 1.4, 0)); for (const q of [-1, 0, 1]) g.add(box(.5, 2.8, 3.06, c, q, 1.4, 0)); const r = new THREE.Mesh(roofGeometry(), c); r.scale.set(3.5, 1.5, 3.6); r.position.y = 2.8; r.rotation.y = Math.PI / 2; g.add(r); scene.add(g); keepClear.push([X, ZZ, 3]);
    }

    // fishing boats out at sea
    const boats = []; for (let k = 0; k < 5; k++) { const g = new THREE.Group(); g.add(box(3.4, 1.7, 10, mat(['#c0392b', '#1d5f8a', '#f4f4f4', '#2e8b57', '#e07a3f'][k]), 0, .2, 0), box(2.6, 2.2, 3, mat('#f4f1e6'), 0, 2, -1.8), cyl(.08, .08, 6, mat('#ddd'), 6, 0, 4, 1)); g.userData.live = true; scene.add(g); boats.push({ g, a: k * 1.4, x: -120 + k * 90, z: -270 - (k % 3) * 40 }); }
    animated.push((dt, t) => { for (const b of boats) { b.a += dt * .03; b.g.position.set(b.x + Math.cos(b.a) * 60, -.1 + Math.sin(t * 1.2 + b.x) * .3, b.z + Math.sin(b.a) * 24); b.g.rotation.set(Math.sin(t + b.x) * .05, -b.a, Math.sin(t * .8 + b.z) * .08); } });
    ctx.gulls(22, 20, -80, 380, 6);
    ctx.bunting([2, 8, 14].map(i => i)); ctx.bunting(Array.from({ length: N }, (_, i) => i).filter(i => Z[i] === 'village' && i % 11 === 0));
    return { cannons: [], tree: (x, z, r) => ground(x, z) > 15 && !(x < NOTCH.x + 6 && Math.abs(z - NOTCH.z) < NOTCH.half + 6) && Math.abs(ground(x + 3, z) - ground(x, z + 3)) < 1.5 && (r < .62 ? 'gorse' : z > 90 ? 'round' : null) };
  },
};

// Derry: the Guildhall, both bridges, the Walls and their gates, the cathedral, the shops and the terraces.
import * as THREE from '../lib/three.module.min.js';
import { mat, box, cyl, textTex, roofGeometry, Beams } from './kit.js';
import { riverX, RIVER_HALF, wallE, WALL, DIAMOND } from './tracks.js';

const isOpen = (z) => z === 'square' || z === 'ebrington' || z === 'diamond';
const grassA = new THREE.Color('#79b350'), grassB = new THREE.Color('#5d9b45'), hill = new THREE.Color('#6f9a4f'), mud = new THREE.Color('#b8ad87'), stone = new THREE.Color('#b9ad9b');

export const DERRY = {
  paint(x, z, h, steep, c) {
    c.copy(grassA).lerp(grassB, Math.sin(x / 23) * Math.cos(z / 19) * .5 + .5).lerp(hill, Math.min(1, Math.max(0, (h - 10) / 40)));
    const rd = Math.abs(x - riverX(z)); let grass = true;
    if (rd < RIVER_HALF + 10) { c.lerp(mud, 1 - Math.max(0, (rd - RIVER_HALF) / 10)); grass = rd > RIVER_HALF + 7; }
    if (wallE(x, z) < 1.02) { c.copy(stone); grass = false; }
    return grass;
  },
  build(ctx) {
  const { scene, track, tex, R1, animated, keepClear, roadClear, clearOf } = ctx, { N, P, T, R, W, Z, Y, bridge } = track;
  // ---------- landmarks ----------
  const stoneRed = mat('#b0503a'), sandstone = mat('#d8c3a3'), slate = mat('#4a5260'), bronze = mat('#5e7f6c');
  const gothicRed = new THREE.MeshLambertMaterial({ color: '#b0503a', map: tex.gothic });

  // Guildhall: red sandstone with its clock tower
  {
    const g = new THREE.Group();
    const gx = -48, gz = 32, h0 = track.groundHeight(gx, gz);
    g.position.set(gx, h0, gz);
    g.add(box(18, 13, 34, gothicRed, 0, 6.5, 0));
    const roof = new THREE.Mesh(roofGeometry(), slate); roof.scale.set(34.6, 7, 18.6); roof.rotation.y = Math.PI / 2; roof.position.y = 13; g.add(roof);
    g.add(box(19, 1.2, 35, sandstone, 0, 13.2, 0));
    // the tower at the north end, facing the bridge
    const tw = new THREE.Group(); tw.position.set(0, 0, -15); g.add(tw);
    tw.add(box(8, 30, 8, gothicRed, 0, 15, 0));
    tw.add(box(8.8, 1, 8.8, sandstone, 0, 30.5, 0));
    const cm = new THREE.MeshLambertMaterial({ map: tex.clock });
    for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), cm); f.position.set(Math.sin(k * Math.PI / 2) * 4.45, 26, Math.cos(k * Math.PI / 2) * 4.45); f.rotation.y = k * Math.PI / 2; tw.add(f); }
    const spire = new THREE.Mesh(new THREE.ConeGeometry(5.4, 12, 4), slate); spire.position.y = 37; spire.rotation.y = Math.PI / 4; tw.add(spire);
    for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) { const t = new THREE.Mesh(new THREE.ConeGeometry(.9, 5, 6), sandstone); t.position.set(x, 33, z); tw.add(t); }
    // the big south window and little gable turrets
    for (const z of [-17, 17]) { const t = new THREE.Mesh(new THREE.ConeGeometry(1, 6, 6), sandstone); t.position.set(-9, 17, z); g.add(t); const t2 = t.clone(); t2.position.x = 9; g.add(t2); }
    scene.add(g);
    keepClear.push([gx, gz, 26]);
  }

  // Peace Bridge: two curved pylons leaning over the S-bend, with cables
  {
    const span = []; for (let i = 0; i < N / 3; i++) if (bridge[i]) span.push(i);
    const lines = [];
    const pyl = (iBase, side, iFrom, iTo) => {
      const b = new THREE.Vector3(P[iBase].x + R[iBase].x * side * (W[iBase] / 2 + 3), Y[iBase] - 1, P[iBase].z + R[iBase].z * side * (W[iBase] / 2 + 3));
      const top = new THREE.Vector3(P[iBase].x - R[iBase].x * side * 2, Y[iBase] + 24, P[iBase].z - R[iBase].z * side * 2);
      const ctrl = new THREE.Vector3(b.x + R[iBase].x * side * 4, Y[iBase] + 16, b.z + R[iBase].z * side * 4);
      const curve = new THREE.QuadraticBezierCurve3(b, ctrl, top);
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, .7, 8), mat('#eef2f4')));
      for (let i = iFrom; i <= iTo; i += 4) {
        const s = Math.max(0, Math.min(1, .45 + (i - iBase) / (iTo - iFrom) * .9));
        const a = curve.getPoint(Math.min(1, .4 + .6 * Math.abs(s - .45) * 1.3));
        lines.push(a.x, a.y, a.z, P[i].x + R[i].x * side * (W[i] / 2 + 1.6), Y[i] + 1.2, P[i].z + R[i].z * side * (W[i] / 2 + 1.6));
        lines.push(a.x, a.y, a.z, P[i].x - R[i].x * side * (W[i] / 2 + 1.6), Y[i] + 1.2, P[i].z - R[i].z * side * (W[i] / 2 + 1.6));
      }
    };
    if (span.length > 6) {
      const a = span[0], z = span[span.length - 1], m = span[Math.floor(span.length / 2)];
      pyl(a + 4, -1, a, m); pyl(z - 4, 1, m, z);
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
      scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#f4f8fa' })));
      // piers
      for (const i of [a + 8, m, z - 8]) scene.add(cyl(1.4, 1.8, Y[i] + 4, mat('#9aa0a6'), 10, P[i].x, (Y[i] - 4) / 2 - 1.2, P[i].z));
    }
  }

  // Craigavon Bridge: steel side girders between the two decks, and stone piers
  {
    const span = []; for (let i = Math.floor(N / 3); i < N; i++) if (bridge[i]) span.push(i);
    const steel = new Beams(mat('#3c5a73'), .35), lowY = track.lower.lowY;
    for (let k = 0; k < span.length - 1; k++) {
      const i = span[k], j = span[k + 1];
      for (const s of [-1, 1]) {
        if (s === track.lower.side && (k < 14 || k > span.length - 15)) continue;
        const at = (n, y) => new THREE.Vector3(P[n].x + R[n].x * s * (W[n] / 2 + 2.2), y, P[n].z + R[n].z * s * (W[n] / 2 + 2.2));
        steel.add(at(i, lowY - .4), at(j, lowY - .4), .5); steel.add(at(i, Y[i] + .3), at(j, Y[j] + .3), .5); steel.add(at(i, Y[i] + 2.4), at(j, Y[j] + 2.4), .4);
        if (k % 3 === 0) {
          steel.add(at(i, lowY - .4), at(i, Y[i] + 2.4));
          const jj = span[Math.min(span.length - 1, k + 3)]; steel.add(at(i, lowY - .4), at(jj, Y[jj] + .3), .25);
        }
      }
    }
    scene.add(steel.mesh());
    for (let k = 6; k < span.length - 4; k += 10) { const i = span[k]; const pier = box(W[i] + 6, 6, 4, mat('#a49c90'), P[i].x, lowY - 3.7, P[i].z); pier.rotation.y = Math.atan2(T[i].x, T[i].z); scene.add(pier); }
  }

  // Hands Across the Divide, at the city end of Craigavon Bridge
  {
    const i = track.nearest(-62, 260), s = -track.lower.side;
    const cx = P[i].x + R[i].x * s * (W[i] / 2 + 10), cz = P[i].z + R[i].z * s * (W[i] / 2 + 10), y = track.groundHeight(cx, cz);
    const g = new THREE.Group(); g.position.set(cx, y, cz); g.rotation.y = Math.atan2(T[i].x, T[i].z);
    g.add(cyl(4, 4.4, .6, mat('#bdb6a8'), 18, 0, .3, 0));
    for (const sgn of [-1, 1]) {
      const f = new THREE.Group(); f.position.set(sgn * 2.2, .6, 0); f.rotation.z = sgn * .28;
      f.add(box(1, 1.6, 1, mat('#7d7468'), 0, .8, 0));
      f.add(cyl(.42, .5, 2.6, bronze, 8, 0, 2.9, 0));
      const head = new THREE.Mesh(new THREE.SphereGeometry(.42, 10, 8), bronze); head.position.y = 4.5; f.add(head);
      const arm = cyl(.14, .14, 2.2, bronze, 6, -sgn * .7, 4.2, 0); arm.rotation.z = sgn * 1.15; f.add(arm);
      g.add(f);
    }
    scene.add(g); keepClear.push([cx, cz, 8]);
  }

  // Ebrington: barrack blocks and the clock tower round the square
  {
    const brick = mat('#a8674c'), red = new THREE.Color('#c4785a'), bays = [];
    const blocks = [[105, -98, 60, 12, 0], [175, -30, 52, 12, Math.PI / 2], [150, -88, 26, 12, -0.5]];
    for (const [x, z, l, d, ry] of blocks) {
      const y = track.groundHeight(x, z), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
      const n = Math.round(l / 9), w = l / n; for (let k = 0; k < n; k++) { const a = (k + .5) * w - l / 2; bays.push({ x: x + a * Math.cos(ry), z: z - a * Math.sin(ry), y, yaw: ry, w, d, h: 9, c: red, st: 1, flush: true }); }      // a row of brick bays
      if (x === 105) { const sg = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.6), new THREE.MeshLambertMaterial({ map: textTex('WALLED CITY BREWERY', 1024, 102, '#1b1b1b', '#e8c66a', '700 70px Georgia, serif') })); sg.position.set(0, 3.6, d / 2 + .06); g.add(sg); }
      scene.add(g); keepClear.push([x, z, l / 2 + 4]);
    }
    ctx.houses(bays, ['#5b6575']);
    const y = track.groundHeight(105, -98);
    const t = new THREE.Group(); t.position.set(105, y, -96);
    t.add(box(6, 20, 6, brick, 0, 10, 0));
    const cm = new THREE.MeshLambertMaterial({ map: tex.clock, color: '#ffd9c9' });
    const f = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), cm); f.position.set(0, 16, 3.05); t.add(f);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(4.6, 6, 4), slate); cap.position.y = 23; cap.rotation.y = Math.PI / 4; t.add(cap);
    scene.add(t);
  }

  // the Walls, with Shipquay and Ferryquay gates, cannons on top
  const cannons = [];
  {
    const stone = mat('#8f877b'), top = mat('#a39a8c');
    const segs = []; const steps = 170;
    for (let k = 0; k < steps; k++) {
      const a0 = k / steps * Math.PI * 2, a1 = (k + 1) / steps * Math.PI * 2;
      const x0 = WALL.x + Math.cos(a0) * WALL.rx, z0 = WALL.z + Math.sin(a0) * WALL.rz;
      const x1 = WALL.x + Math.cos(a1) * WALL.rx, z1 = WALL.z + Math.sin(a1) * WALL.rz;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      const n = track.near(mx, mz, 2);
      const gate = n && n.d < W[n.i] / 2 + 6;
      segs.push({ x0, z0, x1, z1, mx, mz, gate, n });
    }
    const wallList = [], merlons = [];
    segs.forEach((s, k) => {
      if (s.gate) return;
      const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0) + .4;
      const nx = (s.mx - WALL.x) / WALL.rx, nz = (s.mz - WALL.z) / WALL.rz, nl = Math.hypot(nx, nz);
      const outside = track.groundHeight(s.mx + nx / nl * 9, s.mz + nz / nl * 9);
      const inside = Math.max(track.groundHeight(s.mx - nx / nl * 6, s.mz - nz / nl * 6), 10);
      const yTop = inside + 4.5, yBot = Math.min(outside, inside) - 2;
      wallList.push({ x: s.mx, z: s.mz, yaw: Math.atan2(s.x1 - s.x0, s.z1 - s.z0), len, yTop, yBot });
      if (k % 2 === 0) merlons.push({ x: s.mx + nx / nl * 2.6, z: s.mz + nz / nl * 2.6, y: yTop + .6, yaw: Math.atan2(s.x1 - s.x0, s.z1 - s.z0) });
      if (k % 21 === 3) cannons.push({ x: s.mx, z: s.mz, y: yTop, out: Math.atan2(nx, nz), big: cannons.length === 4 });
    });
    const o = new THREE.Object3D();
    const wm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), stone, wallList.length);
    wallList.forEach((w, k) => { o.position.set(w.x, (w.yTop + w.yBot) / 2, w.z); o.rotation.set(0, w.yaw, 0); o.scale.set(6, w.yTop - w.yBot, w.len); o.updateMatrix(); wm.setMatrixAt(k, o.matrix); });
    const mm = new THREE.InstancedMesh(new THREE.BoxGeometry(.8, 1.2, 1.4), top, merlons.length);
    merlons.forEach((w, k) => { o.position.set(w.x, w.y, w.z); o.rotation.set(0, w.yaw, 0); o.scale.set(1, 1, 1); o.updateMatrix(); mm.setMatrixAt(k, o.matrix); });
    scene.add(wm, mm);

    // gates: group consecutive gate segments
    const gates = [];
    segs.forEach((s) => { if (!s.gate) return; const g = gates.find(g => Math.abs(g.i - s.n.i) < 12); if (!g) gates.push({ i: s.n.i }); });
    for (const gt of gates) {
      const i = gt.i, half = W[i] / 2 + .6;
      const name = P[i].z > 110 ? 'FERRYQUAY GATE' : 'SHIPQUAY GATE';
      const g = new THREE.Group(); g.position.set(P[i].x, Y[i], P[i].z); g.rotation.y = Math.atan2(T[i].x, T[i].z);
      for (const s of [-1, 1]) g.add(box(6, 16, 9, stone, s * (half + 3), 4, 0));
      g.add(box(half * 2 + 12, 3.4, 8, stone, 0, 9.3, 0));
      for (let x = -half - 3; x <= half + 3; x += 2.2) g.add(box(1, 1.2, 1.2, top, x, 11.6, 3.4), box(1, 1.2, 1.2, top, x, 11.6, -3.4));
      // the arch
      const arch = new THREE.Mesh(new THREE.TorusGeometry(half, .7, 6, 16, Math.PI), sandstone); arch.position.set(0, 7.6 - half * .4, 4.05); arch.scale.y = .45; g.add(arch);
      const arch2 = arch.clone(); arch2.position.z = -4.05; g.add(arch2);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(half * 1.6, 1.4), new THREE.MeshLambertMaterial({ map: textTex(name, 512, 64, '#1d3557', '#f2e6c8', '700 40px Bungee, Impact, sans-serif') }));
      sign.position.set(0, 9.3, 4.06); g.add(sign);
      const sign2 = sign.clone(); sign2.position.z = -4.06; sign2.rotation.y = Math.PI; g.add(sign2);
      scene.add(g);
    }
    // cannons pointing out over the walls; the big one is Roaring Meg
    for (const c of cannons) {
      const g = new THREE.Group(); g.position.set(c.x, c.y, c.z); g.rotation.y = c.out;
      const sc = c.big ? 1.7 : 1;
      const barrel = cyl(.35 * sc, .5 * sc, 3.4 * sc, mat('#262626'), 10, 0, .9 * sc, .6 * sc); barrel.rotation.x = Math.PI / 2 - .15; g.add(barrel);
      g.add(box(1.4 * sc, .6 * sc, 2 * sc, mat('#5a3b22'), 0, .3 * sc, 0));
      for (const s of [-1, 1]) { const wh = cyl(.5 * sc, .5 * sc, .2, mat('#3b2a1a'), 10, s * .8 * sc, .45 * sc, 0); wh.rotation.z = Math.PI / 2; g.add(wh); }
      scene.add(g);
      c.muzzle = new THREE.Vector3(c.x + Math.sin(c.out) * 3 * sc, c.y + 1.2 * sc, c.z + Math.cos(c.out) * 3 * sc);
    }
  }

  // The Diamond: a paved square with its monument in the middle
  {
    const y = 13;
    const g = new THREE.Group(); g.position.set(DIAMOND.x, y, DIAMOND.z);
    g.add(cyl(9, 9.4, .4, mat('#cfc4b0'), 24, 0, .2, 0));
    const grass = cyl(7, 7, .5, mat('#6fae4a'), 24, 0, .35, 0); g.add(grass);
    g.add(box(4.4, 1, 4.4, mat('#bdb3a2'), 0, 1, 0), box(3.4, 1, 3.4, mat('#c9bfae'), 0, 2, 0));
    g.add(box(2.2, 6, 2.2, mat('#d4cab8'), 0, 5.5, 0));
    const fig = new THREE.Group(); fig.position.y = 8.5; g.add(fig);
    fig.add(cyl(.55, .8, 2.6, bronze, 8, 0, 1.3, 0));
    const head = new THREE.Mesh(new THREE.SphereGeometry(.45, 10, 8), bronze); head.position.y = 3; fig.add(head);
    for (const s of [-1, 1]) { const wing = box(.15, 2.2, 1.4, bronze, s * .55, 2.2, -.3); wing.rotation.z = s * .5; fig.add(wing); }
    const arm = cyl(.13, .13, 1.8, bronze, 6, .55, 3.1, 0); arm.rotation.z = -.4; fig.add(arm);
    for (const [x, z] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) { g.add(cyl(.12, .15, 4.5, mat('#2f3a40'), 6, x, 2.6, z)); const l = new THREE.Mesh(new THREE.SphereGeometry(.4, 8, 6), mat('#fff6d8', { emissive: '#6d5a2a' })); l.position.set(x, 5, z); g.add(l); }
    scene.add(g); keepClear.push([DIAMOND.x, DIAMOND.z, 15]);
  }

  // St Columb's Cathedral and its spire
  {
    const x = -205, z = 152, y = Math.max(13, track.groundHeight(x, z));
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = .1;
    const grey = new THREE.MeshLambertMaterial({ color: '#9d978c', map: tex.gothic });
    g.add(box(12, 11, 28, grey, 0, 5.5, 0));
    const r = new THREE.Mesh(roofGeometry(), slate); r.scale.set(28.4, 6, 12.4); r.rotation.y = Math.PI / 2; r.position.y = 11; g.add(r);
    g.add(box(8, 22, 8, grey, 0, 11, -17));
    for (const [px, pz] of [[-4, -21], [4, -21], [-4, -13], [4, -13]]) { const p = new THREE.Mesh(new THREE.ConeGeometry(.7, 4, 6), mat('#9d978c')); p.position.set(px, 24, pz); g.add(p); }
    const sp = new THREE.Mesh(new THREE.ConeGeometry(4, 20, 8), slate); sp.position.set(0, 32, -17); g.add(sp);
    scene.add(g); keepClear.push([x, z, 24]);
  }

  // Foyle Bridge, far off to the north
  {
    const z = -620, steel = new Beams(mat('#5b7f9e'), 2.4);
    const xs = [-300, -160, -40, 60, 170, 300];
    for (let k = 0; k < xs.length - 1; k++) steel.add(new THREE.Vector3(xs[k], 28, z), new THREE.Vector3(xs[k + 1], 28, z), 3);
    for (const x of xs.slice(1, -1)) steel.add(new THREE.Vector3(x, -5, z), new THREE.Vector3(x, 28, z), 4);
    const m = steel.mesh(); scene.add(m);
    const deck = box(620, 1.4, 14, mat('#8d949b'), 0, 30, z); scene.add(deck);
  }

  // Guildhall Square: the Christmas tree and a chip van
  const sideSpot = (i, s, off) => ({ x: P[i].x + R[i].x * s * (W[i] / 2 + off), z: P[i].z + R[i].z * s * (W[i] / 2 + off) });
  {
    const t = sideSpot(4, -1, 6), y = track.groundHeight(t.x, t.z), g = new THREE.Group(); g.position.set(t.x, y, t.z);
    g.add(cyl(.5, .7, 2, mat('#6b4a2b'), 8, 0, 1, 0));
    for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(4.2 - k * .9, 4, 9), mat('#2d6b3c', { flatShading: true })); c.position.y = 3.2 + k * 2.6; g.add(c); }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(.8), mat('#ffd84a', { emissive: '#a07a10' })); star.position.y = 14.6; g.add(star);
    const bulbs = ['#ff4b4b', '#ffd84a', '#4bb8ff', '#ffffff', '#ff8ad1'];
    for (let k = 0; k < 46; k++) { const h = 2.5 + R1() * 11, r = (4.4 - (h - 2) * .3) * .95, a = R1() * 7; const b = new THREE.Mesh(new THREE.SphereGeometry(.2, 6, 4), mat(bulbs[k % 5], { emissive: bulbs[k % 5] })); b.position.set(Math.cos(a) * r, h, Math.sin(a) * r); g.add(b); }
    scene.add(g); keepClear.push([t.x, t.z, 6]);
    const v = sideSpot(N - 7, -1, 5), vy = track.groundHeight(v.x, v.z), van = new THREE.Group(); van.position.set(v.x, vy, v.z);
    van.rotation.y = Math.atan2(R[N - 7].x, R[N - 7].z);
    van.add(box(2.4, 2.4, 5, mat('#f4f1ea'), 0, 1.6, 0), box(2.42, .5, 5.02, mat('#1c6e8c'), 0, .7, 0), box(2.2, .3, 4.6, mat('#1c6e8c'), 0, 2.95, 0));
    van.add(box(.05, 1, 2.6, mat('#2d3a4a'), 1.22, 1.9, -.2));
    const vs = new THREE.Mesh(new THREE.PlaneGeometry(4, .7), new THREE.MeshLambertMaterial({ map: textTex("PYKE 'N' POMMES", 512, 90, '#1c6e8c', '#ffffff', '900 54px Bungee, Impact, sans-serif') }));
    vs.position.set(1.23, 2.75, 0); vs.rotation.y = Math.PI / 2; van.add(vs);
    for (const [x, z] of [[-1, 1.6], [1, 1.6], [-1, -1.6], [1, -1.6]]) { const w = cyl(.42, .42, .3, mat('#1b1b1b'), 10, x * 1.15, .42, z); w.rotation.z = Math.PI / 2; van.add(w); }
    scene.add(van); keepClear.push([v.x, v.z, 5]);
  }

  // ---------- houses ----------
  const houses = [];
  const palette = ['#e5b04a', '#c8553d', '#6a9fb5', '#efe3c8', '#93bd98', '#d88a9b', '#f3f1ea', '#8b6fa6', '#e07a3f', '#7fb3c9', '#d9c25d', '#b5d0a8'].map(c => new THREE.Color(c));
  const wallClear = (x, z, r) => Math.abs(wallE(x, z) - 1) * 70 > 5 + r;
  const okSpot = (x, z, r) => Math.abs(x - riverX(z)) > RIVER_HALF + 6 + r && clearOf(x, z, r) && wallClear(x, z, r);
  const addHouse = (x, z, yaw, w, d, h, meta) => {
    const r = Math.max(w, d) / 2;
    const gy = Math.min(track.groundHeight(x, z), track.groundHeight(x + Math.cos(yaw) * w / 2, z - Math.sin(yaw) * w / 2), track.groundHeight(x - Math.cos(yaw) * w / 2, z + Math.sin(yaw) * w / 2));
    houses.push({ x, z, y: gy, yaw, w, d, h, c: palette[Math.floor(R1() * palette.length)], r, meta });
  };
  // terraces along the streets
  for (const s of [-1, 1]) {
    let next = 0, dist = 0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N; dist += Math.hypot(P[j].x - P[i].x, P[j].z - P[i].z);
      if (dist < next) continue;
      const w = 7 + R1() * 3; next = dist + w + .2;
      if (bridge[i] || Z[i] === 'ebrington') continue;
      const d = 9 + R1() * 3, off = W[i] / 2 + (isOpen(Z[i]) ? 6 : 3.4) + d / 2;
      const x = P[i].x + R[i].x * s * off, z = P[i].z + R[i].z * s * off;
      if (!okSpot(x, z, Math.max(w, d) / 2)) continue;
      // keep clear of every road, including other stretches of this one
      const n = track.near(x, z, 2); if (n && n.d < W[n.i] / 2 + 2.5 + Math.min(w, d) / 2) continue;
      addHouse(x, z, Math.atan2(-T[i].z, T[i].x), w, d, (Z[i] === 'walls' || Z[i] === 'diamond' ? 9 : 7) + R1() * 4, { i, s });
    }
  }
  // fill the walled city, the Bogside, the Waterside and the rest
  for (let gx = -560; gx < 520; gx += 11) for (let gz = -420; gz < 620; gz += 11) {
    const x = gx + (R1() - .5) * 3, z = gz + (R1() - .5) * 3;
    const e = wallE(x, z);
    const inside = e < .9;
    const far = Math.hypot(x + 40, z - 100);
    const density = inside ? .85 : (.55 + .35 * Math.sin(x / 70) * Math.cos(z / 83)) * (far < 520 ? 1 : .35);
    if (R1() > density) continue;
    if (!okSpot(x, z, 6) || !roadClear(x, z, 6)) continue;
    if (track.def.base(x, z) < 1.2 && !inside) continue;
    const yaw = (inside ? 0 : Math.round(Math.sin(x / 90 + z / 120) * 2) * .35);
    addHouse(x, z, yaw, 8 + R1() * 2, 8 + R1() * 2, inside ? 9 + R1() * 4 : 6 + R1() * 3);
  }
  ctx.houses(houses);

  // ---------- shop fronts, pubs and street names Derry folk will spot ----------
  {
    const STYLE = {
      pub: ['#123b2a', '#e8c66a', '700 italic 60px Georgia, serif'],
      pub2: ['#4a1414', '#f1dca0', '700 italic 60px Georgia, serif'],
      shop: ['#1d3557', '#ffffff', '900 58px Bungee, Impact, sans-serif'],
      shop2: ['#f2c230', '#1d3557', '900 58px Bungee, Impact, sans-serif'],
      shop3: ['#ffffff', '#b0503a', '900 58px Bungee, Impact, sans-serif'],
      cafe: ['#f6d6dc', '#6b2140', '700 60px Georgia, serif'],
      chip: ['#d8342c', '#fff4c4', '900 58px Bungee, Impact, sans-serif'],
      dept: ['#2b2b2b', '#e8c66a', '700 64px Georgia, serif'],
      plate: ['#f7f5ee', '#111111', '700 56px Arial, sans-serif'],
    };
    const SIGNS = [
      ['AUSTINS', -176, 84, 'dept'], ['RICHMOND CENTRE', -152, 66, 'shop'], ['CRAFT VILLAGE', -140, 62, 'shop2'], ['WEE BUNS BAKERY', -130, 58, 'shop3'],
      ['THE ANCHOR', -143, 140, 'pub'], ['STALL THE BALL CHIPPY', -153, 128, 'chip'], ['MILLENNIUM FORUM', -133, 154, 'shop'],
      ['CATCH YERSELF ON CAFÉ', -196, 112, 'cafe'], ['PRIMROSE CAFÉ', -100, 216, 'cafe'], ["DOHERTY'S BUTCHERS", -92, 228, 'shop3'],
      ['WILE GOOD RECORDS', -114, 190, 'shop2'], ["PEADAR O'DONNELL'S", -119, 178, 'pub'], ['THE GWEEDORE', -105, 202, 'pub2'],
      ['BOUND FOR BOSTON', 82, 92, 'pub'], ['DANDER INN', 84, 122, 'pub2'], ['MASONS', 78, 152, 'pub'], ['YE BOY YE TAXIS', 80, 178, 'shop2'],
      ['FOYLESIDE', -110, 58, 'shop'], ['BADGERS', -70, 250, 'pub2'],
    ];
    const PLATES = [['SHIPQUAY STREET', -146, 64], ['FERRYQUAY STREET', -147, 134], ['CARLISLE ROAD', -90, 232], ['DUKE STREET', 70, 228], ['THE DIAMOND', -168, 112]];
    const street = houses.filter(h => h.meta);
    const used = new Set();
    const attach = (text, x, z, st, y0, wMax, hgt) => {
      let best = null, bd = 1e9;
      for (const h of street) { if (used.has(h) && st !== 'plate') continue; const d = Math.hypot(h.x - x, h.z - z); if (d < bd) { bd = d; best = h; } }
      if (!best || bd > 45) return;
      if (st !== 'plate') used.add(best);
      const { i, s } = best.meta, fx = -R[i].x * s, fz = -R[i].z * s;
      const [bg, fg, font] = STYLE[st];
      const w = Math.min(best.w - .8, wMax);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hgt), new THREE.MeshLambertMaterial({ map: textTex(text, 1024, Math.round(1024 * hgt / w), bg, fg, font.replace(/\d+px/, Math.round(1024 * hgt / w * .62) + 'px')) }));
      m.position.set(best.x + fx * (best.d / 2 + .06), best.y + y0, best.z + fz * (best.d / 2 + .06));
      m.rotation.y = Math.atan2(fx, fz);
      scene.add(m);
    };
    for (const [t, x, z, st] of SIGNS) attach(t, x, z, st, 3.3, 7.5, 1.1);
    for (const [t, x, z] of PLATES) attach(t, x, z, 'plate', 2.6, 3.4, .5);

  }
  // bunting strung across Shipquay Street, Ferryquay Street and Carlisle Road
  ctx.bunting(Array.from({ length: Math.ceil(N / 9) }, (_, k) => k * 9).filter(i => Z[i] === 'walls' || (i > 375 && i < 420)));

  // ---------- life: boats and gulls ----------
  ctx.gulls(14, -60, 80, 280);
  {
    const boats = [];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.Group();
      g.add(box(3, 1.2, 8, mat(k === 1 ? '#c0392b' : '#f4f4f4'), 0, .2, 0), box(2.4, 1.6, 3, mat('#1d3557'), 0, 1.4, -.5));
      g.userData.live = true; scene.add(g); boats.push({ g, z: -300 + k * 260, v: (k % 2 ? 1 : -1) * (3 + k), lane: (k - 1) * 12 });
    }
    animated.push((dt, t) => {
      for (const b of boats) {
        b.z += b.v * dt; if (b.z > 600) b.z = -500; if (b.z < -500) b.z = 600;
        b.g.position.set(riverX(b.z) + b.lane, -.2 + Math.sin(t * 1.5 + b.lane) * .1, b.z); b.g.rotation.y = b.v > 0 ? 0 : Math.PI;
      }
    });
  }


  return { cannons, tree: (x, z) => okSpot(x, z, 3) && wallE(x, z) > 1.1 && !houses.some(h => Math.abs(h.x - x) < h.r + 2 && Math.abs(h.z - z) < h.r + 2) && 'round' };
  },
};

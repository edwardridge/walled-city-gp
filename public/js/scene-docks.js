// The docks at Lisahally: container stacks, cranes, a ship at the quay, the big shed and timber yards.
import * as THREE from '../lib/three.module.min.js';
import { mat, box, cyl, textTex, canvasTex, roofGeometry, Beams } from './kit.js';

const C = (c) => new THREE.Color(c), yard = C('#8a8c8b'), yard2 = C('#7b7f80'), weeds = C('#6f9a4f'), grassA = C('#6fa04a'), mud = C('#8f876c');

export const DOCKS = {
  banner: 'FOYLE DOCKS', trees: 260, squares: 0, flowers: ['#ffd84a', '#ffffff'],
  paint(x, z, h, steep, c) {
    if (x < -84) { c.copy(x < -300 ? grassA : mud); return x < -470 && h > 2; }
    const inYard = x < 285 && z > -200 && z < 225; if (inYard) { c.copy(yard).lerp(yard2, Math.sin(x / 13) * Math.sin(z / 17) > .1 ? 1 : 0); return false; }
    c.copy(grassA).lerp(weeds, Math.sin(x / 19) * Math.cos(z / 27) * .5 + .5); return true;
  },
  build(ctx) {
    const { scene, track, R1, keepClear, animated, roadClear, clearOf, ground, nightOnly, lampMat } = ctx, { N, P, T, R, W, Z, Y, bridge } = track;
    const steel = mat('#d9542b'), blue = mat('#1f5fa8'), dark = mat('#2c3238'), white = mat('#eceff0');

    // the big shed, with the road running through the middle of it
    const SX = 147, SZ = 13.5; keepClear.push([SX - 24, SZ, 20], [SX, SZ, 20], [SX + 24, SZ, 20]);
    {
      const len = 66, wid = 25, h = 11, tin = new THREE.MeshLambertMaterial({ color: '#7fa0ad', side: THREE.DoubleSide, map: canvasTex(64, 8, (g, w, q) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, q); g.fillStyle = '#c4c9cc'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 4, q); }) }); tin.map.repeat.set(12, 1);
      for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, .4), tin); m.position.set(SX, 3 + h / 2, SZ + s * wid / 2); scene.add(m); const r = new THREE.Mesh(new THREE.BoxGeometry(len + 2, .4, wid / 2 + 1.6), tin); r.position.set(SX, 3 + h + 2.1, SZ + s * wid / 4); r.rotation.x = s * .33; scene.add(r); }
      const ribs = new Beams(mat('#c14a2a'), .35), v = (x, y, z) => new THREE.Vector3(x, y, z);
      for (let x = SX - len / 2; x <= SX + len / 2 + .1; x += 11) { const L = SZ - wid / 2 + .5, Q = SZ + wid / 2 - .5, y = 3 + h; ribs.add(v(x, 3, L), v(x, y, L)); ribs.add(v(x, 3, Q), v(x, y, Q)); ribs.add(v(x, y, L), v(x, y + 4, SZ)); ribs.add(v(x, y, Q), v(x, y + 4, SZ)); ribs.add(v(x, y, L), v(x, y, Q), .22); }
      scene.add(ribs.mesh());
      const strip = mat('#fff3c8', { emissive: '#ffe9a8' }); for (let x = SX - 26; x < SX + 30; x += 11) scene.add(box(4.5, .25, .7, strip, x, 3 + h - .3, SZ - 5), box(4.5, .25, .7, strip, x, 3 + h - .3, SZ + 5));
      for (const [x, ry] of [[SX + len / 2 + .3, Math.PI / 2], [SX - len / 2 - .3, -Math.PI / 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(17, 2.4), new THREE.MeshLambertMaterial({ map: textTex('SHED No. 4  ·  KEEP HER LIT', 1024, 144, '#1d3557', '#f2c230', '900 80px Bungee, Impact, sans-serif') })); m.position.set(x, 3 + h - .6, SZ); m.rotation.y = ry; scene.add(m); }
    }

    // containers, stacked up to four high beside the road and filling the yard
    {
      const list = [], names = ['#c8402f', '#1f6fb0', '#e8a72c', '#3b8f5a', '#dadfe0', '#7a4a9a', '#e06a2c', '#2f8f96'].map(C);
      const stack = (x, z, yaw, n) => { for (let k = 0; k < n; k++) list.push([x, 3 + k * 2.75, z, yaw, Math.floor(R1() * 8)]); keepClear.push([x, z, 6.4]); };
      for (const s of [-1, 1]) for (let i = 0; i < N; i += 7) {
        if (bridge[i] || Z[i] === 'shed' || (Z[i] === 'quay' && s * R[i].x < 0)) continue;
        const d = W[i] / 2 + 3.7, x = P[i].x + R[i].x * s * d, z = P[i].z + R[i].z * s * d; if (!roadClear(x, z, -.6) || !roadClear(x + T[i].x * 6, z + T[i].z * 6, -2.4) || !roadClear(x - T[i].x * 6, z - T[i].z * 6, -2.4) || !clearOf(x, z, 5.8) || R1() < .22) continue;
        stack(x, z, Math.atan2(-T[i].z, T[i].x), 1 + Math.floor(R1() * 3.4));
      }
      for (let gx = -30; gx < 270; gx += 15) for (let gz = -185; gz < 210; gz += 7) { const x = gx + Math.sin(gz) * .4; if (R1() < .55 && Math.floor(gz / 28) % 3 && roadClear(x, gz, 5) && clearOf(x, gz, 6)) { for (let k = 0, n = 1 + Math.floor(R1() * 4); k < n; k++) list.push([x, 3 + k * 2.75, gz, 0, Math.floor(R1() * 8)]); keepClear.push([x, gz, 4]); } }
      const rib = canvasTex(128, 32, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x, 0, 3, h); } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(44, 11, 40, 9); });
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(12.2, 2.65, 2.6).translate(0, 1.33, 0), new THREE.MeshLambertMaterial({ map: rib }), list.length), o = new THREE.Object3D();
      list.forEach(([x, y, z, a, c], k) => { o.position.set(x, y, z); o.rotation.y = a; o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, names[c]); }); scene.add(im);
    }

    // two gantry cranes over the quay, their hooks going up and down
    for (const [z, m, ph] of [[-46, steel, 0], [96, blue, 2]]) {
      const b = new Beams(m, 1), v = (x, y, q) => new THREE.Vector3(x, y, z + q);
      for (const q of [-9, 9]) { b.add(v(-82, 3, q), v(-80, 34, q)); b.add(v(-41, 3, q), v(-44, 34, q)); b.add(v(-82, 18, q), v(-42, 18, q), .7); b.add(v(-82, 18, q), v(-44, 34, q), .5); b.add(v(-150, 36, q * .35), v(-30, 36, q * .35), 1.2); b.add(v(-62, 52, 0), v(-148, 37, q * .3), .3); b.add(v(-62, 52, 0), v(-32, 37, q * .3), .3); b.add(v(-62, 36, q * .5), v(-62, 52, 0), .7); }
      for (const x of [-81, -43]) { b.add(v(x, 34, -9), v(x, 34, 9)); b.add(v(x, 18, -9), v(x, 18, 9), .7); } scene.add(b.mesh()); keepClear.push([-41, z - 9, 3], [-41, z + 9, 3]);
      const load = new THREE.Group(); load.userData.live = true; load.add(box(2.6, 2.6, 12, mat('#e8a72c'), 0, 0, 0), box(.1, 40, .1, dark, 0, 21.3, 4), box(.1, 40, .1, dark, 0, 21.3, -4)); load.scale.y = 1; scene.add(load);
      animated.push((dt, t) => { const u = t * .12 + ph; load.position.set(-108 + Math.sin(u) * 22, 24 + Math.sin(u * 2.3) * 8, z); for (const c of [load.children[1], load.children[2]]) { const l = 36 - load.position.y; c.scale.y = l / 40; c.position.y = l / 2 + 1; } });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(.7, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff3b2f' })); beacon.position.set(-62, 53, z); beacon.userData.live = beacon.userData.noShadow = true; scene.add(beacon); animated.push((dt, t) => { beacon.visible = (t + ph) % 1.4 < .7; });
    }

    // a container ship tied up alongside, and a tug fussing about
    {
      const g = new THREE.Group(); g.position.set(-106, 0, 20); const hull = mat('#8f2f2a'), up = mat('#23384d');
      g.add(box(19, 3, 118, hull, 0, .6, 0), box(20, 6, 122, up, 0, 5, 0), box(17, 14, 9, white, 0, 15, 50), box(21, 2.6, 6, white, 0, 23, 49), box(17.2, 1.4, 9.2, mat('#22344a', { emissive: '#8a7440' }), 0, 20, 50), cyl(1.7, 2, 6, steel, 10, 0, 25, 55));
      const bow = new THREE.Mesh(new THREE.CylinderGeometry(10, 7.5, 8.8, 3), up); bow.scale.z = 1.4; bow.rotation.y = Math.PI; bow.position.set(0, 3.7, -65); g.add(bow);
      const cs = ['#c8402f', '#1f6fb0', '#e8a72c', '#3b8f5a', '#dadfe0']; for (let q = -48; q < 40; q += 13) for (let c = -1; c <= 1; c++) for (let k = 0, n = 2 + Math.floor(R1() * 3); k < n; k++) g.add(box(5, 2.6, 12, mat(cs[Math.floor(R1() * 5)]), c * 5.6, 9.4 + k * 2.7, q));
      const nm = new THREE.Mesh(new THREE.PlaneGeometry(24, 3), new THREE.MeshLambertMaterial({ map: textTex('WEE BUNS EXPRESS', 1024, 128, '#23384d', '#ffffff', '900 84px Bungee, Impact, sans-serif') })); nm.rotation.y = Math.PI / 2; nm.position.set(10.06, 5.4, -30); g.add(nm); scene.add(g);
      const tug = new THREE.Group(); tug.userData.live = true; tug.add(box(4.4, 2, 11, mat('#1d1f24'), 0, .4, 0), box(3.2, 3, 4, mat('#d8342c'), 0, 2.8, -.5), box(3.3, 1, 3, white, 0, 4.6, -.5), cyl(.5, .6, 2.6, mat('#f2c230'), 8, 0, 5, 2.2)); scene.add(tug);
      animated.push((dt, t) => { const a = t * .06; tug.position.set(-190 + Math.cos(a) * 45, Math.sin(t * 1.4) * .15, 20 + Math.sin(a) * 140); tug.rotation.y = Math.atan2(-Math.sin(a) * 45, Math.cos(a) * 140); });
    }

    // pillars under the flyover, timber stacks, tanks and floodlights
    { const pm = mat('#a3a5a4'); for (let i = 0; i < N; i += 9) if (bridge[i] && Y[i] > 6.5 && roadClear(P[i].x, P[i].z, -99)) for (const s of [-1, 1]) { const x = P[i].x + R[i].x * s * W[i] * .32, z = P[i].z + R[i].z * s * W[i] * .32; scene.add(cyl(.9, 1.1, Y[i] - 3.6, pm, 10, x, 3 + (Y[i] - 3.6) / 2 - .4, z)); } }
    { const list = [], o = new THREE.Object3D(); for (const [x, z] of [[100, 60], [112, 84], [100, 112], [110, 138], [98, 166], [16, 96], [18, 122], [6, 60]]) if (roadClear(x, z, 6)) { keepClear.push([x, z, 9]); for (let r = 0; r < 5; r++) for (let k = 0; k < 7 - r; k++) list.push([x, 3.7 + r * 1.12, z + (k - (6 - r) / 2) * 1.3]); }
      const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(.62, .66, 13, 8).rotateZ(Math.PI / 2), [mat('#7a5534'), mat('#d9b27a'), mat('#d9b27a')], list.length); list.forEach(([x, y, z], k) => { o.position.set(x, y, z); o.updateMatrix(); im.setMatrixAt(k, o.matrix); }); im.castShadow = im.receiveShadow = true; scene.add(im); }
    for (const [x, z, r] of [[298, 60, 13], [330, 84, 11], [300, 100, 10]]) { scene.add(cyl(r, r, 15, white, 24, x, 10, z), cyl(r + .1, r + .1, 1.6, mat('#d8342c'), 24, x, 15, z), cyl(0, r, 2.6, white, 24, x, 18.8, z)); keepClear.push([x, z, r + 2]); }
    for (const [x, z] of [[-30, -100], [20, -118], [70, -40], [190, -60], [214, 40], [96, 86], [44, 130], [-20, 110], [-34, 10]]) { if (!roadClear(x, z, 0)) continue; scene.add(cyl(.3, .45, 20, dark, 8, x, 13, z), box(5, 1, 1.2, lampMat, x, 23, z)); const g = new THREE.Mesh(new THREE.CircleGeometry(17, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe2a8', transparent: true, opacity: .13, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); g.position.set(x, 3.2, z); g.visible = false; g.renderOrder = 2; g.userData.noShadow = true; scene.add(g); nightOnly.push(g); }
    ctx.gulls(12, -90, 30, 240); ctx.bunting([1, 8, 15]);
    return { cannons: [{ muzzle: new THREE.Vector3(-106, 29, 75), out: 0 }], tree: (x, z, r) => (x > 292 || z > 235 || z < -205) && x > -84 && (r < .7 ? 'round' : 'gorse') };
  },
};

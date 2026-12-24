// The marching band: bowler hats, orange sashes, flutes and two big drums, parading back and forth across the road
// at Ebrington. Drive into them and they go over like skittles, then dust themselves off and march on.
// Where each marcher should be depends only on the race clock, so every phone in an online race sees the same parade;
// who has been knocked over is worked out on each phone from the cars it can see.
import * as THREE from '../lib/three.module.min.js';
import { textTex } from './kit.js';

const SPEED = 2.4, HALF = 19, TURN = 3.2, SIZE = 1.2, GRAV = 20;      // marching pace, half the route's length, turning circle, height
const LOOP = 4 * HALF + 2 * Math.PI * TURN;

// one coloured part: [geometry, colour, x, y, z, rotation x, y, z]
function merge(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color(), o = new THREE.Object3D();
  for (const [geo, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.updateMatrix(); g.applyMatrix4(o.matrix); c.set(colour);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let k = 0; k < g.attributes.position.count; k++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d), cy = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
const SUIT = '#23263a', ORANGE = '#f58220', SKIN = '#e8b896', GOLD = '#f2c230', WHITE = '#f7f4ea';
// a sheep: a woolly lump on four black legs, looking where it's going
function sheep() {
  const wool = '#f3efe4', p = [], lump = (r, x, y, z) => p.push([new THREE.IcosahedronGeometry(r, 1), wool, x, y, z]);
  lump(.42, 0, .78, .12); lump(.44, 0, .82, -.26); lump(.36, .17, .9, -.05); lump(.36, -.17, .9, -.08); lump(.2, 0, 1.16, .5);
  p.push([bx(.24, .26, .36), '#26221f', 0, 1.02, .68], [bx(.5, .07, .12), '#26221f', 0, 1.12, .58], [bx(.05, .06, .03), '#ffffff', .09, 1.08, .865], [bx(.05, .06, .03), '#ffffff', -.09, 1.08, .865], [bx(.14, .16, .1), '#d8342c', .3, .98, -.3]);
  for (const s of [-1, 1]) for (const z of [-.36, .3]) p.push([bx(.1, .5, .1), '#26221f', s * .2, .25, z]);
  return merge(p);
}
function person(kind) {
  const p = [
    [bx(.5, .68, .3), SUIT, 0, 1.12, 0], [bx(.16, .3, .02), WHITE, 0, 1.3, .155],
    [bx(.13, .62, .04), ORANGE, -.13, 1.16, .17, 0, 0, .32], [bx(.13, .62, .04), ORANGE, .13, 1.16, .17, 0, 0, -.32],
    [bx(.44, .3, .04), ORANGE, 0, 1.32, -.17], [bx(.52, .05, .32), GOLD, 0, 1.47, 0],
    [new THREE.SphereGeometry(.19, 10, 8), SKIN, 0, 1.66, 0],
    [cy(.29, .29, .04, 14), '#111', 0, 1.77, 0], [new THREE.SphereGeometry(.2, 10, 6, 0, 7, 0, Math.PI / 2), '#111', 0, 1.77, 0],
  ];
  const arms = (z, y, rx) => { for (const s of [-1, 1]) p.push([bx(.13, .5, .13), SUIT, s * .31, y, z, rx], [bx(.13, .12, .14), WHITE, s * .28, y + .22, z + .24]); };
  if (kind === 'flute') { arms(.12, 1.26, -2.1); p.push([cy(.025, .025, .8, 6), '#3a2416', .22, 1.6, .24, 0, 0, Math.PI / 2]); }
  else if (kind === 'drum') {
    arms(.16, 1.2, -1.2);
    p.push([cy(.62, .62, .55, 16), '#6b2fa0', 0, 1.0, .62, 0, 0, Math.PI / 2]);
    for (const s of [-1, 1]) p.push([cy(.66, .66, .07, 16), ORANGE, s * .27, 1.0, .62, 0, 0, Math.PI / 2], [cy(.58, .58, .03, 16), WHITE, s * .32, 1.0, .62, 0, 0, Math.PI / 2]);
  } else if (kind === 'pole') { arms(.12, 1.2, -1.6); p.push([cy(.04, .04, 3, 6), GOLD, 0, 1.75, .36], [new THREE.SphereGeometry(.1, 8, 6), GOLD, 0, 3.3, .36]); }
  else { arms(.12, 1.2, -1.4); p.push([cy(.035, .035, 1.7, 6), WHITE, .3, 1.5, .42, 0, 0, -.35], [new THREE.SphereGeometry(.13, 8, 6), GOLD, .6, 2.32, .42]); }
  return merge(p);
}

export function buildBand(scene, track) {
  const flock = track.parade.kind === 'sheep';
  const { i: at } = track.parade, C = track.P[at], out = track.R[at], along = track.T[at];
  // the ranks: [kind, metres behind the leader, sideways]
  const plan = [['leader', 0, 0], ['pole', 1.8, -1.25], ['pole', 1.8, 1.25]];
  for (let k = 0; k < 3; k++) for (const s of [-1.2, 0, 1.2]) plan.push(['flute', 3.6 + k * 1.5, s]);
  plan.push(['drum', 8.4, -1], ['drum', 8.4, 1]);
  if (flock) { plan.length = 0; for (let k = 0; k < 16; k++) plan.push(['sheep', k * 1.25 + (k % 3) * .5, ((k * 7) % 5 - 2) * .95]); }
  const men = plan.map(([kind, back, side], n) => ({ kind, back, side, n, mode: 'march', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, tip: 0, tx: 1, tz: 0, spin: 0, t: 0, byPlayer: false }));

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const all = new THREE.Group(); scene.add(all);
  const inst = (geo, m, n) => { const im = new THREE.InstancedMesh(geo, m, n); im.frustumCulled = false; im.castShadow = !m.transparent; all.add(im); return im; };
  const kinds = {};
  for (const k of flock ? ['sheep'] : ['leader', 'pole', 'flute', 'drum']) { const list = men.filter(m => m.kind === k); kinds[k] = { list, mesh: inst(flock ? sheep() : person(k), mat, list.length) }; }
  const legs = inst(merge([[bx(.18, .8, .2), '#1b1d2b', 0, -.36, 0], [bx(.19, .1, .32), '#0c0c0c', 0, -.75, .05]]), mat, men.length * 2);
  const shade = inst(new THREE.CircleGeometry(.5, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .28, depthWrite: false }), men.length);
  shade.renderOrder = 3;
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(2.45, 1.2), new THREE.MeshLambertMaterial({ map: textTex('WALLED CITY FLUTE BAND', 512, 224, '#5a2587', '#ffb347', '900 60px Bungee, Impact, sans-serif'), side: THREE.DoubleSide }));
  all.add(banner); if (flock) { banner.visible = legs.visible = false; }

  // where a marcher belongs at time t: up one side, wheel round, back down the other
  function slot(m, t, o) {
    let s = (((t * SPEED - m.back) % LOOP) + LOOP) % LOOP, a, b, dx, dz;      // a: across the road, b: along it
    const run = 2 * HALF, arc = Math.PI * TURN;
    if (s < run) { a = s - HALF; b = TURN; dx = 1; dz = 0; }
    else if (s < run + arc) { const q = (s - run) / TURN; a = HALF + Math.sin(q) * TURN; b = Math.cos(q) * TURN; dx = Math.cos(q); dz = -Math.sin(q); }
    else if (s < 2 * run + arc) { a = HALF - (s - run - arc); b = -TURN; dx = -1; dz = 0; }
    else { const q = (s - 2 * run - arc) / TURN; a = -HALF - Math.sin(q) * TURN; b = -Math.cos(q) * TURN; dx = -Math.cos(q); dz = Math.sin(q); }
    a -= dz * m.side; b += dx * m.side;
    o.x = C.x + out.x * a + along.x * b; o.z = C.z + out.z * a + along.z * b;
    o.yaw = Math.atan2(out.x * dx + along.x * dz, out.z * dx + along.z * dz);
    return o;
  }
  function ground(x, z) { const n = track.near(x, z, 2); return n && n.d < track.W[n.i] / 2 + 1 ? track.Y[n.i] + .04 : track.groundHeight(x, z) + .04; }

  function topple(m, vx, vz, up, byPlayer) {
    const v = Math.hypot(vx, vz) || 1, lim = Math.min(1, 11 / v);
    m.mode = 'fly'; m.vx = vx * lim; m.vz = vz * lim; m.vy = up; m.t = 0; m.byPlayer = byPlayer;
    m.tx = vz / v; m.tz = -vx / v; m.tip = Math.max(m.tip, .1); m.spin = 5 + Math.random() * 6;   // roll the way they were hit
  }
  const want = { x: 0, z: 0, yaw: 0 }, o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), qt = new THREE.Quaternion(), qy = new THREE.Quaternion();
  let drop = 0;

  const band = {
    men, sheep: flock, pos: new THREE.Vector3(C.x, C.y, C.z), playing: !flock,
    remove() { all.removeFromParent(); all.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); }); },
    show(on) { all.visible = on; },
    reset() { for (const m of men) { m.mode = 'march'; m.tip = 0; m.t = 0; } drop = 0; },
    // cars: [{x, z, y, vx, vz, ends: [ax, az, bx, bz], hw, isPlayer}]; onHit(car index, marcher) for each one a car knocks over,
    // onFall(byPlayer) for every marcher that goes down
    update(t, dt, cars = [], onHit, onFall) {
      for (const m of men) {
        slot(m, t, want);
        if (m.mode === 'march') { m.x = want.x; m.z = want.z; m.yaw = want.yaw; m.y = ground(m.x, m.z); }
        else if (m.mode === 'fly') {
          m.vy -= GRAV * dt; m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt; m.tip += m.spin * dt;
          const g = ground(m.x, m.z);
          if (m.y <= g && m.vy < 0) {
            m.y = g;
            if (m.vy < -4) { m.vy *= -.35; m.vx *= .6; m.vz *= .6; m.spin *= .6; }
            else { m.mode = 'down'; m.t = 1.6 + Math.random() * 1.2; m.tip %= 2 * Math.PI; m.lie = m.tip > Math.PI ? 1.5 * Math.PI : Math.PI / 2; }
          }
          // skittles: a flying bandsman takes out the ones he lands on
          if (Math.hypot(m.vx, m.vz) > 2.5 && m.y - g < 1.4) for (const q of men) if (q.mode === 'march' && Math.hypot(q.x - m.x, q.z - m.z) < 1.35) {
            topple(q, m.vx * .8 + (q.x - m.x) * 2, m.vz * .8 + (q.z - m.z) * 2, 3 + Math.random() * 2, m.byPlayer); onFall?.(m.byPlayer);
          }
        } else if (m.mode === 'down') {
          m.vx *= Math.exp(-dt * 6); m.vz *= Math.exp(-dt * 6); m.x += m.vx * dt; m.z += m.vz * dt; m.y = ground(m.x, m.z);
          m.tip += (m.lie - m.tip) * Math.min(1, dt * 12);
          if ((m.t -= dt) <= 0) { m.mode = 'rise'; if (m.lie > Math.PI) m.tip -= 2 * Math.PI; }
        } else {                                      // up again, and a trot back to his place
          m.tip *= Math.exp(-dt * 6);
          if (Math.abs(m.tip) < .25) {
            const dx = want.x - m.x, dz = want.z - m.z, d = Math.hypot(dx, dz), st = Math.min(d, 6.5 * dt);
            if (d < .2) { m.mode = 'march'; m.tip = 0; } else { m.x += dx / d * st; m.z += dz / d * st; m.yaw = Math.atan2(dx, dz); }
          }
          m.y = ground(m.x, m.z);
        }
        if (m.mode === 'march' || (m.mode === 'rise' && Math.abs(m.tip) < .25)) for (let k = 0; k < cars.length; k++) {
          const c = cars[k]; if (Math.abs(c.y - m.y) > 1.6 || Math.abs(c.x - m.x) > 6 || Math.abs(c.z - m.z) > 6) continue;
          const [ax, az, ex, ez] = c.ends, ux = ex - ax, uz = ez - az, f = Math.max(0, Math.min(1, ((m.x - ax) * ux + (m.z - az) * uz) / (ux * ux + uz * uz || 1)));
          let nx = m.x - ax - ux * f, nz = m.z - az - uz * f; const d = Math.hypot(nx, nz) || 1;
          if (d > c.hw + .4) continue;
          nx /= d; nz /= d; const sp = Math.hypot(c.vx, c.vz);
          topple(m, c.vx * .75 + nx * (2 + sp * .2), c.vz * .75 + nz * (2 + sp * .2), 2 + sp * .22 + Math.random() * 2, c.isPlayer);
          onHit?.(k, m); onFall?.(c.isPlayer); break;
        }
      }
      // draw them
      for (const { list, mesh } of Object.values(kinds)) {
        list.forEach((m, k) => {
          const step = Math.sin(t * 7.2 + (m.mode === 'rise' ? m.n : 0)), walking = m.mode === 'march' || m.mode === 'rise', lift = Math.abs(Math.sin(m.tip)) * .28;
          qy.setFromAxisAngle(up, m.yaw); axis.set(m.tx, 0, m.tz); qt.setFromAxisAngle(axis, m.tip).multiply(qy);
          o.quaternion.copy(qt); o.scale.setScalar(SIZE); o.position.set(m.x, m.y + lift + (walking ? Math.abs(step) * .05 : 0) + (1 - Math.cos(m.tip)) * (m.mode === 'fly' ? .8 : 0), m.z); o.updateMatrix(); mesh.setMatrixAt(k, o.matrix);
          for (const s of [0, 1]) {
            const hip = axis.set((s ? .13 : -.13) * SIZE, .8 * SIZE, 0).applyQuaternion(qt), swing = (walking ? step * .5 : Math.sin(t * 16 + m.n) * .7 * (m.mode === 'fly' ? 1 : 0)) * (s ? 1 : -1);
            const p = o.position.clone(); o.position.add(hip); o.rotateX(swing); o.updateMatrix(); legs.setMatrixAt(m.n * 2 + s, o.matrix); o.position.copy(p); o.quaternion.copy(qt);
          }
          o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.position.set(m.x, ground(m.x, m.z) + .02, m.z); o.updateMatrix(); shade.setMatrixAt(m.n, o.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
      legs.instanceMatrix.needsUpdate = true; shade.instanceMatrix.needsUpdate = true;
      // the banner hangs between its two bearers, and drops flat if either of them does
      const a = men[1], b = men[2], both = a.mode === 'march' && b.mode === 'march';
      drop += ((both ? 0 : 1) - drop) * Math.min(1, dt * (both ? 3 : 7));
      if (both) { banner.position.x = (a.x + b.x) / 2 + Math.sin(a.yaw) * .42; banner.position.z = (a.z + b.z) / 2 + Math.cos(a.yaw) * .42; banner.userData.y = a.y; banner.rotation.y = a.yaw; }
      banner.rotation.order = 'YXZ'; banner.rotation.x = -drop * Math.PI / 2 + Math.sin(t * 3) * .05 * (1 - drop); banner.position.y = (banner.userData.y || C.y) + .12 + (1 - drop) * 2.95;
      const mid = men[7]; band.pos.set(mid.x, mid.y, mid.z);
      band.playing = men.filter(m => m.mode === 'march').length > men.length * .6;
    },
  };
  return band;
}

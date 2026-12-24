// Builds cartoon Derry around the track: land, the Foyle, roads, landmarks, houses and trees.
import * as THREE from '../lib/three.module.min.js';
import { riverX, RIVER_HALF, wallE, WALL, DIAMOND, baseHeight, overWater } from './track.js';

// ---------- small helpers ----------
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mats = new Map();
export function mat(color, extra = {}) {
  const k = color + JSON.stringify(extra);
  if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial({ color, ...extra }));
  return mats.get(k);
}
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function noise(g, w, h, n, a, b) { for (let i = 0; i < n; i++) { g.fillStyle = Math.random() < .5 ? a : b; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }
export function textTex(text, w, h, bg, fg, font) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    // shrink the lettering until it fits
    let size = parseFloat(font.match(/([\d.]+)px/)[1]);
    while (g.measureText(text).width > w * .9 && size > 10) { size = Math.floor(size * .92); g.font = font.replace(/[\d.]+px/, size + 'px'); }
    g.fillText(text, w / 2, h / 2 + 2);
  }, false);
}
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const cyl = (r1, r2, h, m, seg = 12, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); o.position.set(x, y, z); return o; };

// a pitched roof: base 1x1 at y=0, ridge along x at y=1
function roofGeometry() {
  const v = [
    -.5, 0, -.5, .5, 1, 0, .5, 0, -.5, -.5, 0, -.5, -.5, 1, 0, .5, 1, 0,      // front slope (corners run anticlockwise seen from outside)
    .5, 0, .5, -.5, 1, 0, -.5, 0, .5, .5, 0, .5, .5, 1, 0, -.5, 1, 0,         // back slope
    -.5, 0, .5, -.5, 1, 0, -.5, 0, -.5,                                     // gable
    .5, 0, -.5, .5, 1, 0, .5, 0, .5,                                        // gable
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

// beams between two points, collected into one instanced mesh
class Beams {
  constructor(material, thickness) { this.m = material; this.t = thickness; this.list = []; }
  add(a, b, t = this.t) { this.list.push([a.clone(), b.clone(), t]); }
  mesh() {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.m, this.list.length);
    const o = new THREE.Object3D();
    this.list.forEach(([a, b, t], i) => {
      o.position.copy(a).add(b).multiplyScalar(.5);
      o.lookAt(b); o.scale.set(t, t, a.distanceTo(b));
      o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    });
    return im;
  }
}

// ---------- textures ----------
function makeTextures() {
  const asphalt = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#4d5058'; g.fillRect(0, 0, w, h); noise(g, w, h, 900, '#45484f', '#575a62');
    g.fillStyle = '#f4f1e6'; g.fillRect(5, 0, 4, h); g.fillRect(w - 9, 0, 4, h);
    g.fillRect(w / 2 - 2, 0, 4, h * .45);
  });
  const paving = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#c9bca5'; g.fillRect(0, 0, w, h); noise(g, w, h, 500, '#bfb29b', '#d3c7b1');
    g.strokeStyle = '#ab9d86'; g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, h); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); }
  });
  const cobbles = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#6f6862'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const l = 95 + Math.random() * 30; g.fillStyle = `rgb(${l + 8},${l},${l - 6})`;
      g.beginPath(); g.ellipse(x * 16 + 8 + (y % 2) * 8, y * 16 + 8, 7, 6.5, 0, 0, 7); g.fill();
    }
  });
  const facade = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); noise(g, w, h, 300, '#f2f2f2', '#ffffff');
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
      const x = 14 + c * 38, y = 18 + r * 52;
      g.fillStyle = '#e8e3d8'; g.fillRect(x - 3, y - 3, 26, 36);
      g.fillStyle = '#2e3b4c'; g.fillRect(x, y, 20, 30);
      g.fillStyle = '#5b7491'; g.fillRect(x + 2, y + 2, 7, 12);
      g.fillStyle = '#e8e3d8'; g.fillRect(x + 9, y, 2, 30); g.fillRect(x, y + 14, 20, 2);
    }
    g.fillStyle = '#d9d2c4'; g.fillRect(0, h - 8, w, 8);
  }, false);
  const gothic = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); noise(g, w, h, 400, '#eeeeee', '#ffffff');
    for (let c = 0; c < 3; c++) {
      const x = 16 + c * 38; g.fillStyle = '#2c3446';
      g.beginPath(); g.moveTo(x, 110); g.lineTo(x, 40); g.quadraticCurveTo(x + 10, 14, x + 20, 40); g.lineTo(x + 20, 110); g.fill();
      g.fillStyle = '#7f5f9e'; g.fillRect(x + 4, 50, 5, 20); g.fillStyle = '#c99a3d'; g.fillRect(x + 11, 60, 5, 20);
    }
  }, false);
  const clock = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#b0503a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f7f1e1'; g.beginPath(); g.arc(64, 64, 54, 0, 7); g.fill();
    g.strokeStyle = '#222'; g.lineWidth = 4; g.beginPath(); g.arc(64, 64, 54, 0, 7); g.stroke();
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.fillStyle = '#222'; g.fillRect(64 + Math.sin(a) * 44 - 3, 64 - Math.cos(a) * 44 - 3, 6, 6); }
    g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(64, 64); g.lineTo(64, 28); g.moveTo(64, 64); g.lineTo(90, 74); g.stroke();
  }, false);
  const chevron = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#ff8a00'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe14d';
    for (let i = 0; i < 2; i++) { const y = i * 64; g.beginPath(); g.moveTo(0, y + 44); g.lineTo(32, y + 12); g.lineTo(64, y + 44); g.lineTo(64, y + 60); g.lineTo(32, y + 28); g.lineTo(0, y + 60); g.fill(); }
  });
  const hazard = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#f2c230'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b1b1b';
    for (let k = -2; k < 4; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32 + 16, 0); g.lineTo(k * 32 + 16 + 64, h); g.lineTo(k * 32 + 64, h); g.fill(); }
  });
  const checker = canvasTex(64, 16, (g) => { for (let x = 0; x < 8; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); } });
  const water = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(160,190,210,0.55)'; g.lineWidth = 2;
    for (let i = 0; i < 70; i++) { const x = Math.random() * w, y = Math.random() * h, l = 10 + Math.random() * 30; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 3, x + l, y); g.stroke(); }
  });
  // which panes are lit after dark, lined up with the facade above
  const windows = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (const [c, r] of [[0, 0], [2, 0], [1, 1], [2, 1]]) { const x = 14 + c * 38, y = 18 + r * 52; g.fillStyle = r ? '#ffffff' : '#d9a066'; g.fillRect(x, y, 20, 30); g.fillStyle = '#000'; g.fillRect(x + 9, y, 2, 30); g.fillRect(x, y + 14, 20, 2); }
  }, false);
  return { asphalt, paving, cobbles, facade, gothic, clock, chevron, checker, water, hazard, windows };
}

// a soft round glow, used for pools of light
let _glow;
export function glowTex() {
  return _glow ||= canvasTex(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 1, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.4, 'rgba(255,255,255,.42)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }, false);
}

// Most of the city never moves, so everything that shares a paint colour is baked into one mesh:
// hundreds of separate draws become a few dozen, which is what phones struggle with.
function bakeStatic(scene) {
  scene.updateMatrixWorld(true);
  const byMat = new Map();
  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.renderOrder || o.material.transparent) return;
    for (let q = o; q; q = q.parent) if (q.userData.live || q.userData.noShadow || q.userData.noCast) return;
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(o);
  });
  for (const [material, list] of byMat) {
    if (list.length < 2) continue;
    const parts = list.map(o => (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld));
    const total = parts.reduce((t, g) => t + g.attributes.position.count, 0), geo = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const out = new Float32Array(total * size); let at = 0;
      for (const g of parts) { const a = g.attributes[name]; if (a) out.set(a.array.subarray(0, a.count * size), at); at += g.attributes.position.count * size; }
      geo.setAttribute(name, new THREE.BufferAttribute(out, size));
    }
    for (const o of list) o.removeFromParent();
    scene.add(new THREE.Mesh(geo, material));
  }
}

// ---------- the world ----------
export function buildWorld(scene, track) {
  const { N, P, T, R, W, Z, Y, bridge } = track;
  const tex = makeTextures();
  const animated = [], snowy = [];      // snowy: things that change colour when it snows
  const R1 = rng(7);

  // sky, fog and light
  const skyGeo = new THREE.SphereGeometry(3000, 24, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#3f8fd2') }, mid: { value: new THREE.Color('#9fd0ef') }, bot: { value: new THREE.Color('#e9f2ee') } },
    vertexShader: 'varying float vy; void main(){ vy = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying float vy; void main(){ vec3 c = vy > 0.12 ? mix(mid, top, smoothstep(0.12, 0.6, vy)) : mix(bot, mid, smoothstep(-0.05, 0.12, vy)); gl_FragColor = vec4(c,1.0);\n#include <colorspace_fragment>\n}',
  });
  const sky = new THREE.Mesh(skyGeo, skyMat); sky.renderOrder = -1; scene.add(sky);
  scene.fog = new THREE.Fog('#d9ebef', 260, 1500);
  const hemi = new THREE.HemisphereLight('#dcefff', '#7a9a5c', 1.6); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.2); sun.position.set(-300, 500, 250); scene.add(sun, sun.target);
  const cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#c9d7e0', fog: false }), hillMat = new THREE.MeshLambertMaterial({ color: '#6d8f72', flatShading: true });

  // clouds
  {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const im = new THREE.InstancedMesh(g, cloudMat, 90); im.userData.noShadow = true;
    const o = new THREE.Object3D(); let k = 0;
    for (let c = 0; c < 18; c++) {
      const a = R1() * Math.PI * 2, r = 500 + R1() * 900, cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = 230 + R1() * 120;
      for (let p = 0; p < 5; p++) {
        o.position.set(cx + (R1() - .5) * 90, cy + R1() * 10, cz + (R1() - .5) * 40);
        const s = 22 + R1() * 26; o.scale.set(s * 1.6, s * .6, s); o.updateMatrix(); im.setMatrixAt(k++, o.matrix);
      }
    }
    scene.add(im);
    animated.push((dt) => { im.rotation.y += dt * 0.004; });
  }

  // distant hills of Donegal and Tyrone
  {
    const g = new THREE.ConeGeometry(1, 1, 7, 1);
    const im = new THREE.InstancedMesh(g, hillMat, 40); im.userData.noShadow = true;
    const o = new THREE.Object3D();
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * Math.PI * 2 + R1() * .1, r = 1150 + R1() * 350;
      o.position.set(-40 + Math.cos(a) * r, -10, 100 + Math.sin(a) * r);
      o.scale.set(260 + R1() * 260, 120 + R1() * 170, 220 + R1() * 200); o.rotation.y = R1() * 3; o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    }
    scene.add(im);
  }

  // ---------- land ----------
  const isOpen = (z) => z === 'square' || z === 'ebrington' || z === 'diamond';
  {
    const size = 1600, seg = 290;
    const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), snowCol = new Float32Array(pos.count * 3), white = new THREE.Color('#f4f8ff');
    const c = new THREE.Color(), grassA = new THREE.Color('#79b350'), grassB = new THREE.Color('#5d9b45'), hill = new THREE.Color('#6f9a4f'),
      mud = new THREE.Color('#b8ad87'), stone = new THREE.Color('#b9ad9b'), pave = new THREE.Color('#c8bba3'), path = new THREE.Color('#a9a8a2');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) - 40, z = pos.getZ(i) + 100;
      pos.setX(i, x); pos.setZ(i, z);
      const h = track.groundHeight(x, z);
      const n = Math.sin(x / 23) * Math.cos(z / 19) * .5 + .5;
      c.copy(grassA).lerp(grassB, n).lerp(hill, Math.min(1, Math.max(0, (h - 10) / 40)));
      const rd = Math.abs(x - riverX(z));
      if (rd < RIVER_HALF + 10) c.lerp(mud, 1 - Math.max(0, (rd - RIVER_HALF) / 10));
      const e = wallE(x, z); if (e < 1.02) c.copy(stone);
      const nr = track.near(x, z, 2);
      let sink = 0, paved = e < 1.02;
      if (nr && !bridge[nr.i]) {
        const half = W[nr.i] / 2;
        if (nr.d < half + 1) sink = .38;                       // the land's grid is coarse: keep it from poking up through the road
        paved ||= nr.d < half + 6;
        if (isOpen(Z[nr.i]) && nr.d < half + 22) c.copy(pave);
        else if (nr.d < half + 6) c.copy(path);
      }
      pos.setY(i, h - sink);
      col.set([c.r, c.g, c.b], i * 3);
      c.lerp(white, paved ? .55 : rd < RIVER_HALF + 4 ? .3 : .9); snowCol.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const summer = g.attributes.color, winter = new THREE.BufferAttribute(snowCol, 3);
    snowy.push((on) => g.setAttribute('color', on ? winter : summer));
    const land = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); land.userData.noCast = true; scene.add(land);
  }

  // the Foyle
  const waterMat = new THREE.MeshLambertMaterial({ color: '#2f78a8', map: tex.water });
  {
    const g = new THREE.PlaneGeometry(4000, 4000); g.rotateX(-Math.PI / 2);
    tex.water.repeat.set(160, 160);
    const w = new THREE.Mesh(g, waterMat); w.userData.noShadow = true; w.position.y = -0.4; scene.add(w);
    animated.push((dt) => { tex.water.offset.y -= dt * 0.02; tex.water.offset.x += dt * 0.004; });
  }

  // ---------- the road ----------
  const roadMats = { asphalt: new THREE.MeshLambertMaterial({ map: tex.asphalt }), paving: new THREE.MeshLambertMaterial({ map: tex.paving }), cobbles: new THREE.MeshLambertMaterial({ map: tex.cobbles }) };
  const kindOf = (z) => isOpen(z) ? 'paving' : z === 'walls' ? 'cobbles' : 'asphalt';
  tex.paving.repeat.set(1, 1); tex.cobbles.repeat.set(1, 1);
  {
    const lists = { asphalt: [], paving: [], cobbles: [] };
    let dist = 0;
    const edge = (i, s, off, dy) => [P[i].x + R[i].x * s * off, Y[i] + dy, P[i].z + R[i].z * s * off];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, k = kindOf(Z[i]);
      const seg = Math.hypot(P[j].x - P[i].x, P[j].z - P[i].z);
      const a = edge(i, -1, W[i] / 2, .03), b = edge(i, 1, W[i] / 2, .03), c = edge(j, 1, W[j] / 2, .03), d = edge(j, -1, W[j] / 2, .03);
      const v0 = dist / 8, v1 = (dist + seg) / 8; dist += seg;
      const open = k !== 'asphalt';
      const u = open ? [-W[i] / 16, W[i] / 16, W[j] / 16, -W[j] / 16] : [0, 1, 1, 0];
      const vv = open ? [v0 * 1.0, v0, v1, v1] : [v0, v0, v1, v1];
      // each slab is two halves meeting on the centre line, so the line stays straight where the road widens
      const mid = (p, q) => p.map((x, n) => (x + q[n]) / 2), m0 = mid(a, b), m1 = mid(d, c), u0 = (u[0] + u[1]) / 2, u1 = (u[2] + u[3]) / 2;
      lists[k].push([a, m0, m1, d, [u[0], u0, u1, u[3]], vv], [m0, b, c, m1, [u0, u[1], u[2], u1], vv]);
    }
    for (const k in lists) {
      const pos = [], uv = [];
      for (const [a, b, c, d, u, v] of lists[k]) {
        pos.push(...a, ...b, ...c, ...a, ...c, ...d);      // anticlockwise from above, or the road faces the ground and is never drawn
        uv.push(u[0], v[0], u[1], v[1], u[2], v[2], u[0], v[0], u[2], v[2], u[3], v[3]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, roadMats[k]); m.renderOrder = 1; scene.add(m);
    }
  }

  // pavements with kerbs beside the streets
  {
    const pos = [];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (isOpen(Z[i]) || isOpen(Z[j])) continue;
      for (const s of [-1, 1]) {
        if (s === track.lower.side && i >= track.lower.a && i <= track.lower.b) continue;
        const wi = bridge[i] ? 1.6 : 3, wj = bridge[j] ? 1.6 : 3;
        const p = (n, off, dy) => [P[n].x + R[n].x * s * off, Y[n] + dy, P[n].z + R[n].z * s * off];
        const a0 = p(i, W[i] / 2, .03), a1 = p(i, W[i] / 2, .25), a2 = p(i, W[i] / 2 + wi, .25);
        const b0 = p(j, W[j] / 2, .03), b1 = p(j, W[j] / 2, .25), b2 = p(j, W[j] / 2 + wj, .25);
        const q = (A, B, C, D) => s > 0 ? pos.push(...A, ...B, ...C, ...A, ...C, ...D) : pos.push(...A, ...C, ...B, ...A, ...D, ...C);
        q(a0, a1, b1, b0); q(a1, a2, b2, b1);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, mat('#b9b8b2', { side: THREE.DoubleSide })));
  }

  const lampMat = new THREE.MeshLambertMaterial({ color: '#2f3a40', emissive: '#ffcf87', emissiveIntensity: .12 }), nightOnly = [];
  const posts = [], rails = new Beams(mat('#e8edf0'), .12), barriers = [], lamps = [];
  // Craigavon's lower deck: its own road, a retaining wall where it drops below the main road, railings over the water
  const LO = track.lower;
  {
    const pos = [], uv = [], wall = [], deck = [];
    let dist = 0;
    for (let k = 0; k < LO.M - 1; k++) {
      const g = LO.start + k, h = g + 1;
      const seg = Math.hypot(P[h].x - P[g].x, P[h].z - P[g].z);
      const e = (n, s, off, dy) => [P[n].x + R[n].x * s * off, Y[n] + dy, P[n].z + R[n].z * s * off];
      const a = e(g, -1, W[g] / 2, .04), b = e(g, 1, W[g] / 2, .04), c = e(h, 1, W[h] / 2, .04), d = e(h, -1, W[h] / 2, .04);
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      const v0 = dist / 8, v1 = (dist + seg) / 8; dist += seg;
      uv.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
      // retaining wall on the main road's edge wherever the lower road has dropped away
      const m = LO.a + k, mn = m + 1, gap = Y[m] - Y[g];
      if (gap > .3 && !bridge[m] && !bridge[g] && LO.offAt(k) - LO.width / 2 > W[m] / 2 + .2) {
        const wx = (n, y) => [P[n].x + R[n].x * LO.side * (W[n] / 2 + .4), y, P[n].z + R[n].z * LO.side * (W[n] / 2 + .4)];
        const t0 = wx(m, Y[m] + 1.1), t1 = wx(mn, Y[mn] + 1.1), b0 = wx(m, Y[g] - .4), b1 = wx(mn, Y[h] - .4);
        wall.push(...t0, ...b0, ...b1, ...t0, ...b1, ...t1);
      }
      if (bridge[g]) {
        const L = (n, s, dy) => [P[n].x + R[n].x * s * (W[n] / 2 + 1), Y[n] + dy, P[n].z + R[n].z * s * (W[n] / 2 + 1)];
        deck.push(...L(g, -1, -.7), ...L(g, 1, -.7), ...L(h, 1, -.7), ...L(g, -1, -.7), ...L(h, 1, -.7), ...L(h, -1, -.7));
        for (const s of [-1, 1]) if (k % 2 === 0) {
          const base = new THREE.Vector3(...L(g, s, .05)), next = new THREE.Vector3(...L(Math.min(LO.start + LO.M - 1, g + 2), s, .05));
          posts.push(base); rails.add(base.clone().setY(base.y + 1.1), next.clone().setY(next.y + 1.1));
        }
      }
    }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rg.computeVertexNormals();
    const lowMat = new THREE.MeshLambertMaterial({ map: tex.asphalt, color: '#c9c9c9' });
    const rm = new THREE.Mesh(rg, lowMat); rm.renderOrder = 1; scene.add(rm);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3)); wg.computeVertexNormals();
    scene.add(new THREE.Mesh(wg, mat('#8f877b', { side: THREE.DoubleSide })));
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(deck, 3)); dg.computeVertexNormals();
    scene.add(new THREE.Mesh(dg, mat('#6b7279', { side: THREE.DoubleSide })));
  }

  // bridge decks, railings, crowd barriers and lamp posts
  {
    const deckPos = [];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const kl = i - track.lower.a, overLower = kl >= 0 && kl < track.lower.M && track.lower.offAt(kl) < W[i] / 2 + track.lower.width / 2 + 1 && Y[i] - Y[track.lower.start + kl] > 2.5;
      if (bridge[i] || overLower) {
        for (const s of [-1, 1]) {
          const o = W[i] / 2 + 1.6;
          const base = new THREE.Vector3(P[i].x + R[i].x * s * o, Y[i] + .25, P[i].z + R[i].z * s * o);
          const next = new THREE.Vector3(P[j].x + R[j].x * s * (W[j] / 2 + 1.6), Y[j] + .25, P[j].z + R[j].z * s * (W[j] / 2 + 1.6));
          posts.push(base);
          rails.add(base.clone().setY(base.y + 1.1), next.clone().setY(next.y + 1.1));
          rails.add(base.clone().setY(base.y + .55), next.clone().setY(next.y + .55), .07);
        }
        // underside of the deck
        const L = (n, s) => [P[n].x + R[n].x * s * (W[n] / 2 + 1.8), Y[n] - 1.2, P[n].z + R[n].z * s * (W[n] / 2 + 1.8)];
        const a = L(i, -1), b = L(i, 1), c = L(j, 1), d = L(j, -1);
        deckPos.push(...a, ...b, ...c, ...a, ...c, ...d);
        const U = (n, s) => [P[n].x + R[n].x * s * (W[n] / 2 + 1.8), Y[n] + .25, P[n].z + R[n].z * s * (W[n] / 2 + 1.8)];
        for (const s of [-1, 1]) { const e = U(i, s), f = U(j, s), gg = L(j, s), h = L(i, s); deckPos.push(...e, ...gg, ...f, ...e, ...h, ...gg); }
      } else if (Z[i] === 'riverside' && i % 2 === 0) {
        // river-side railing along the Waterside
        const s = Math.abs(P[i].x + R[i].x * 10 - riverX(P[i].z)) < Math.abs(P[i].x - R[i].x * 10 - riverX(P[i].z)) ? 1 : -1;
        const o = W[i] / 2 + 2.6, k = (i + 2) % N;
        const base = new THREE.Vector3(P[i].x + R[i].x * s * o, Y[i] + .25, P[i].z + R[i].z * s * o);
        const next = new THREE.Vector3(P[k].x + R[k].x * s * (W[k] / 2 + 2.6), Y[k] + .25, P[k].z + R[k].z * s * (W[k] / 2 + 2.6));
        posts.push(base); rails.add(base.clone().setY(base.y + 1.1), next.clone().setY(next.y + 1.1));
      }
      if (isOpen(Z[i]) && Math.abs(i - track.parade.i) > track.parade.gap) {      // leave a gap for the marching band
        for (const s of [-1, 1]) barriers.push({ i, s });
      }
      if (!bridge[i] && !isOpen(Z[i]) && i % 15 === 0) lamps.push({ i, s: (i / 15) % 2 ? 1 : -1 });
    }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3)); dg.computeVertexNormals();
    scene.add(new THREE.Mesh(dg, mat('#8b8f94', { side: THREE.DoubleSide })));
    // posts
    const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(.18, 1.2, .18), mat('#e8edf0'), posts.length);
    const o = new THREE.Object3D();
    posts.forEach((p, k) => { o.position.set(p.x, p.y + .6, p.z); o.updateMatrix(); pm.setMatrixAt(k, o.matrix); });
    scene.add(pm, rails.mesh());
    // red and white race barriers round the open squares
    const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(2.05, .9, .35), mat('#ffffff'), barriers.length);
    const red = new THREE.Color('#d8342c'), white = new THREE.Color('#f5f5f5');
    barriers.forEach(({ i, s }, k) => {
      const o2 = W[i] / 2 + .6;
      o.position.set(P[i].x + R[i].x * s * o2, Y[i] + .5, P[i].z + R[i].z * s * o2);
      o.rotation.set(0, Math.atan2(-T[i].z, T[i].x), 0); o.updateMatrix(); bm.setMatrixAt(k, o.matrix);
      bm.setColorAt(k, (i + (s > 0 ? 1 : 0)) % 2 ? red : white);
    });
    o.rotation.set(0, 0, 0);
    scene.add(bm);
    // lamp posts, each with a pool of light on the road for after dark
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex(), color: '#ffb861', transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), lamps.length);
    pool.renderOrder = 2; pool.visible = false; nightOnly.push(pool);
    const lp = new THREE.InstancedMesh(new THREE.CylinderGeometry(.12, .16, 6, 6), mat('#2f3a40'), lamps.length);
    const lh = new THREE.InstancedMesh(new THREE.BoxGeometry(.5, .3, 1.4), lampMat, lamps.length);
    lamps.forEach(({ i, s }, k) => {
      const off = W[i] / 2 + 1.2, x = P[i].x + R[i].x * s * off, z = P[i].z + R[i].z * s * off;
      o.position.set(x, Y[i] + 3.2, z); o.rotation.set(0, 0, 0); o.updateMatrix(); lp.setMatrixAt(k, o.matrix);
      o.position.set(x - R[i].x * s * .6, Y[i] + 6.1, z - R[i].z * s * .6); o.rotation.set(0, Math.atan2(R[i].x, R[i].z), 0); o.updateMatrix(); lh.setMatrixAt(k, o.matrix);
      o.position.set(P[i].x + R[i].x * s * (off - 3.5), Y[i] + .12, P[i].z + R[i].z * s * (off - 3.5)); o.updateMatrix(); pool.setMatrixAt(k, o.matrix);
    });
    scene.add(lp, lh, pool);
  }

  // ---------- landmarks ----------
  const keepClear = [];   // circles where houses must not go: [x, z, r]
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

  // start / finish arch across Guildhall Square
  {
    const i = 0, half = W[i] / 2 + 1.2;
    const g = new THREE.Group(); g.position.set(P[i].x, Y[i], P[i].z); g.rotation.y = Math.atan2(T[i].x, T[i].z);
    const pm = mat('#1d3557');
    g.add(box(1, 8, 1, pm, -half, 4, 0), box(1, 8, 1, pm, half, 4, 0));
    const ban = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 1, 2.2, .4), [pm, pm, pm, pm,
      new THREE.MeshLambertMaterial({ map: textTex('WALLED CITY GRAND PRIX', 1024, 96, '#f2c230', '#1d3557', '900 62px Bungee, Impact, sans-serif') }),
      new THREE.MeshLambertMaterial({ map: textTex('WALLED CITY GRAND PRIX', 1024, 96, '#f2c230', '#1d3557', '900 62px Bungee, Impact, sans-serif') })]);
    ban.position.y = 8; g.add(ban);
    tex.checker.repeat.set(W[i] / 4, 1);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(W[i], 1.6), new THREE.MeshLambertMaterial({ map: tex.checker }));
    line.rotation.x = -Math.PI / 2; line.position.y = .06; g.add(line);
    scene.add(g);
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
    const brick = mat('#a8674c'), win = new THREE.MeshLambertMaterial({ color: '#c47a5a', map: tex.facade });
    const blocks = [[105, -98, 60, 12, 0], [175, -30, 52, 12, Math.PI / 2], [150, -88, 26, 12, -0.5]];
    for (const [x, z, l, d, ry] of blocks) {
      const y = track.groundHeight(x, z), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
      g.add(box(l, 9, d, win, 0, 4.5, 0));
      const r = new THREE.Mesh(roofGeometry(), slate); r.scale.set(l + .6, 4, d + .6); r.position.y = 9; g.add(r);
      if (x === 105) { const sg = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.6), new THREE.MeshLambertMaterial({ map: textTex('WALLED CITY BREWERY', 1024, 102, '#1b1b1b', '#e8c66a', '700 70px Georgia, serif') })); sg.position.set(0, 3.6, d / 2 + .06); g.add(sg); }
      scene.add(g); keepClear.push([x, z, l / 2 + 4]);
    }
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
  const houses = [], houseMat = new THREE.MeshLambertMaterial({ map: tex.facade, emissiveMap: tex.windows, emissive: '#ffc46b', emissiveIntensity: 0 });
  const palette = ['#e5b04a', '#c8553d', '#6a9fb5', '#efe3c8', '#93bd98', '#d88a9b', '#f3f1ea', '#8b6fa6', '#e07a3f', '#7fb3c9', '#d9c25d', '#b5d0a8'].map(c => new THREE.Color(c));
  const clearOf = (x, z, r) => keepClear.every(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) > cr + r);
  const roadClear = (x, z, r) => { const n = track.near(x, z, 2); return !n || n.d > W[n.i] / 2 + 3 + r; };
  const wallClear = (x, z, r) => Math.abs(wallE(x, z) - 1) * 70 > 5 + r;
  const okSpot = (x, z, r) => !overWater(x, z) && Math.abs(x - riverX(z)) > RIVER_HALF + 6 + r && clearOf(x, z, r) && wallClear(x, z, r);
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
    if (baseHeight(x, z) < 1.2 && !inside) continue;
    const yaw = (inside ? 0 : Math.round(Math.sin(x / 90 + z / 120) * 2) * .35);
    addHouse(x, z, yaw, 8 + R1() * 2, 8 + R1() * 2, inside ? 9 + R1() * 4 : 6 + R1() * 3);
  }
  {
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), houseMat, houses.length);
    const roof = new THREE.InstancedMesh(roofGeometry(), new THREE.MeshLambertMaterial({ color: '#ffffff' }), houses.length);
    const roofColors = ['#5b6575', '#7a5a4c', '#4d5868', '#86604f'].map(c => new THREE.Color(c)), snowRoof = new THREE.Color('#eef4fc');
    snowy.push((on) => { houses.forEach((h, k) => roof.setColorAt(k, on ? snowRoof : roofColors[k % 4])); roof.instanceColor.needsUpdate = true; });
    const o = new THREE.Object3D();
    houses.forEach((h, k) => {
      o.position.set(h.x, h.y - 3, h.z); o.rotation.set(0, h.yaw, 0); o.scale.set(h.w, h.h + 3, h.d); o.updateMatrix(); body.setMatrixAt(k, o.matrix); body.setColorAt(k, h.c);
      o.position.set(h.x, h.y + h.h, h.z); o.scale.set(h.w + .5, 2.5 + h.d * .18, h.d + .6); o.updateMatrix(); roof.setMatrixAt(k, o.matrix); roof.setColorAt(k, roofColors[k % 4]);
    });
    scene.add(body, roof);
  }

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

    // bunting strung across Shipquay Street, Ferryquay Street and Carlisle Road
    const pos = [], col = [], cs = ['#d8342c', '#f2c230', '#2e8b57', '#1d6fb8', '#ffffff'].map(c => new THREE.Color(c));
    const line = [];
    for (let i = 0; i < N; i += 9) {
      if (!(Z[i] === 'walls' || (i > 375 && i < 420))) continue;
      const half = W[i] / 2 + 3.2, y = Y[i] + 7.2;
      const A = new THREE.Vector3(P[i].x - R[i].x * half, y, P[i].z - R[i].z * half), B2 = new THREE.Vector3(P[i].x + R[i].x * half, y, P[i].z + R[i].z * half);
      const n = 10, pts = [];
      for (let k = 0; k <= n; k++) { const t = k / n, p = A.clone().lerp(B2, t); p.y -= Math.sin(t * Math.PI) * 1.2; pts.push(p); }
      for (let k = 0; k < n; k++) {
        line.push(pts[k].x, pts[k].y, pts[k].z, pts[k + 1].x, pts[k + 1].y, pts[k + 1].z);
        const a = pts[k], b = pts[k + 1], m = a.clone().lerp(b, .5); m.y -= .8;
        pos.push(a.x, a.y, a.z, m.x, m.y, m.z, b.x, b.y, b.z, a.x, a.y, a.z, b.x, b.y, b.z, m.x, m.y, m.z);
        const c = cs[(k + i) % cs.length]; for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b);
      }
    }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); bg.computeVertexNormals();
    scene.add(new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
    scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#333333' })));
  }

  // ---------- trees ----------
  {
    const trees = [];
    for (let k = 0; k < 2600 && trees.length < 520; k++) {
      const x = -520 + R1() * 1000, z = -380 + R1() * 960;
      if (!okSpot(x, z, 3) || !roadClear(x, z, 2) || wallE(x, z) < 1.1) continue;
      if (houses.some(h => Math.abs(h.x - x) < h.r + 2 && Math.abs(h.z - z) < h.r + 2)) continue;
      trees.push([x, z, track.groundHeight(x, z), 4 + R1() * 4]);
    }
    const leaf = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), trees.length);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.25, .35, 1, 5), mat('#6b4a2b'), trees.length);
    const o = new THREE.Object3D(); const lc = [new THREE.Color('#4d9a41'), new THREE.Color('#6db04c'), new THREE.Color('#3b8348')];
    trees.forEach(([x, z, y, s], k) => {
      o.position.set(x, y + s * .5, z); o.scale.set(1, s, 1); o.rotation.set(0, 0, 0); o.updateMatrix(); trunk.setMatrixAt(k, o.matrix);
      o.position.set(x, y + s * 1.05, z); o.scale.set(s * .55, s * .7, s * .55); o.rotation.y = k; o.updateMatrix(); leaf.setMatrixAt(k, o.matrix); leaf.setColorAt(k, lc[k % 3]);
    });
    const snowLeaf = lc.map(c => c.clone().lerp(new THREE.Color('#f4f8ff'), .75));
    snowy.push((on) => { trees.forEach((_, k) => leaf.setColorAt(k, (on ? snowLeaf : lc)[k % 3])); leaf.instanceColor.needsUpdate = true; });
    scene.add(leaf, trunk);
  }

  // ---------- life: boats and gulls ----------
  {
    const boats = [];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.Group();
      g.add(box(3, 1.2, 8, mat(k === 1 ? '#c0392b' : '#f4f4f4'), 0, .2, 0), box(2.4, 1.6, 3, mat('#1d3557'), 0, 1.4, -.5));
      g.userData.live = true; scene.add(g); boats.push({ g, z: -300 + k * 260, v: (k % 2 ? 1 : -1) * (3 + k), lane: (k - 1) * 12 });
    }
    const gullGeo = new THREE.BufferGeometry();
    gullGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, .3, 0, 0, 0, 0, 0, 0, 0, 1, .3, 0], 3));
    const gulls = [];
    for (let k = 0; k < 14; k++) {
      const l = new THREE.LineSegments(gullGeo, new THREE.LineBasicMaterial({ color: '#ffffff' }));
      scene.add(l); gulls.push({ l, cx: -60 + (R1() - .5) * 260, cz: 80 + (R1() - .5) * 300, r: 20 + R1() * 50, h: 24 + R1() * 25, a: R1() * 7, s: (.2 + R1() * .3) * (k % 2 ? 1 : -1) });
    }
    animated.push((dt, t) => {
      for (const b of boats) {
        b.z += b.v * dt; if (b.z > 600) b.z = -500; if (b.z < -500) b.z = 600;
        b.g.position.set(riverX(b.z) + b.lane, -.2 + Math.sin(t * 1.5 + b.lane) * .1, b.z); b.g.rotation.y = b.v > 0 ? 0 : Math.PI;
      }
      for (const g of gulls) {
        g.a += g.s * dt; g.l.position.set(g.cx + Math.cos(g.a) * g.r, g.h + Math.sin(t * 2 + g.r) * .5, g.cz + Math.sin(g.a) * g.r);
        g.l.rotation.y = -g.a; g.l.scale.y = 1 + Math.sin(t * 9 + g.r) * .6; g.l.scale.x = 1.2;
      }
    });
  }

  // ---------- boost pads and the ramp ----------
  const padMeshes = [];
  for (const pad of track.pads) {
    const i = pad.i;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 7), new THREE.MeshBasicMaterial({ map: tex.chevron.clone(), transparent: true, opacity: .92 }));
    m.material.map.wrapT = THREE.RepeatWrapping; m.material.map.repeat.set(1, 1.5);
    m.rotation.order = 'YXZ'; m.rotation.y = Math.atan2(T[i].x, T[i].z); m.rotation.x = -Math.PI / 2;
    m.position.set(P[i].x + R[i].x * pad.lat, Y[i] + .07, P[i].z + R[i].z * pad.lat); m.renderOrder = 2;
    scene.add(m); padMeshes.push(m);
  }
  animated.push((dt) => { for (const m of padMeshes) m.material.map.offset.y -= dt * 1.6; });
  {
    const { i, len, h } = track.ramp, j = (i + len) % N, wdt = W[i] - .3;
    const a = P[i], b = P[j];
    const g = new THREE.BufferGeometry();
    const at = (p, n, s, y) => [p.x + R[n].x * s * wdt / 2, y, p.z + R[n].z * s * wdt / 2];
    const v = [...at(a, i, -1, Y[i] + .03), ...at(a, i, 1, Y[i] + .03), ...at(b, j, 1, Y[j] + h), ...at(b, j, -1, Y[j] + h), ...at(b, j, 1, Y[j] + .03), ...at(b, j, -1, Y[j] + .03)];
    const idx = [0, 2, 1, 0, 3, 2, 3, 5, 4, 3, 4, 2, 0, 5, 3, 1, 2, 4];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx);
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1], 2));
    tex.hazard.repeat.set(Math.round(W[i] / 3), 1);
    const rm = new THREE.Mesh(g.toNonIndexed(), new THREE.MeshLambertMaterial({ map: tex.hazard, side: THREE.DoubleSide })); rm.geometry.computeVertexNormals(); scene.add(rm);
  }

  // carved pumpkins along the Walls and round the squares, for Halloween only
  {
    const spots = [];
    for (let i = 0; i < N; i += 5) { if (!(Z[i] === 'walls' || Z[i] === 'square' || Z[i] === 'diamond')) continue; for (const s of [-1, 1]) spots.push([P[i].x + R[i].x * s * (W[i] / 2 + 1.5), Y[i] + .75, P[i].z + R[i].z * s * (W[i] / 2 + 1.5), Math.atan2(-R[i].x * s, -R[i].z * s)]); }
    const face = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#7a2c00'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd34d'; for (const x of [16, 40]) { g.beginPath(); g.moveTo(x, 28); g.lineTo(x + 8, 14); g.lineTo(x + 14, 28); g.fill(); } g.beginPath(); g.moveTo(12, 34); g.lineTo(22, 40); g.lineTo(27, 35); g.lineTo(33, 40); g.lineTo(38, 35); g.lineTo(44, 40); g.lineTo(58, 34); g.quadraticCurveTo(36, 62, 12, 34); g.fill(); }, false);
    const pk = new THREE.InstancedMesh(new THREE.SphereGeometry(.85, 12, 8).rotateY(-Math.PI * .22).scale(1, .82, 1), new THREE.MeshLambertMaterial({ color: '#ff8a1f', emissive: '#ffffff', emissiveMap: face, emissiveIntensity: .9 }), spots.length), o = new THREE.Object3D();
    spots.forEach(([x, y, z, a], k) => { o.position.set(x, y, z); o.rotation.y = a; o.updateMatrix(); pk.setMatrixAt(k, o.matrix); });
    pk.visible = false; scene.add(pk); snowy.pumpkins = pk;
  }

  bakeStatic(scene);
  scene.traverse((o) => {
    if (!o.isMesh || o === sky || o.userData.noShadow || o.material.transparent || Array.isArray(o.material)) return;
    o.receiveShadow = true; o.castShadow = !o.userData.noCast && o.renderOrder === 0;
  });

  return {
    cannons, sun, hemi, sky: skyMat.uniforms, clouds: cloudMat, hills: hillMat, water: waterMat, houses: houseMat, lamps: lampMat, nightOnly, pumpkins: snowy.pumpkins,
    setSnow(on) { for (const f of snowy) f(on); },
    update(dt, t) { for (const f of animated) f(dt, t); },
  };
}

// Building blocks shared by every track's scenery: materials, textures, beams, signs, roofs, and baking still things together.
import * as THREE from '../lib/three.module.min.js';

// ---------- small helpers ----------
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mats = new Map();
export function mat(color, extra = {}) {
  const k = color + JSON.stringify(extra);
  if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial({ color, ...extra }));
  return mats.get(k);
}
export function canvasTex(w, h, draw, repeat = true) {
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
export const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
export const cyl = (r1, r2, h, m, seg = 12, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); o.position.set(x, y, z); return o; };

// a pitched roof: base 1x1 at y=0, ridge along x at y=1
export function roofGeometry() {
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
export class Beams {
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
export function makeTextures() {
  const asphalt = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#4d5058'; g.fillRect(0, 0, w, h); noise(g, w, h, 900, '#45484f', '#575a62');
    noise(g, w, h, 500, '#3d4047', '#666972');
    for (const x of [36, 92]) { const q = g.createLinearGradient(x - 15, 0, x + 15, 0); q.addColorStop(0, 'rgba(25,26,31,0)'); q.addColorStop(.5, 'rgba(25,26,31,.42)'); q.addColorStop(1, 'rgba(25,26,31,0)'); g.fillStyle = q; g.fillRect(x - 15, 0, 30, h); }
    for (let y = 0; y < h; y += 32) for (const x of [0, w - 6]) { g.fillStyle = (y / 32) % 2 ? '#d5382f' : '#f1ede2'; g.fillRect(x, y, 6, 32); }
    g.fillStyle = '#f4f1e6'; g.fillRect(9, 0, 3, h); g.fillRect(w - 12, 0, 3, h);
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
  // a country road: worn tar, grass creeping up the middle, no lines
  const lane = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#63636a'; g.fillRect(0, 0, w, h); noise(g, w, h, 1500, '#57575e', '#74747a');
    for (const x of [34, 94]) { const q = g.createLinearGradient(x - 16, 0, x + 16, 0); q.addColorStop(0, 'rgba(40,40,46,0)'); q.addColorStop(.5, 'rgba(40,40,46,.4)'); q.addColorStop(1, 'rgba(40,40,46,0)'); g.fillStyle = q; g.fillRect(x - 16, 0, 32, h); }
    for (let i = 0; i < 260; i++) { g.fillStyle = Math.random() < .5 ? '#7d9a4c' : '#8f9a62'; const e = Math.random(), x = e < .3 ? 64 + (Math.random() - .5) * 9 : e < .65 ? Math.random() * 7 : w - Math.random() * 7; g.fillRect(x, Math.random() * h, 2, 4); }
  });
  const sand = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e3cd98'; g.fillRect(0, 0, w, h); noise(g, w, h, 1800, '#d6be86', '#eedcae'); g.strokeStyle = 'rgba(176,146,92,.35)'; g.lineWidth = 3;
    for (let y = 6; y < h; y += 16) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / w * Math.PI * 4 + y) * 3); g.stroke(); }
    g.fillStyle = '#f6efe0'; for (let i = 0; i < 14; i++) g.fillRect(Math.random() * w, Math.random() * h, 4, 3);
  });
  const planks = canvasTex(128, 256, (g, w, h) => {
    for (let y = 0; y < h; y += 16) { const l = 128 + Math.random() * 40; g.fillStyle = `rgb(${l + 26},${l},${l - 40})`; g.fillRect(0, y, w, 16); g.fillStyle = 'rgba(50,32,18,.7)'; g.fillRect(0, y, w, 2.5); for (const x of [8, w - 11]) g.fillRect(x, y + 7, 3, 3); }
  });
  const concrete = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#9b9d9c'; g.fillRect(0, 0, w, h); noise(g, w, h, 2200, '#919392', '#a7a9a7'); g.strokeStyle = '#7d8080'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    for (let i = 0; i < 7; i++) { const x = Math.random() * w, y = Math.random() * h, q = g.createRadialGradient(x, y, 0, x, y, 24); q.addColorStop(0, 'rgba(60,58,55,.3)'); q.addColorStop(1, 'rgba(60,58,55,0)'); g.fillStyle = q; g.fillRect(x - 24, y - 24, 48, 48); }
  });
  // light and dark patches that go over the land's own colour
  const ground = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#efefef'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { const x = Math.random() * w, y = Math.random() * h, r = 14 + Math.random() * 30, c = Math.random() < .5 ? '255,255,255' : '190,196,180'; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); q.addColorStop(0, `rgba(${c},.4)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); } }
    for (let i = 0; i < 1500; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.5)' : 'rgba(110,120,90,.32)'; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 3 + Math.random() * 3); }
  });
  const stones = canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#6a675f'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) for (let x = -10; x < w; ) { const l = 14 + Math.random() * 20, v = 200 + Math.random() * 55; g.fillStyle = `rgb(${v},${v},${v - 8})`; g.beginPath(); g.roundRect(x, r * 16 + 1, l - 2, 14, 5); g.fill(); x += l; }
  });
  const straw = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#dcb95a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 400; i++) { g.strokeStyle = Math.random() < .5 ? '#c49c3e' : '#f0d684'; const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 8 - Math.random() * 16, y + 3); g.stroke(); } });
  // which panes are lit after dark, lined up with the facade above
  const windows = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (const [c, r] of [[0, 0], [2, 0], [1, 1], [2, 1]]) { const x = 14 + c * 38, y = 18 + r * 52; g.fillStyle = r ? '#ffffff' : '#d9a066'; g.fillRect(x, y, 20, 30); g.fillStyle = '#000'; g.fillRect(x + 9, y, 2, 30); g.fillRect(x, y + 14, 20, 2); }
  }, false);
  return { asphalt, paving, cobbles, lane, sand, planks, concrete, ground, stones, straw, facade, gothic, clock, chevron, checker, hazard, windows };
}

// a soft round glow, used for pools of light
let _glow;
export function glowTex() {
  return _glow ||= canvasTex(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 1, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.4, 'rgba(255,255,255,.42)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }, false);
}

// Most of the city never moves, so everything that shares a paint colour is baked into one mesh:
// hundreds of separate draws become a few dozen, which is what phones struggle with.
export function bakeStatic(scene) {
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

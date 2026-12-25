// Houses: walls a storey at a time from one sheet of drawn fronts (doors, sash windows, brick, shops), slate roofs and chimneys.
// They're made in blocks, so streets behind you aren't drawn.
import * as THREE from '../lib/three.module.min.js';
import { canvasTex, rng } from './kit.js';
import { share } from './look.js';

const CW = 256, CH = 128, COLS = 4, ROWS = 4;
// The sheet: columns are styles (render, brick, shop, painted stone); rows are ground floor, upper floor, side wall, and roofs and trim.
// `info` goes with it: red = panes that light up, green = glass, blue = keep the drawn colour rather than the house's paint
function makeSheets() {
  const R = rng(5), info = document.createElement('canvas'); info.width = CW * COLS; info.height = CH * ROWS; const f = info.getContext('2d'); f.fillStyle = '#000'; f.fillRect(0, 0, info.width, info.height);
  const map = canvasTex(CW * COLS, CH * ROWS, (g) => {
    const keep = (x, y, w, h) => { f.fillStyle = '#00f'; f.fillRect(x, y, w, h); };
    const fill = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const wall = (ox, oy, st) => {
      fill('#f4f1ea', ox, oy, CW, CH);
      if (st === 1) for (let r = 0; r < 16; r++) for (let x = -(r % 2) * 8; x < CW; x += 16) { const v = 176 + R() * 62, a = Math.max(0, x + 1); fill(`rgb(${v},${v * .97},${v * .94})`, ox + a, oy + r * 8 + 1, Math.min(CW, x + 16) - a, 7); }
      else for (let i = 0; i < 260; i++) fill(R() < .5 ? 'rgba(255,255,255,.35)' : 'rgba(120,112,100,.1)', ox + R() * (CW - 8), oy + R() * CH, 3 + R() * 5, 2);
      if (st === 3) { g.strokeStyle = 'rgba(90,84,76,.35)'; g.lineWidth = 1.5; for (let r = 0; r <= 4; r++) { g.beginPath(); g.moveTo(ox, oy + r * 32); g.lineTo(ox + CW, oy + r * 32); g.stroke(); for (let x = (r % 2) * 32; x < CW; x += 64) { g.beginPath(); g.moveTo(ox + x, oy + r * 32); g.lineTo(ox + x, oy + r * 32 + 32); g.stroke(); } } }
    };
    const pane = (x, y, w, h) => { const q = g.createLinearGradient(x, y, x + w * .6, y + h); q.addColorStop(0, '#7d9cb4'); q.addColorStop(.45, '#33475a'); q.addColorStop(1, '#1b2733'); g.fillStyle = q; g.fillRect(x, y, w, h); f.fillStyle = '#ff0'; f.fillRect(x, y, w, h); };
    const windowAt = (x, y, w, h, st) => {
      fill('rgba(50,44,38,.35)', x - 6, y - 5, w + 14, h + 15);                                    // the shadow it sits in
      if (st === 1) { fill('#ddd2bb', x - 7, y - 13, w + 14, 9); keep(x - 7, y - 13, w + 14, 9); }      // stone lintel
      fill('#fbf9f3', x - 5, y - 4, w + 10, h + 8); keep(x - 5, y - 4, w + 10, h + 8);
      pane(x, y, w, h); if (R() < .6) { g.fillStyle = 'rgba(236,228,210,.55)'; g.fillRect(x, y, w * .2, h); g.fillRect(x + w * .8, y, w * .2, h); }
      fill('#f2efe8', x + w / 2 - 1.5, y, 3, h); fill('#fbf9f3', x, y + h / 2 - 2.5, w, 5); fill('rgba(0,0,0,.35)', x, y, w, 3); keep(x + w / 2 - 1.5, y, 3, h); keep(x, y + h / 2 - 2.5, w, 5);
      fill('#e3ddcf', x - 9, y + h + 4, w + 18, 6); fill('rgba(30,26,22,.4)', x - 9, y + h + 10, w + 18, 4); keep(x - 9, y + h + 4, w + 18, 6);
    };
    const door = (x, y, w, h, c) => {
      fill('#f7f4ec', x - 7, y - 16, w + 14, h + 16); keep(x - 7, y - 16, w + 14, h + 16); fill(c, x, y, w, h); pane(x + 2, y - 12, w - 4, 9);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; for (const [a, b, c2, d] of [[.14, .08, .32, .36], [.54, .08, .32, .36], [.14, .54, .32, .36], [.54, .54, .32, .36]]) g.strokeRect(x + w * a, y + h * b, w * c2, h * d); fill('#e8c34a', x + w - 7, y + h * .5, 4, 4);
      fill('#a9a59b', x - 9, y + h - 4, w + 18, 4);
    };
    const doors = ['#1f4e3d', '#8c1f28', '#23407a', '#c9962c'];
    for (let c = 0; c < COLS; c++) {
      const ox = c * CW;
      wall(ox, 0, c); wall(ox, CH, c); wall(ox, CH * 2, c);
      if (c === 2) {                                                                              // a shop front
        fill('#24303a', ox + 6, 6, CW - 12, CH - 6); keep(ox + 6, 6, CW - 12, CH - 6); pane(ox + 14, 32, 84, 74); pane(ox + 158, 32, 84, 74); fill('#8c1f28', ox + 108, 34, 40, 94); pane(ox + 114, 40, 28, 52);
        for (const [a, n] of [[18, 5], [162, 5]]) for (let k = 0; k < n; k++) { fill(['#e8b53a', '#d8553d', '#7fb38b', '#e9dcc0', '#c96f9a'][Math.floor(R() * 5)], ox + a + k * 16, 88 - R() * 12, 11, 22); }
        fill('#c9a24a', ox + 6, 24, CW - 12, 3); fill('#3a4854', ox + 12, 106, 88, 22); fill('#3a4854', ox + 156, 106, 88, 22);
      } else {
        const d = c === 1 ? 108 : 24, w = 40; door(ox + d, 34, w, 94, doors[c]);
        for (const x of c === 1 ? [30, 182] : [102, 182]) windowAt(ox + x, 34, 42, 58, c);
        fill('rgba(70,64,58,.35)', ox, CH - 9, CW, 9);
      }
      for (const x of c === 3 ? [44, 160] : [24, 106, 188]) windowAt(ox + x, CH + 28, c === 3 ? 54 : 42, 66, c);
      if (c === 0) for (const x of [24, 106, 188]) for (let k = 0; k < 9; k++) { const c2 = ['#e0415a', '#ffd84a', '#ffffff', '#4f8f3f'][Math.floor(R() * 4)], a = ox + x - 6 + k * 6, b = CH + 95 + R() * 5; fill('#4f8f3f', a, b + 3, 6, 5); fill(c2, a, b, 5, 5); keep(a, b, 6, 8); }      // window boxes
      fill('rgba(255,255,255,.55)', ox, CH, CW, 4); fill('rgba(60,54,48,.3)', ox, CH + 4, CW, 5);
      if (c !== 1) windowAt(ox + 108, CH * 2 + 40, 36, 44, c);
      // roofs: three of slate or tile, then a striped awning
      const ry = CH * 3;
      if (c < 3) { fill('#c8c8c8', ox, ry, CW, CH); for (let r = 0; r < 11; r++) for (let x = -(r % 2) * 9; x < CW; x += 18) { const v = 165 + R() * 80, a = Math.max(0, x); fill(`rgb(${v},${v},${v})`, ox + a, ry + r * 12, Math.min(CW, x + 17) - a, 10); fill('rgba(0,0,0,.35)', ox + a, ry + r * 12 + 10, Math.min(CW, x + 17) - a, 2); } fill('#efefef', ox, ry, CW, 5); }
      else for (let k = 0; k < 16; k++) fill(k % 2 ? '#ffffff' : '#c9c2b4', ox + k * 16, ry, 16, CH);
    }
    f.fillStyle = '#000'; f.fillRect(0, CH * 3, info.width, CH);
  }, false);
  const it = new THREE.CanvasTexture(info); it.anisotropy = 2; map.anisotropy = 8;
  return { map, info: it };
}

let mat = null;
export function houseMaterial() {
  if (mat) return mat;
  const { map, info } = makeSheets(), ui = { value: info };
  mat = new THREE.MeshLambertMaterial({ map, vertexColors: true, emissive: '#ffc46b', emissiveIntensity: 0 });
  mat.onBeforeCompile = (sh) => {
    share(sh); sh.uniforms.uInfo = ui;
    sh.vertexShader = 'attribute float lit; varying float vLit;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = lit;');
    sh.fragmentShader = 'uniform sampler2D uInfo; varying float vLit;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'vec4 sheet = texture2D(map, vMapUv), info = texture2D(uInfo, vMapUv); diffuseColor.rgb = sheet.rgb;').replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vColor.rgb, vec3(1.), max(info.b, info.g));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat on = step(.45, fract(vLit * 7.31 + floor(vMapUv.x * 12.) * .37)); totalEmissiveRadiance *= info.r * on * (.6 + .5 * vLit);')
      .replace('#include <opaque_fragment>', `if (uLite < .5 && info.g > .02) { vec3 eye = normalize(cameraPosition - wPos), rf = reflect(-eye, wNor); float k = info.g * (.16 + .6 * pow(1. - max(0., dot(eye, wNor)), 3.)); outgoingLight = mix(outgoingLight, skyAt(vec3(rf.x, abs(rf.y) + .08, rf.z)) * (.55 + .7 * texture2D(uNoise, wPos.xz * .02 + rf.xy * .3).r), k); }\n#include <opaque_fragment>`);
  };
  return mat;
}

// list: [{ x, z, y, yaw, w, d, h, c, meta }]
export function buildHouses(scene, list, colours) {
  const BLOCK = 190, blocks = new Map(), roofs = colours.map(c => new THREE.Color(c)), awn = ['#d8342c', '#2e8b57', '#1d6fb8', '#d9822b'].map(c => new THREE.Color(c)), pot = new THREE.Color('#c4683f'), stack = new THREE.Color('#b08a72');
  list.forEach((h, k) => { const key = Math.floor(h.x / BLOCK) + ',' + Math.floor(h.z / BLOCK); if (!blocks.has(key)) blocks.set(key, []); blocks.get(key).push([h, k]); });
  for (const lot of blocks.values()) {
    const pos = [], nor = [], uv = [], col = [], lit = []; let H, cos, sin, L;
    const put = (x, y, z) => { pos.push(H.x + x * cos + z * sin, H.y + y, H.z - x * sin + z * cos); };
    // a, b, c, d run anticlockwise from bottom left; cell: [column, row]
    const quad = (a, b, c, d, [cx, cy], colour, u0 = 0, v0 = 0, u1 = 1, v1 = 1, tri = false) => {
      const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1;
      const U = (t) => (cx + .004 + t * .992) / COLS, V = (t) => 1 - (cy + 1 - (.006 + t * .988)) / ROWS, corners = [[a, u0, v0], [b, u1, v0], [c, tri ? (u0 + u1) / 2 : u1, v1], [d, u0, v1]];
      for (const i of tri ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) { const [p, s, t] = corners[i]; put(...p); nor.push((n[0] * cos + n[2] * sin) / l, n[1] / l, (-n[0] * sin + n[2] * cos) / l); uv.push(U(s), V(t)); col.push(colour.r, colour.g, colour.b); lit.push(L); }
    };
    for (const [h, k] of lot) {
      H = h; cos = Math.cos(h.yaw); sin = Math.sin(h.yaw); L = (k * .618) % 1;
      const X = h.w / 2, Zd = h.d / 2, floors = Math.max(1, Math.round(h.h / 3.5)), fh = h.h / floors, lap = h.flush ? 0 : .18, st = h.st ?? (h.meta ? [0, 1, 2, 3, 0, 1][(k * 5) % 6] : [0, 1, 3][k % 3]), c = h.c, rc = roofs[h.flush ? 0 : k % roofs.length];
      for (let s = 1; s >= -1; s -= 2) {
        quad([-X * s, -3, Zd * s], [X * s, -3, Zd * s], [X * s, 0, Zd * s], [-X * s, 0, Zd * s], [st, 2], c, 0, 0, .3, .2);
        quad([X * s, -3, Zd * s], [X * s, -3, -Zd * s], [X * s, 0, -Zd * s], [X * s, 0, Zd * s], [st, 2], c, 0, 0, .3, .2);
        for (let f = 0; f < floors; f++) {
          quad([-X * s, f * fh, Zd * s], [X * s, f * fh, Zd * s], [X * s, (f + 1) * fh, Zd * s], [-X * s, (f + 1) * fh, Zd * s], [st, f ? 1 : 0], c);
          quad([X * s, f * fh, Zd * s], [X * s, f * fh, -Zd * s], [X * s, (f + 1) * fh, -Zd * s], [X * s, (f + 1) * fh, Zd * s], [st, 2], c, f ? 0 : .02, 0, f ? 1 : .4, 1);
        }
        const rh = 2.2 + h.d * .2, o = .4, dy = rh * o / Zd;
        quad([X * s, h.h, Zd * s], [X * s, h.h, -Zd * s], [X * s, h.h + rh, 0], null, [st, 2], c, 0, .1, .38, .9, true);
        quad([-(X + lap) * s, h.h - dy, (Zd + o) * s], [(X + lap) * s, h.h - dy, (Zd + o) * s], [(X + lap) * s, h.h + rh, 0], [-(X + lap) * s, h.h + rh, 0], [h.flush ? 0 : k % 3, 3], rc);
        quad([-(X + lap) * s, h.h - dy - .22, (Zd + o) * s], [(X + lap) * s, h.h - dy - .22, (Zd + o) * s], [(X + lap) * s, h.h - dy, (Zd + o) * s], [-(X + lap) * s, h.h - dy, (Zd + o) * s], [0, 2], rc, 0, .05, .2, .1);      // the gutter
        // a chimney at one end
        if (s > 0 && k % 4) {
          const q = (k % 2 ? 1 : -1) * (X - .6), t = h.h + rh + 1.1, b = h.h + rh - .9, box = (x0, x1, y0, y1, z0, z1, cc, cell) => { quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], cell, cc, 0, 0, .25, .5); quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], cell, cc, 0, 0, .25, .5); quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], cell, cc, 0, 0, .25, .5); quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], cell, cc, 0, 0, .25, .5); quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], cell, cc, 0, 0, .1, .1); };
          box(q - .4, q + .4, b, t, -.7, .7, stack, [1, 2]); if (h.meta) for (const z of [-.35, .35]) box(q - .16, q + .16, t, t + .5, z - .16, z + .16, pot, [0, 2]);
        }
      }
      if (st === 2) for (const s of [1, -1]) { const y = Math.min(fh - .55, 2.75); quad([-X * .92 * s, y - .5, (Zd + 1.15) * s], [X * .92 * s, y - .5, (Zd + 1.15) * s], [X * .92 * s, y, (Zd + .02) * s], [-X * .92 * s, y, (Zd + .02) * s], [3, 3], awn[k % 4]); }
    }
    const g = new THREE.BufferGeometry(); for (const [n, a, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['lit', lit, 1]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, size));
    const m = new THREE.Mesh(g, houseMaterial()); m.userData.live = true; scene.add(m);      // live: keep the blocks apart, so they can be skipped
  }
}

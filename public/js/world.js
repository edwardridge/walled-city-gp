// Builds a track's world: sky, land, water, roads and their edges, crowds, trees and everything they share.
// What makes each place itself (landmarks, houses, what the ground is made of) comes from its own scene-*.js file.
import * as THREE from '../lib/three.module.min.js';
import { rng, mat, canvasTex, box, roofGeometry, Beams, textTex, makeTextures, bakeStatic, inBlocks, glowTex } from './kit.js';
import { DERRY } from './scene-derry.js';
import { CAUSEWAY } from './scene-causeway.js';
import { DOCKS } from './scene-docks.js';
import { INISHOWEN } from './scene-inishowen.js';
import { smooth } from './tracks.js';
import { U, share, clean } from './look.js';
import { buildHouses, houseMaterial } from './houses.js';
import { SCALE } from './track.js';

const SCENES = { derry: DERRY, causeway: CAUSEWAY, docks: DOCKS, inishowen: INISHOWEN };
// the sun and the sky's own light outlive any one track
const hemi = new THREE.HemisphereLight('#dcefff', '#7a9a5c', 1.6), sun = new THREE.DirectionalLight('#fff1d6', 2.2);
const TREES = {      // [leaf colours, shape]: 0 round, 1 pine, 2 low gorse in flower
  round: [['#4d9a41', '#6db04c', '#3b8348'], 0], pine: [['#2f6b45', '#3b7d4b', '#25583d'], 1], gorse: [['#d9b52b', '#8f9e35', '#e8c93c'], 2], heather: [['#8c5a86', '#a3709a', '#6f7a45'], 2],
};
let tex = null;
// road surfaces: patchy and grainy close up, with a sheen towards the sun, and wet after dark so they mirror the sky and the lights
const roadMat = (map, color = '#ffffff') => {
  const m = clean(new THREE.MeshLambertMaterial({ map, color }));
  m.onBeforeCompile = (sh) => { share(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float patchy = .5, grain = .5; if (uLite < .5) { patchy = texture2D(uNoise, wPos.xz * .017).r; grain = texture2D(uNoise, wPos.xz * .43).r; }
      diffuseColor.rgb *= .74 + .3 * patchy + .26 * grain; float pool = uWet * smoothstep(.42, .62, patchy + .16 * grain); diffuseColor.rgb *= 1. - .3 * pool - .42 * uWet;`)
    .replace('#include <opaque_fragment>', `if (uLite < .5) { vec3 eye = normalize(cameraPosition - wPos), nn = normalize(wNor + vec3(grain - .5, 0., patchy - .5) * mix(.16, .03, pool)), rf = reflect(-eye, nn); float f = pow(1. - max(0., dot(eye, nn)), 4.);
      outgoingLight = mix(outgoingLight, skyAt(vec3(rf.x, abs(rf.y), rf.z)), clamp(f * (.16 + uWet * (.9 + .6 * pool)) + pool * .16, 0., .85));
      outgoingLight += uSunC * uHaze * pow(max(0., dot(rf, uSun)), mix(14., 60., pool)) * (.1 + .3 * grain * grain + pool); }
    #include <opaque_fragment>`); };
  return m;
};

// Everything is built at drawing size and grown by SCALE at the end. Things you race right beside (barriers, people, grass) are
// drawn smaller first, by k, so they end up the right size next to a car.
export function buildWorld(stage, raceTrack) {
  const track = raceTrack.base, k1 = 1.12 / SCALE;
  const { N, P, T, R, W, Z, Y, bridge, surf, edge: edges, def } = track, recipe = SCENES[def.scenery];
  tex ||= makeTextures();
  const scene = new THREE.Group(), outer = new THREE.Group(); stage.add(outer, hemi, sun, sun.target);
  const animated = [], snowy = [], nightOnly = [];      // snowy: things that change colour when it snows
  const R1 = rng(7), [CX, CZ] = def.center;
  const clock = U.uTime, light = { dir: U.uSun, col: U.uSunC, glow: { value: 1 } };

  // sky, with the sun in it, and fog
  const clouds = { color: new THREE.Color('#ffffff'), emissive: new THREE.Color('#c9d7e0'), amount: { value: .5 } };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: U.uSkyA, mid: U.uSkyB, bot: U.uSkyC, sd: U.uSun, sc: U.uSunC, glow: light.glow, noise: U.uNoise, t: U.uTime, ca: { value: clouds.color }, cb: { value: clouds.emissive }, much: clouds.amount },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, mid, bot, sd, sc, ca, cb; uniform float glow, t, much; uniform sampler2D noise; varying vec3 v;
    float puff(vec2 p) { return texture2D(noise, p).r * .72 + texture2D(noise, p * 3.7 + vec2(t * .0011, 0.)).r * .28; }
    void main(){ vec3 d = normalize(v); float y = d.y;
      vec3 c = y > 0.12 ? mix(mid, top, smoothstep(0.12, 0.6, y)) : mix(bot, mid, smoothstep(-0.05, 0.12, y));
      float s = max(0., dot(d, sd)); c += sc * glow * (pow(s, 900.) * 3. + smoothstep(.9988, .9992, s) * 1.5 + pow(s, 24.) * .28 + pow(s, 5.) * .1);
      if (y > .015) {      // clouds: noise on a flat ceiling, thicker on the side away from the sun
        vec2 p = d.xz / (y + .16) * .13 + vec2(t * .0009, t * .0004); float n = puff(p), cut = 1. - much, k = smoothstep(cut, cut + .17, n);
        if (k > 0.) { float lit = clamp(.62 + (texture2D(noise, p).r - texture2D(noise, p + normalize(sd.xz + .001) * .022).r) * 3.6 - (n - cut) * .5, 0., 1.); vec3 q = mix(cb, ca, lit) + sc * glow * pow(s, 8.) * .45 * (1. - k * .6); c = mix(c, q, k * smoothstep(.015, .14, y) * .94); }
      }
      gl_FragColor = vec4(c,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), skyMat); sky.renderOrder = 5;      // after everything solid, so it's only drawn where it shows
  sky.userData.noShadow = true; scene.add(sky);
  stage.fog = new THREE.Fog('#d9ebef', 260, 1500);

  // hills and mountains all round, one range behind another, except out to sea
  const hillMat = clean(new THREE.MeshLambertMaterial({ color: '#6d8f72', vertexColors: true }));
  for (const [r0, deep, tall, seed, shade] of [[1050, 330, 150, 1.7, 1], [1500, 420, 330, 5.1, .82]]) {
    const n = 150, rows = 5, pos = [], col = [], idx = [], wave = (a, f, p) => Math.sin(a * f + p * seed);
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), sea = def.openSea?.(CX + x * (r0 + deep), CZ + z * (r0 + deep)) ? 0 : 1;
      const top = sea * tall * (.42 + .24 * wave(a, 5, 1) + .2 * wave(a, 11, 2.3) + .13 * Math.abs(wave(a, 23, 3.1)) + .07 * wave(a, 47, .6));
      for (let q = 0; q < rows; q++) { const t = q / (rows - 1), h = -14 + (Math.max(0, top) + 14 * sea) * Math.sin(t * Math.PI / 2) ** 1.3 * (1 - .12 * Math.abs(wave(a, 31 + q * 6, q)) * (1 - t)); pos.push(CX + x * (r0 + deep * t), h, CZ + z * (r0 + deep * t)); const v = shade * (.72 + .5 * t + .14 * wave(a, 37, q * 1.9)); col.push(v, v, v); }
    }
    for (let i = 0; i < n; i++) for (let q = 0; q < rows - 1; q++) { const k = i * rows + q; idx.push(k, k + 1, k + rows, k + rows, k + 1, k + rows + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, hillMat); m.userData.noShadow = m.userData.live = true; scene.add(m);
  }
  // ---------- land ----------
  const SIZE = 1600, SEG = 290, cell = SIZE / SEG, depth = new Uint8Array((SEG + 1) ** 2);
  const paint = recipe.paint;      // (x, z, height, steepness, colour) sets the ground's colour; returns true where grass grows
  {
    const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3), snowCol = new Float32Array(n * 3), white = new THREE.Color('#f4f8ff');
    const hs = new Float32Array(n), roads = new Array(n);
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i) + CX, z = pos.getZ(i) + CZ; pos.setX(i, x); pos.setZ(i, z);
      hs[i] = track.groundHeight(x, z); depth[i] = Math.max(0, Math.min(255, 128 + hs[i] * 24));
      const nr = roads[i] = track.near(x, z, 2);
      pos.setY(i, hs[i] - (nr && !bridge[nr.i] && nr.d < W[nr.i] / 2 + 1 ? .38 : 0));      // the land's grid is coarse: keep it from poking up through the road
    }
    g.computeVertexNormals();
    const nor = g.attributes.normal, c = new THREE.Color(), pave = new THREE.Color('#c8bba3'), path = new THREE.Color(recipe.verge || '#a9a8a2');
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), z = pos.getZ(i), nr = roads[i], half = nr && W[nr.i] / 2; let paved = !paint(x, z, hs[i], 1 - nor.getY(i), c);
      if (nr && !bridge[nr.i]) {
        if (edges[nr.i] === 'barrier' && nr.d < half + (recipe.squares ?? 22)) { c.copy(pave); paved = true; }
        else if (nr.d < half + 6 && (edges[nr.i] === 'kerb')) { c.copy(path); paved = true; }
        else if (nr.d < half + 3.5 && edges[nr.i] === 'stone') { c.lerp(path, .5); }
      }
      c.multiplyScalar(.94 + .12 * Math.sin(x * .37 + z * .11) * Math.sin(z * .29 - x * .07));
      col.set([c.r, c.g, c.b], i * 3);
      c.lerp(white, hs[i] < .3 ? .25 : paved ? .55 : .9); snowCol.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const summer = g.attributes.color, winter = new THREE.BufferAttribute(snowCol, 3);
    
    tex.ground.repeat.set(SIZE / 14, SIZE / 14);
    // in tiles, so that only the ones in view are drawn
    const lm = clean(new THREE.MeshLambertMaterial({ vertexColors: true, map: tex.ground }));
    lm.onBeforeCompile = (sh) => { share(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (uLite < .5) { float a = texture2D(uNoise, wPos.xz * .0045).r, b = texture2D(uNoise, wPos.xz * .031).r; diffuseColor.rgb *= .62 + .44 * a + .4 * b; diffuseColor.rgb *= mix(vec3(1.06, 1., .82), vec3(.94, 1.03, .98), smoothstep(.35, .65, a)); diffuseColor.rgb *= 1. - .3 * smoothstep(.05, .35, 1. - wNor.y) * b; }`); };
    const TILES = 10, per = SEG / TILES, tiles = [];
    for (let a = 0; a < TILES; a++) for (let b = 0; b < TILES; b++) {
      const idx = []; let lo = 1e9, hi = -1e9;
      for (let j = a * per; j < (a + 1) * per; j++) for (let i = b * per; i < (b + 1) * per; i++) { const q = j * (SEG + 1) + i; lo = Math.min(lo, hs[q]); hi = Math.max(hi, hs[q]); if (Math.max(hs[q], hs[q + 1], hs[q + SEG + 1], hs[q + SEG + 2]) < -2.5) continue; idx.push(q, q + SEG + 1, q + 1, q + SEG + 1, q + SEG + 2, q + 1); }
      if (!idx.length) continue;      // all of it under water
      const t = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'color']) t.setAttribute(k, g.attributes[k]); t.setIndex(idx);
      const w = per * cell; t.boundingSphere = new THREE.Sphere(new THREE.Vector3(CX - SIZE / 2 + (b + .5) * w, (lo + hi) / 2, CZ - SIZE / 2 + (a + .5) * w), Math.hypot(w * .72, (hi - lo) / 2 + 1)); t.boundingBox = new THREE.Box3().setFromCenterAndSize(t.boundingSphere.center, new THREE.Vector3(w, hi - lo + 1, w));
      const m = new THREE.Mesh(t, lm); m.userData.noCast = true; scene.add(m); tiles.push(t);
    }
    snowy.push((on) => { for (const t of tiles) t.setAttribute('color', on ? winter : summer); });
  }

  // the water: rolling light, the sky's colour at a distance, and foam where it meets the land (it knows how deep it is from the land's heights)
  const depthTex = new THREE.DataTexture(depth, SEG + 1, SEG + 1, THREE.RedFormat); depthTex.minFilter = depthTex.magFilter = THREE.LinearFilter; depthTex.unpackAlignment = 1; depthTex.needsUpdate = true;
  const waterMat = new THREE.ShaderMaterial({
    fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), t: clock, noise: U.uNoise, top: U.uSkyA, deep: { value: new THREE.Color('#2f78a8') }, sky: { value: new THREE.Color('#9fd0ef') }, sd: light.dir, sc: light.col, dm: { value: depthTex }, box: { value: new THREE.Vector3(CX - SIZE / 2, CZ - SIZE / 2, SIZE) } },
    vertexShader: `varying vec3 w; varying float vFogDepth; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; vec4 v = viewMatrix * p; vFogDepth = -v.z; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform float t; uniform vec3 top, deep, sky, sd, sc, box; uniform sampler2D dm, noise; varying vec3 w; varying float vFogDepth; uniform vec3 fogColor; uniform float fogNear, fogFar;
      float wv(vec2 p, vec2 d, float f, float s){ return sin(dot(p, d) * f + t * s); }
      void main(){
        vec2 p = w.xz; vec3 e = cameraPosition - w; float far = length(e); e /= far;
        float calm = 1. / (1. + far * .012);
        vec2 q = p + 1.6 * vec2(sin(p.y * .11 + t * .5), cos(p.x * .13 - t * .4));
        vec2 n = vec2(wv(q, vec2(.8, .6), .55, 1.3) + .7 * wv(q, vec2(-.5, .9), 1.1, 1.9) + .5 * wv(q, vec2(.95, -.3), 2.3, 2.6), wv(q, vec2(-.6, .8), .5, 1.1) + .7 * wv(q, vec2(.9, .45), 1.25, 2.1) + .5 * wv(q, vec2(.2, 1.), 2.1, 2.4));
        n += (vec2(texture2D(noise, p * .035 + t * .012).r, texture2D(noise, p.yx * .043 - t * .01).r) - .5) * 5.; vec3 nn = normalize(vec3(n.x * .075 * calm, 1., n.y * .075 * calm));
        float fr = .06 + .8 * pow(1. - max(0., dot(e, nn)), 4.);
        vec2 u = (p / ${SCALE.toFixed(2)} - box.xy) / box.z; float h = u.x > 0. && u.x < 1. && u.y > 0. && u.y < 1. ? (texture2D(dm, u).r * 255. - 128.) / 24. : -5.;
        float shallow = smoothstep(-3.6, -.4, h);
        vec3 c = mix(deep * .8, deep * 1.25 + vec3(.05, .16, .13), shallow);
        c *= .92 + .16 * smoothstep(.4, 1.6, n.x + n.y);
        vec3 rf = reflect(-e, nn); c = mix(c, mix(sky, top, smoothstep(.08, .55, rf.y)), fr);
        float gl = max(0., dot(rf, sd)); c += sc * (pow(gl, 160.) * 2.4 + pow(gl, 18.) * .16);
        float edge = smoothstep(-1.7, -.35, h + .35 * sin(t * .9 + p.x * .09 + p.y * .07)), lace = sin(q.x * 1.7 + n.y) * sin(q.y * 1.9 + n.x);
        c = mix(c, vec3(.95, .98, 1.), clamp(edge * .75 + smoothstep(.35, .75, shallow) * smoothstep(.55, .8, lace) * .5 * calm, 0., .9) * (.35 + .65 * clamp(sky.g * 1.4, 0., 1.)));
        c = mix(c, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  { const w = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), waterMat); w.userData.noShadow = true; w.position.set(CX, -.4, CZ); scene.add(w); }

  // ---------- the road ----------
  const roadMats = Object.fromEntries(['asphalt', 'paving', 'cobbles', 'lane', 'sand', 'planks', 'concrete'].map(k => [k, roadMat(tex[k])]));
  const LINED = new Set(['asphalt', 'lane', 'planks']);      // one picture across the whole road, rather than tiles
  {
    const lists = Object.fromEntries(Object.keys(roadMats).map(k => [k, []]));
    let dist = 0;
    const edge = (i, s, off, dy) => [P[i].x + R[i].x * s * off, Y[i] + dy, P[i].z + R[i].z * s * off];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, k = surf[i];
      const seg = Math.hypot(P[j].x - P[i].x, P[j].z - P[i].z);
      const a = edge(i, -1, W[i] / 2, .03), b = edge(i, 1, W[i] / 2, .03), c = edge(j, 1, W[j] / 2, .03), d = edge(j, -1, W[j] / 2, .03);
      const v0 = dist / 8, v1 = (dist + seg) / 8; dist += seg;
      const open = !LINED.has(k);
      const u = open ? [-W[i] / 16, W[i] / 16, W[j] / 16, -W[j] / 16] : [0, 1, 1, 0];
      const vv = open ? [v0 * 1.0, v0, v1, v1] : [v0, v0, v1, v1];
      // each slab is two halves meeting on the centre line, so the line stays straight where the road widens
      const mid = (p, q) => p.map((x, n) => (x + q[n]) / 2), m0 = mid(a, b), m1 = mid(d, c), u0 = (u[0] + u[1]) / 2, u1 = (u[2] + u[3]) / 2;
      lists[k].push([a, m0, m1, d, [u[0], u0, u1, u[3]], vv], [m0, b, c, m1, [u0, u[1], u[2], u1], vv]);
    }
    for (const k in lists) {
      if (!lists[k].length) continue;
      const pos = [], uv = [];
      for (const [a, b, c, d, u, v] of lists[k]) {
        pos.push(...a, ...b, ...c, ...a, ...c, ...d);      // anticlockwise from above, or the road faces the ground and is never drawn
        uv.push(u[0], v[0], u[1], v[1], u[2], v[2], u[0], v[0], u[2], v[2], u[3], v[3]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, roadMats[k]); m.renderOrder = -1;      // before the land, which then isn't drawn underneath it
      scene.add(m);
    }
  }
  // pavements with kerbs beside the streets
  {
    const pos = [];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (edges[i] !== 'kerb' || edges[j] !== 'kerb') continue;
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

  const lampMat = new THREE.MeshLambertMaterial({ color: '#2f3a40', emissive: '#ffcf87', emissiveIntensity: .12 });
  const posts = [], rails = new Beams(mat('#e8edf0'), .12), barriers = [], lamps = [];
  // Craigavon's lower deck: its own road, a retaining wall where it drops below the main road, railings over the water
  const LO = track.lower;
  if (LO.M) {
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
    const lowMat = roadMat(tex.asphalt, '#c9c9c9');
    const rm = new THREE.Mesh(rg, lowMat); rm.renderOrder = -1; scene.add(rm);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3)); wg.computeVertexNormals();
    scene.add(new THREE.Mesh(wg, mat('#8f877b', { side: THREE.DoubleSide })));
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(deck, 3)); dg.computeVertexNormals();
    scene.add(new THREE.Mesh(dg, mat('#6b7279', { side: THREE.DoubleSide })));
  }

  // bridge decks, railings, crowd barriers and lamp posts
  {
    const deckPos = [], walls = [], jerseys = [], bales = [], o = new THREE.Object3D();
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const kl = i - LO.a, overLower = kl >= 0 && kl < LO.M && LO.offAt(kl) < W[i] / 2 + LO.width / 2 + 1 && Y[i] - Y[LO.start + kl] > 2.5;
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
      }
      if (Math.abs(i - (track.parade?.i ?? -99)) > (track.parade?.gap ?? 0)) {      // leave a gap for the marching band
        const open = !bridge[i];
        if (edges[i] === 'barrier' && open) for (const s of [-1, 1]) barriers.push({ i, s });
        else if (edges[i] === 'stone' && open) for (const s of [-1, 1]) walls.push({ i, s });
        else if (edges[i] === 'jersey' && open && i % 2 === 0) for (const s of [-1, 1]) jerseys.push({ i, s });
        else if (edges[i] === 'bales' && open && i % 2 === 0) for (const s of [-1, 1]) bales.push({ i, s });
      }
      if (!bridge[i] && (edges[i] === 'kerb' || edges[i] === 'jersey') && i % 15 === 0) lamps.push({ i, s: (i / 15) % 2 ? 1 : -1 });
    }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3)); dg.computeVertexNormals();
    scene.add(new THREE.Mesh(dg, mat('#8b8f94', { side: THREE.DoubleSide })));
    // posts
    const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(.14, 1.2, .14), mat('#e8edf0'), posts.length);
    posts.forEach((p, k) => { o.position.set(p.x, p.y + .6, p.z); o.updateMatrix(); pm.setMatrixAt(k, o.matrix); });
    scene.add(pm, rails.mesh());
    // red and white race barriers round the open squares
    const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(2.05, .9 * k1, .35 * k1).translate(0, -.13, 0), mat('#ffffff'), barriers.length);
    const red = new THREE.Color('#d8342c'), white = new THREE.Color('#f5f5f5');
    barriers.forEach(({ i, s }, k) => {
      const o2 = W[i] / 2 + .6;
      o.position.set(P[i].x + R[i].x * s * o2, Y[i] + .5, P[i].z + R[i].z * s * o2);
      o.rotation.set(0, Math.atan2(-T[i].z, T[i].x), 0); o.updateMatrix(); bm.setMatrixAt(k, o.matrix);
      bm.setColorAt(k, (i + (s > 0 ? 1 : 0)) % 2 ? red : white);
    });
    o.rotation.set(0, 0, 0);
    scene.add(bm);
    // other edges, each an instanced shape set along the side of the road
    const line = (list, geo, m, off, y, each) => {
      if (!list.length) return; const im = new THREE.InstancedMesh(geo, m, list.length);
      list.forEach(({ i, s }, k) => {
        const d = W[i] / 2 + off, j = (i + 1) % N; o.position.set(P[i].x + R[i].x * s * d, Y[i] + y, P[i].z + R[i].z * s * d);
        o.rotation.set(0, Math.atan2(-T[i].z, T[i].x), Math.atan2(Y[j] - Y[i], 2), 'YXZ'); o.scale.set(1, 1, 1); const c = each?.(i, s, k); o.updateMatrix(); im.setMatrixAt(k, o.matrix); if (c) im.setColorAt(k, c);
      });
      o.rotation.set(0, 0, 0, 'XYZ'); o.scale.set(1, 1, 1); scene.add(im); return im;
    };
    // dry stone walls: lumpy, mossy and never quite straight
    const rockGeo = new THREE.BoxGeometry(2.3, 1.05, .6, 3, 2, 1); { const p = rockGeo.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i) * 7.1 + p.getY(i) * 13.7 + p.getZ(i) * 3.3; p.setXYZ(i, p.getX(i), p.getY(i) + Math.sin(a) * .09, p.getZ(i) + Math.cos(a * 1.7) * .08); } }
    const stones = ['#9a978c', '#87857b', '#a8a598', '#7c8069'].map(c => new THREE.Color(c)), snowStone = new THREE.Color('#dfe6f0');
    const sw = line(walls, rockGeo.toNonIndexed(), new THREE.MeshLambertMaterial({ map: tex.stones }), .55, .42, (i, s, k) => { o.scale.z = k1; o.scale.y = .7 + .2 * Math.abs(Math.sin(k * 5.3)); return stones[(k * 7) % 4]; });
    if (sw) { sw.geometry.computeVertexNormals(); snowy.push((on) => { walls.forEach((_, k) => sw.setColorAt(k, on ? snowStone : stones[(k * 7) % 4])); sw.instanceColor.needsUpdate = true; }); }
    const jg = new THREE.CylinderGeometry(.16, .42, 1.05, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1); jg.scale(6.6, k1, 1.1 * k1); jg.translate(0, -.12, 0);
    { const p = jg.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, Math.sign(p.getX(i)) * Math.min(2, Math.abs(p.getX(i)) * 9)); }
    const jc = ['#d8342c', '#eceae2', '#e8e5da', '#f2c230'].map(c => new THREE.Color(c));
    line(jerseys, jg.toNonIndexed(), mat('#ffffff', { flatShading: true }), .55, .5, (i) => jc[(i >> 1) % 6 === 0 ? 3 : (i >> 1) % 2 ? 1 : 2]);
    line(bales, new THREE.CylinderGeometry(.72, .72, 1.9, 12).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex.straw }), .85, .55, (i, s, k) => { o.position.y -= .12; o.scale.setScalar(.72 + .12 * Math.abs(Math.sin(k * 3.1))); return null; });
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
  // ---------- what makes the place itself ----------
  const keepClear = [];   // circles where houses and trees must not go: [x, z, r]
  const houseMat = houseMaterial();
  const roadClear = (x, z, r) => { const n = track.near(x, z, 2); return !n || n.d > W[n.i] / 2 + 3 + r; };
  const clearOf = (x, z, r) => keepClear.every(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) > cr + r);
  const ctx = { scene, track, tex, R1, animated, snowy, nightOnly, lampMat, houseMat, keepClear, roadClear, clearOf, clock, ground: track.groundHeight,
    // houses: [{ x, z, y, yaw, w, d, h, c }], see houses.js
    houses(list, colours = ['#5b6575', '#7a5a4c', '#4d5868', '#86604f']) {
      buildHouses(scene, list, colours);
    },
    // coloured flags strung over the road at sample i
    bunting(at) {
      const pos = [], col = [], line = [], cs = ['#d8342c', '#f2c230', '#2e8b57', '#1d6fb8', '#ffffff'].map(c => new THREE.Color(c));
      for (const i of at) {
        const half = W[i] / 2 + 3.2, y = Y[i] + 7.2, n = 10, pts = [];
        const A = new THREE.Vector3(P[i].x - R[i].x * half, y, P[i].z - R[i].z * half), B2 = new THREE.Vector3(P[i].x + R[i].x * half, y, P[i].z + R[i].z * half);
        for (let k = 0; k <= n; k++) { const t = k / n, p = A.clone().lerp(B2, t); p.y -= Math.sin(t * Math.PI) * 1.2; pts.push(p); }
        for (let k = 0; k < n; k++) {
          line.push(pts[k].x, pts[k].y, pts[k].z, pts[k + 1].x, pts[k + 1].y, pts[k + 1].z);
          const a = pts[k], b = pts[k + 1], m = a.clone().lerp(b, .5); m.y -= .8;
          pos.push(a.x, a.y, a.z, m.x, m.y, m.z, b.x, b.y, b.z);
          const c = cs[(k + i) % cs.length]; for (let q = 0; q < 3; q++) col.push(c.r, c.g, c.b);
        }
      }
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); bg.computeVertexNormals();
      scene.add(new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#333333' })));
    },
    gulls(n, cx, cz, spread, lift = 0) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1.1, .32, .1, 0, 0, -.18, 0, 0, .24, 0, 0, -.18, 1.1, .32, .1, 0, 0, .24], 3));
      const m = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }), list = [];
      for (let k = 0; k < n; k++) { const l = new THREE.Mesh(g, m); l.userData.live = l.userData.noShadow = true; scene.add(l); list.push({ l, cx: cx + (R1() - .5) * spread, cz: cz + (R1() - .5) * spread, r: 20 + R1() * 50, h: lift + 24 + R1() * 25, a: R1() * 7, s: (.2 + R1() * .3) * (k % 2 ? 1 : -1) }); }
      animated.push((dt, t) => { for (const q of list) { q.a += q.s * dt; q.l.position.set(q.cx + Math.cos(q.a) * q.r, q.h + Math.sin(t * 2 + q.r) * .5, q.cz + Math.sin(q.a) * q.r); q.l.rotation.y = -q.a + (q.s < 0 ? Math.PI : 0); q.l.scale.y = 1 + Math.sin(t * 9 + q.r) * 1.6; } });
    },
  };
  const { cannons = [], tree } = recipe.build(ctx) || {};

  // start and finish: an arch across the road, and a chequered line
  {
    const i = 0, half = W[i] / 2 + 1.2;
    const g = new THREE.Group(); g.position.set(P[i].x, Y[i], P[i].z); g.rotation.y = Math.atan2(T[i].x, T[i].z);
    const pm = mat('#1d3557');
    g.add(box(1, 8, 1, pm, -half, 4, 0), box(1, 8, 1, pm, half, 4, 0));
    const ban = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 1, 2.2, .4), [pm, pm, pm, pm,
      new THREE.MeshLambertMaterial({ map: textTex(recipe.banner || 'WALLED CITY GRAND PRIX', 1024, 96, '#f2c230', '#1d3557', '900 62px Bungee, Impact, sans-serif') }),
      new THREE.MeshLambertMaterial({ map: textTex(recipe.banner || 'WALLED CITY GRAND PRIX', 1024, 96, '#f2c230', '#1d3557', '900 62px Bungee, Impact, sans-serif') })]);
    ban.position.y = 8; g.add(ban);
    tex.checker.repeat.set(W[i] / 4, 1);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(W[i], 1.6), new THREE.MeshLambertMaterial({ map: tex.checker }));
    line.rotation.x = -Math.PI / 2; line.position.y = .06; g.add(line);
    scene.add(g);
  }

  // ---------- trees: tree(x, z, random) says what grows somewhere, or nothing ----------
  {
    const lots = {};
    for (let k = 0, n = 0; k < 6000 && n < (recipe.trees || 560); k++) {
      // two in three near the road, where they'll be seen
      let x, z; if (k % 3) { const i = Math.floor(R1() * N), s = R1() < .5 ? -1 : 1, d = W[i] / 2 + 5 + R1() ** 1.6 * 70; x = P[i].x + R[i].x * s * d; z = P[i].z + R[i].z * s * d; } else { x = CX + (R1() - .5) * 1100; z = CZ + (R1() - .5) * 1100; }
      const kind = tree?.(x, z, R1()); if (!kind || !clearOf(x, z, 3) || !roadClear(x, z, 2)) continue;
      const y = track.groundHeight(x, z); if (y < 1) continue;
      (lots[kind] ||= []).push([x, z, y, 4 + R1() * 4]); n++;
    }
    const o = new THREE.Object3D(), snowC = new THREE.Color('#f4f8ff');
    // leaves: a few lumps lit as if they were one soft ball, darker inside, with ragged edges. Pines are stacked cones
    const crown = (lumps, detail) => {
      const pos = [], nor = [], col = [];
      for (const [cx, cy, cz, r] of lumps) { const p = new THREE.IcosahedronGeometry(r, detail).attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = 1 + .14 * Math.sin(x * 9 + y * 11 + cx * 5) * Math.cos(z * 10); const X = cx + x * w, Y = cy + y * w, Z = cz + z * w, l = Math.hypot(X, Y + .35, Z) || 1; pos.push(X, Y, Z); nor.push(X / l * .6 + x / r * .4, (Y + .35) / l * .6 + y / r * .4, Z / l * .6 + z / r * .4); const v = .58 + .5 * Math.min(1, Math.max(0, (Y + .9) / 1.9)); col.push(v, v, v * .94); } }
      const g = new THREE.BufferGeometry(); for (const [n, a] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); return g;
    };
    const lump = crown([[0, .22, 0, .78], [.52, -.18, .2, .56], [-.5, -.12, .28, .55], [-.02, -.2, -.55, .56]], 1), bush = crown([[0, 0, 0, 1]], 1);
    const cp = [], cn = [], cc = []; for (const [r, h, y] of [[1, 1.05, -.42], [.82, .95, .02], [.6, .85, .45], [.36, .75, .86]]) { const g = new THREE.ConeGeometry(r, h, 9, 1, true).translate(0, y, 0).toNonIndexed(), p = g.attributes.position; g.computeVertexNormals(); for (let i = 0; i < p.count; i++) { const low = p.getY(i) < y, k = low ? 1 + .12 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 9 + y * 9) : 1; cp.push(p.getX(i) * k, p.getY(i) - (low ? .06 : 0), p.getZ(i) * k); cn.push(p.getX(i) * .8, .55, p.getZ(i) * .8); const v = low ? 1.08 : .6; cc.push(v, v, v); } }
    const pine = new THREE.BufferGeometry(); for (const [n, a] of [['position', cp], ['normal', cn], ['color', cc]]) pine.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
    // leafy: dappled, letting the sun through, and nibbled away at the edges; the tops sway
    const leafMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    leafMat.onBeforeCompile = (sh) => {
      share(sh); sh.uniforms.wt = clock; sh.vertexShader = 'uniform float wt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xz += (position.y + 1.) * .025 * vec2(sin(wt * 1.3 + instanceMatrix[3].x), cos(wt * 1.1 + instanceMatrix[3].z));');
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uLite < .5) { float a = texture2D(uNoise, wPos.xy * .11 + wPos.z * .07).r, b = texture2D(uNoise, wPos.zy * .37 + wPos.x * .1).r; vec3 eye = normalize(cameraPosition - wPos); float rim = abs(dot(eye, wNor));
          if (rim < .22 * b) discard; diffuseColor.rgb *= .45 + .55 * a + .65 * b; totalEmissiveRadiance += diffuseColor.rgb * uSunC * uHaze * .5 * pow(max(0., dot(-eye, uSun)), 3.) * (1. - rim); }`);
    };
    for (const kind in lots) {
      const [cols, shape] = TREES[kind], lc = cols.map(c => new THREE.Color(c)), sc = lc.map(c => c.clone().lerp(snowC, .3)), blocks = new Map();
      lots[kind].forEach((q) => { const key = Math.floor(q[0] / 220) + ',' + Math.floor(q[1] / 220); if (!blocks.has(key)) blocks.set(key, []); blocks.get(key).push(q); });
      for (const list of blocks.values()) {      // in blocks, so that woods behind you aren't drawn
        const leaf = new THREE.InstancedMesh(shape === 1 ? pine : shape ? bush : lump, leafMat, list.length);
        const trunk = shape < 2 && new THREE.InstancedMesh(new THREE.CylinderGeometry(.2, .38, 1, 6), mat('#6b4a2b'), list.length);
        list.forEach(([x, z, y, s], k) => {
          const q = Math.round(x * 7 + z * 3) & 1023; o.rotation.set(0, 0, 0);
          if (trunk) { o.position.set(x, y + s * .45, z); o.scale.set(s * .16, s, s * .16); o.updateMatrix(); trunk.setMatrixAt(k, o.matrix); }
          o.rotation.y = q; if (shape === 2) { o.position.set(x, y + s * .05, z); o.scale.set(s * .32, s * .2, s * .3); } else if (shape) { o.position.set(x, y + s * 1.05, z); o.scale.set(s * .42, s * .95, s * .42); } else { o.position.set(x, y + s * 1.12, z); o.scale.set(s * .62, s * .68, s * .62); }
          o.updateMatrix(); leaf.setMatrixAt(k, o.matrix); leaf.setColorAt(k, lc[q % 3]);
        });
        snowy.push((on) => { list.forEach(([x, z], k) => leaf.setColorAt(k, (on ? sc : lc)[(Math.round(x * 7 + z * 3) & 1023) % 3])); leaf.instanceColor.needsUpdate = true; });
        scene.add(leaf); if (trunk) scene.add(trunk);
      }
    }
  }

  // tufts of grass and wild flowers along the verges, leaning in the wind
  {
    const spots = [], c = new THREE.Color();
    for (let k = 0; k < 9000 && spots.length < 2600; k++) {
      const i = Math.floor(R1() * N), s = R1() < .5 ? -1 : 1, d = W[i] / 2 + (edges[i] === 'kerb' ? 4 : 1.7) + R1() ** 2 * 22, x = P[i].x + R[i].x * s * d, z = P[i].z + R[i].z * s * d, y = track.groundHeight(x, z);
      if (bridge[i] || y < 1 || !paint(x, z, y, 0, c) || !roadClear(x, z, -1.6) || !clearOf(x, z, 0) || edges[i] === 'barrier' || (edges[i] === 'kerb' && d < W[i] / 2 + 6)) continue;
      spots.push([x, y - .05, z, c.clone().multiplyScalar(.9 + R1() * .5), R1()]);
    }
    if (spots.length) {
      const v = []; for (const a of [0, 1.05, 2.1]) for (const l of [-.28, 0, .28]) { const x = Math.cos(a), z = Math.sin(a), h = .75 - Math.abs(l); v.push(x * (l - .09), 0, z * (l - .09), x * (l + .09), 0, z * (l + .09), x * l * 1.7, h, z * l * 1.7); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
      const sway = (m) => { m.onBeforeCompile = (sh) => { share(sh); sh.uniforms.wt = clock; sh.vertexShader = 'uniform float wt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += position.y * .22 * sin(wt * 2.2 + instanceMatrix[3].x * .3 + instanceMatrix[3].z * .2);'); }; return m; };
      const grass = new THREE.InstancedMesh(g, sway(new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide })), spots.length), o = new THREE.Object3D();
      spots.forEach(([x, y, z, col, r], k) => { o.position.set(x, y, z); o.rotation.y = r * 6; o.scale.setScalar((.7 + r * .9) * k1); o.updateMatrix(); grass.setMatrixAt(k, o.matrix); grass.setColorAt(k, col); });
      const fl = spots.filter((_, k) => k % 5 === 0), fc = (recipe.flowers || ['#ffffff', '#ffd84a', '#f7f2ff', '#e98ac0']).map(q => new THREE.Color(q));
      const flowers = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.13), sway(new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#333333' })), fl.length);
      fl.forEach(([x, y, z, , r], k) => { o.position.set(x + .1, y + .55 + r * .3, z); o.rotation.y = r * 6; o.scale.setScalar(.8 + r); o.updateMatrix(); flowers.setMatrixAt(k, o.matrix); flowers.setColorAt(k, fc[k % fc.length]); });
      grass.userData.noCast = flowers.userData.noCast = true; const blooms = inBlocks(flowers); scene.add(inBlocks(grass), blooms);
      snowy.push((on) => { blooms.visible = !on; grass.material.color.set(on ? '#dfe9f5' : '#ffffff'); });
    }
  }

  // ---------- the crowd: rows of people behind the barriers, jumping up and down ----------
  {
    const people = [];
    for (let i = 0; i < N; i++) {
      if (!def.crowd.includes(Z[i]) || bridge[i] || (track.parade && Math.abs(i - track.parade.i) < track.parade.gap + 6)) continue;
      for (const s of [-1, 1]) for (let row = 0; row < 2; row++) for (let q = 0; q < 2; q++) {
        if (R1() > .55 - row * .12) continue;
        const d = W[i] / 2 + (edges[i] === 'kerb' ? 1.6 : 1.7) + row * .95 + R1() * .4, a = q + R1() * .6, x = P[i].x + R[i].x * s * d + T[i].x * a, z = P[i].z + R[i].z * s * d + T[i].z * a, n = track.near(x, z, 1);
        if (!clearOf(x, z, .3) || (n && n.d < W[n.i] / 2 + 1.4)) continue;
        people.push([x, Y[i] + (edges[i] === 'kerb' ? .25 : 0), z, Math.atan2(-R[i].x * s, -R[i].z * s) + (R1() - .5) * .7, .86 + R1() * .24]);
      }
    }
    if (people.length) {
      const hop = (m) => { m.onBeforeCompile = (sh) => { share(sh); sh.uniforms.wt = clock; sh.vertexShader = 'uniform float wt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph = instanceMatrix[3].x * 3.7 + instanceMatrix[3].z * 2.3; transformed.y += .34 * abs(sin(wt * (4. + sin(ph)) + ph)) * step(0., sin(ph * 1.7 + wt * .4));'); }; return m; };
      const join = (gs) => { const p = []; for (const g of gs) p.push(...g.toNonIndexed().attributes.position.array); const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.computeVertexNormals(); return o; };
      const top = join([new THREE.CylinderGeometry(.27, .2, .62, 7).scale(1, 1, .68).translate(0, 1.08, 0), new THREE.CylinderGeometry(.06, .08, .56, 5).rotateZ(-.5).translate(.38, 1.55, 0), new THREE.CylinderGeometry(.06, .08, .56, 5).rotateZ(.5).translate(-.38, 1.55, 0)]);
      const legs = new THREE.BoxGeometry(.38, .8, .24).translate(0, .4, 0), head = new THREE.SphereGeometry(.2, 8, 6).translate(0, 1.62, 0), o = new THREE.Object3D();
      const cols = (l) => l.map(c => new THREE.Color(c)), shirts = cols(['#d8342c', '#f5f5f5', '#f2c230', '#2e8b57', '#1d6fb8', '#e07a3f', '#d88a9b', '#6b2fa0', '#23304a']), skins = cols(['#f0c4a4', '#e8b896', '#c98f68', '#8d5a3b', '#f3cdb2']), trews = cols(['#2b3a55', '#3a3a3a', '#5a6a80', '#6b5846']);
      for (const [g, c] of [[top, shirts], [legs, trews], [head, skins]]) {
        const im = new THREE.InstancedMesh(g, hop(new THREE.MeshLambertMaterial({ color: '#ffffff' })), people.length);
        people.forEach(([x, y, z, a, s], k) => { o.position.set(x, y, z); o.rotation.y = a; o.scale.setScalar(s * k1); o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, c[(k * 7 + (k >> 3)) % c.length]); });
        im.userData.noCast = true; scene.add(inBlocks(im));
      }
    }
  }

  // ---------- boost pads and the ramp ----------
  const padMeshes = [];
  for (const pad of track.pads) {
    const i = pad.i;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4 * k1, 7 * k1), new THREE.MeshBasicMaterial({ map: tex.chevron.clone(), transparent: true, opacity: .92 }));
    m.material.map.wrapT = THREE.RepeatWrapping; m.material.map.repeat.set(1, 1.5);
    m.rotation.order = 'YXZ'; m.rotation.y = Math.atan2(T[i].x, T[i].z); m.rotation.x = -Math.PI / 2;
    m.position.set(P[i].x + R[i].x * pad.lat, Y[i] + .07, P[i].z + R[i].z * pad.lat); m.renderOrder = 2;
    scene.add(m); padMeshes.push(m);
  }
  animated.push((dt) => { for (const m of padMeshes) m.material.map.offset.y -= dt * 1.6; });
  for (const { i, len, h } of track.ramps) {
    const j = (i + len) % N, wdt = W[i] - .3;
    const a = P[i], b = P[j];
    const g = new THREE.BufferGeometry();
    const at = (p, n, s, y) => [p.x + R[n].x * s * wdt / 2, y, p.z + R[n].z * s * wdt / 2];
    const v = [...at(a, i, -1, Y[i] + .03), ...at(a, i, 1, Y[i] + .03), ...at(b, j, 1, Y[j] + h), ...at(b, j, -1, Y[j] + h), ...at(b, j, 1, Y[j] + .03), ...at(b, j, -1, Y[j] + .03)];
    const idx = [0, 2, 1, 0, 3, 2, 3, 5, 4, 3, 4, 2, 0, 5, 3, 1, 2, 4];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx);
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1], 2));
    const hz = tex.hazard.clone(); hz.repeat.set(Math.round(W[i] / 3), 1);
    const rm = new THREE.Mesh(g.toNonIndexed(), new THREE.MeshLambertMaterial({ map: hz, side: THREE.DoubleSide })); rm.geometry.computeVertexNormals(); scene.add(rm);
  }

  // chevron boards round the outside of the tighter bends, so you can see them coming and which way they go
  {
    const spots = [], turn = (i) => { const a = T[(i - 3 + N) % N], b = T[(i + 3) % N]; return Math.atan2(a.z * b.x - a.x * b.z, a.x * b.x + a.z * b.z) / 12; };      // + turns left
    for (let i = 0; i < N; i += 3) {
      const q = turn(i); if (Math.abs(q) < .021 || bridge[i] || (LO.M && i >= LO.a - 2 && i <= LO.b + 2) || (track.parade && Math.abs(i - track.parade.i) < track.parade.gap + 4)) continue;
      const s = q > 0 ? 1 : -1, d = W[i] / 2 + 1.5, x = P[i].x + R[i].x * s * d, z = P[i].z + R[i].z * s * d, n = track.near(x, z, 1);
      if (n && n.d < W[n.i] / 2 + 1) continue; spots.push([x, Y[i] + 1.35, z, Math.atan2(-T[i].x - R[i].x * s * .7, -T[i].z - R[i].z * s * .7), q > 0]);
    }
    const face = (left) => canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#16202c'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd21f'; g.beginPath(); for (const [a, b] of [[42, 6], [58, 6], [32, 32], [58, 58], [42, 58], [14, 32]]) g.lineTo(left ? a : w - a, b); g.fill(); });
    for (const left of [true, false]) {
      const l = spots.filter(q => q[4] === left); if (!l.length) continue; const o = new THREE.Object3D(), t = face(left);
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 1.2, .1), new THREE.MeshLambertMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: .35 }), l.length), pole = new THREE.InstancedMesh(new THREE.BoxGeometry(.1, 1.6, .08), mat('#565f66'), l.length);
      l.forEach(([x, y, z, a], k) => { o.position.set(x, y, z); o.rotation.y = a; o.updateMatrix(); im.setMatrixAt(k, o.matrix); o.position.y = y - .85; o.updateMatrix(); pole.setMatrixAt(k, o.matrix); }); scene.add(im, pole);
    }
  }

  // carved pumpkins along the roadside, for Halloween only
  let pumpkins;
  {
    const spots = [];
    for (let i = 0; i < N; i += 5) { if (bridge[i] || (LO.M && i >= LO.a && i <= LO.b) || !(edges[i] !== 'kerb' || Z[i] === 'walls' || i % 15 === 0)) continue; for (const s of [-1, 1]) spots.push([P[i].x + R[i].x * s * (W[i] / 2 + 1.5), Y[i] + (edges[i] === 'stone' || edges[i] === 'jersey' ? 1.45 : .75), P[i].z + R[i].z * s * (W[i] / 2 + 1.5), Math.atan2(-R[i].x * s, -R[i].z * s)]); }
    const face = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#7a2c00'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd34d'; for (const x of [16, 40]) { g.beginPath(); g.moveTo(x, 28); g.lineTo(x + 8, 14); g.lineTo(x + 14, 28); g.fill(); } g.beginPath(); g.moveTo(12, 34); g.lineTo(22, 40); g.lineTo(27, 35); g.lineTo(33, 40); g.lineTo(38, 35); g.lineTo(44, 40); g.lineTo(58, 34); g.quadraticCurveTo(36, 62, 12, 34); g.fill(); }, false);
    const pk = new THREE.InstancedMesh(new THREE.SphereGeometry(.85 * k1, 9, 6).rotateY(-Math.PI * .22).scale(1, .82, 1), new THREE.MeshLambertMaterial({ color: '#ff8a1f', emissive: '#ffffff', emissiveMap: face, emissiveIntensity: .9 }), spots.length), o = new THREE.Object3D();
    spots.forEach(([x, y, z, a], k) => { o.position.set(x, y, z); o.rotation.y = a; o.updateMatrix(); pk.setMatrixAt(k, o.matrix); });
    pk.visible = false; scene.add(pk); pumpkins = pk;
  }

  bakeStatic(scene);
  scene.scale.setScalar(SCALE); outer.add(scene);
  for (const c of cannons) c.muzzle.multiplyScalar(SCALE);
  scene.traverse((o) => {
    if (!o.isMesh || o === sky || o.userData.noShadow || o.material.transparent || Array.isArray(o.material)) return;
    o.receiveShadow = true; o.castShadow = !o.userData.noCast && o.renderOrder === 0;
  });

  return {
    cannons, sun, hemi, sky: skyMat.uniforms, light, clouds, hills: hillMat, water: { color: waterMat.uniforms.deep.value, sky: waterMat.uniforms.sky.value }, houses: houseMat, lamps: lampMat, nightOnly, pumpkins, group: outer, clock,
    setSnow(on) { for (const f of snowy) f(on); },
    update(dt, t) { clock.value += dt; for (const f of animated) f(dt, t); },
    // take it all down, to make room for another track. The textures every track shares stay
    remove() {
      outer.removeFromParent(); const keep = new Set(Object.values(tex));
      outer.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { if (m !== houseMat && m.map && !keep.has(m.map) && m.map !== glowTex()) m.map.dispose(); if (m !== houseMat) m.dispose(); } if (o.isInstancedMesh) o.dispose(); }); depthTex.dispose();
    },
  };
}

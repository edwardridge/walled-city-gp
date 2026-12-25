// Everything drawn on top of the world to make it feel fast: glow round bright things, blur at the edges of the screen
// at speed, streaks of wind, and the smoke, dust and sparks that come off the cars.
import * as THREE from '../lib/three.module.min.js';
import { FILM } from './look.js';

const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadScene = new THREE.Scene();
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const quad = new THREE.Mesh(tri); quad.frustumCulled = false; quadScene.add(quad);
const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader });

// draws the scene, then glow, blur and a little colour over it. When `on` is false it just draws the scene
export function makePost(renderer) {
  const opt = { type: THREE.HalfFloatType, depthBuffer: false };
  const main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), a = new THREE.WebGLRenderTarget(4, 4, opt), b = new THREE.WebGLRenderTarget(4, 4, opt), c = new THREE.WebGLRenderTarget(4, 4, opt), d = new THREE.WebGLRenderTarget(4, 4, opt);
  const U = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));
  const bright = pass(U({ t: main.texture, px: new THREE.Vector2(), cut: .9 }), `uniform sampler2D t; uniform vec2 px; uniform float cut; varying vec2 vUv; void main(){ vec3 c = vec3(0.); for (int i = 0; i < 4; i++) { vec3 s = min(texture2D(t, vUv + px * vec2(float(i / 2) * 2. - 1., float(i - i / 2 * 2) * 2. - 1.)).rgb, vec3(6.)); float l = max(s.r, max(s.g, s.b)); c += s * smoothstep(cut, cut + .6, l); } gl_FragColor = vec4(c * .25, 1.); }`);
  const blur = pass(U({ t: null, d: new THREE.Vector2() }), 'uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb * .227; c += (texture2D(t, vUv + d * 1.385).rgb + texture2D(t, vUv - d * 1.385).rgb) * .316; c += (texture2D(t, vUv + d * 3.23).rgb + texture2D(t, vUv - d * 3.23).rgb) * .0703; gl_FragColor = vec4(c, 1.); }');
  const mix = pass(U({ t: main.texture, g1: b.texture, g2: d.texture, glow: .7, rush: 0, asp: 1, sun: new THREE.Vector3(), tint: new THREE.Vector3(1, 1, 1) }), `uniform sampler2D t, g1, g2; uniform float glow, rush, asp; uniform vec3 tint, sun; varying vec2 vUv;
    ${FILM}
    void main(){ vec2 v = vUv - vec2(.5, .47); float r = length(v * vec2(min(1., asp), min(1., 1. / asp))); vec3 c;
      float k = rush * smoothstep(.16, .62, r);
      if (k > .001) { c = vec3(0.); for (int i = 0; i < 7; i++) c += texture2D(t, vUv - v * k * .15 * float(i) / 6.).rgb; c /= 7.; } else c = texture2D(t, vUv).rgb;
      c += (texture2D(g1, vUv).rgb + texture2D(g2, vUv).rgb * .8) * glow;
      if (sun.z > .01) { vec2 st = (sun.xy - vUv) * .16, q = vUv; vec3 ray = vec3(0.); float w = 1.; for (int i = 0; i < 5; i++) { q += st; ray += texture2D(g1, clamp(q, 0., 1.)).rgb * w; w *= .8; } c += ray * sun.z * .12; }      // beams of light round whatever stands in front of the sun
      c = film(c * tint);
      c *= 1. - .26 * smoothstep(.42, .95, r);
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`);
  const run = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(quadScene, quadCam); };
  const size = new THREE.Vector2();
  return {
    on: true, rush: 0, glow: .55, tint: mix.uniforms.tint.value, sun: mix.uniforms.sun.value,
    resize() {
      renderer.getDrawingBufferSize(size); const w = Math.max(2, size.x), h = Math.max(2, size.y); main.setSize(w, h);
      const q = (n) => [Math.max(2, Math.ceil(w / n)), Math.max(2, Math.ceil(h / n))]; a.setSize(...q(4)); b.setSize(...q(4)); c.setSize(...q(12)); d.setSize(...q(12)); mix.uniforms.asp.value = w / h; bright.uniforms.px.value.set(1 / w, 1 / h);
    },
    render(scene, camera) {
      if (!this.on) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.setRenderTarget(main); renderer.render(scene, camera);
      const auto = renderer.info.autoReset, sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      const go = (from, dx, dy, to) => { blur.uniforms.t.value = from.texture; blur.uniforms.d.value.set(dx / to.width, dy / to.height); run(blur, to); };
      run(bright, a); go(a, 1, 0, b); go(b, 0, 1, a); go(a, 1.6, 0, b); go(b, 0, 1.6, a);
      go(a, 1, 0, c); go(c, 0, 1, d); go(d, 1.8, 0, c); go(c, 0, 1.8, d);
      go(a, 0, 0, b);
      mix.uniforms.rush.value = this.rush; mix.uniforms.glow.value = this.glow; run(mix, null); renderer.shadowMap.autoUpdate = sh; renderer.info.autoReset = auto;
    },
  };
}

// streaks of air rushing past, on a sheet stuck to the front of the camera
export function makeStreaks(scene) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { t: { value: 0 }, k: { value: 0 }, asp: { value: 1 } },
    vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform float t, k, asp; varying vec2 p; float h(float n){ return fract(sin(n * 91.7) * 4375.5); }
      void main(){ vec2 v = (p - vec2(0., .06)) * vec2(min(1., asp) , min(1., 1. / asp)); float r = length(v), a = atan(v.y, v.x) * 22.; float s = 0.;
        for (int i = 0; i < 2; i++) { float q = a * (1. + float(i) * .7), c = floor(q), f = abs(fract(q) - .5), n = h(c + float(i) * 57.), z = fract(n * 7. - t * (1.6 + n * 1.8) + 1. / (r + .25) * .55); s += smoothstep(.16 * r, 0., f) * smoothstep(.55, 1., n) * smoothstep(.0, .3, z) * smoothstep(.9, .5, z); }
        float o = s * smoothstep(.34, .95, r) * k; if (o < .004) discard; gl_FragColor = vec4(1., 1., 1., min(.55, o * .5)); }`,
  });
  const mesh = new THREE.Mesh(tri, m); mesh.frustumCulled = false; mesh.renderOrder = 20; mesh.visible = false; scene.add(mesh);
  return { set(k, dt, asp) { m.uniforms.k.value = k; m.uniforms.t.value += dt * (.7 + k); m.uniforms.asp.value = asp; mesh.visible = k > .02; } };
}

// soft round particles. glow: sparks and flames that light up; otherwise smoke, dust and spray
export function makeParticles(scene, max, glow) {
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max), vel = new Float32Array(max * 3), life = new Float32Array(max), span = new Float32Array(max), grow = new Float32Array(max), a0 = new Float32Array(max), pull = new Float32Array(max);
  const g = new THREE.BufferGeometry(), at = { position: [pos, 3], tint: [col, 4], size: [size, 1] };
  for (const k in at) { g.setAttribute(k, new THREE.BufferAttribute(...at[k])); g.attributes[k].setUsage(THREE.DynamicDrawUsage); }
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { px: { value: 400 } },
    vertexShader: 'attribute float size; attribute vec4 tint; uniform float px; varying vec4 c; void main(){ c = tint; vec4 v = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v; gl_PointSize = tint.a <= 0. ? 0. : min(220., size * px / max(.6, -v.z)); }',
    fragmentShader: glow ? 'varying vec4 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; gl_FragColor = vec4(c.rgb * (1. + 2. * smoothstep(.5, 0., d)), c.a * smoothstep(1., .1, d)); }'
      : 'varying vec4 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; gl_FragColor = vec4(c.rgb * (.86 + .2 * (1. - gl_PointCoord.y)), c.a * smoothstep(1., .25, d));\n#include <colorspace_fragment>\n}',
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = glow ? 8 : 7; scene.add(pts);
  let next = 0; const tmp = new THREE.Color();
  return {
    add(x, y, z, vx, vy, vz, o) {
      const i = next; next = (next + 1) % max; tmp.set(o.c); pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
      col[i * 4] = tmp.r; col[i * 4 + 1] = tmp.g; col[i * 4 + 2] = tmp.b; a0[i] = o.a ?? 1; size[i] = o.s ?? .3; grow[i] = o.g ?? 0; life[i] = span[i] = o.l ?? .5; pull[i] = o.w ?? 0;
    },
    update(dt, px) {
      m.uniforms.px.value = px; const drag = Math.exp(-dt * (glow ? 1.2 : 2.6));
      for (let i = 0; i < max; i++) {
        if (life[i] <= 0) { col[i * 4 + 3] = 0; continue; }
        life[i] -= dt; const k = i * 3; vel[k] *= drag; vel[k + 2] *= drag; vel[k + 1] -= pull[i] * dt; pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt; size[i] += grow[i] * dt; col[i * 4 + 3] = a0[i] * Math.max(0, life[i] / span[i]);
      }
      for (const k in at) g.attributes[k].needsUpdate = true;
    },
    clear() { life.fill(0); },
  };
}

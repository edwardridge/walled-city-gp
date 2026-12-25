// What every surface in the game shares: a little weathering, snow lying on top of things, and haze that glows towards the sun.
// It works by adding to Three's own shader pieces, so it covers every ordinary (Lambert) material without each one asking.
// `clean` materials (cars, roads, land) skip the weathering and the snow. uLite is 1 on slower phones, which skip the fine detail (quality.js sets it). Import this before anything is drawn.
import * as THREE from '../lib/three.module.min.js';

// soft cloudy noise that repeats, made once and used for clouds, roads, leaves, ripples and grime
function makeNoise(S = 256) {
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const out = new Float32Array(S * S);
  for (let f = 4, a = 1; f <= 128; f *= 2, a *= .56) {
    const g = Float32Array.from({ length: f * f }, rnd), k = f / S;
    for (let y = 0; y < S; y++) {
      const v = y * k, j = Math.floor(v), t = v - j, ty = t * t * (3 - 2 * t), r0 = j * f, r1 = (j + 1) % f * f;
      for (let x = 0; x < S; x++) { const u = x * k, i = Math.floor(u), q = u - i, tx = q * q * (3 - 2 * q), i1 = (i + 1) % f; out[y * S + x] += a * ((g[r0 + i] * (1 - tx) + g[r0 + i1] * tx) * (1 - ty) + (g[r1 + i] * (1 - tx) + g[r1 + i1] * tx) * ty); }
    }
  }
  let lo = 1e9, hi = -1e9; for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const t = new THREE.DataTexture(Uint8Array.from(out, v => (v - lo) / (hi - lo) * 255), S, S, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

const col = (c) => ({ value: new THREE.Color(c) });
// shared by reference: change a value here and every surface sees it
export const U = { uNoise: { value: makeNoise() }, uSnow: { value: 0 }, uLite: { value: 0 }, uWet: { value: 0 }, uHaze: { value: .5 }, uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: col('#fff'), uSkyA: col('#3f8fd2'), uSkyB: col('#9fd0ef'), uSkyC: col('#e9f2ee') };
export const share = (sh) => { Object.assign(sh.uniforms, U); };
THREE.Material.prototype.onBeforeCompile = share;
export const clean = (m) => { m.defines = { ...m.defines, CLEAN: 1 }; return m; };

const C = THREE.ShaderChunk;
C.emissivemap_pars_fragment += `
#ifdef LAMBERT
  uniform sampler2D uNoise; uniform float uSnow, uLite, uWet, uHaze, uTime; uniform vec3 uSun, uSunC, uSkyA, uSkyB, uSkyC;
  vec3 skyAt(vec3 d) { return d.y > .1 ? mix(uSkyB, uSkyA, smoothstep(.1, .7, d.y)) : mix(uSkyC, uSkyB, smoothstep(-.05, .1, d.y)); }
#endif`;
C.emissivemap_fragment += `
#ifdef LAMBERT
  vec3 wPos = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz, wNor = (vec4(normal, 0.) * viewMatrix).xyz;
  #ifndef CLEAN
  {
    float grime = .5; if (uLite < .5) { grime = texture2D(uNoise, (abs(wNor.y) > .6 ? wPos.xz : vec2(wPos.x + wPos.z, wPos.y)) * .05).r; diffuseColor.rgb *= .8 + .4 * grime; }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .92, 1.), uSnow * smoothstep(.35, .6, wNor.y + (grime - .5) * .5));
  }
  #endif
#endif`;
C.fog_fragment = `
#ifdef USE_FOG
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth); vec3 hazeC = fogColor;
  #ifdef LAMBERT
    float toSun = max(0., dot(normalize(wPos - cameraPosition), uSun)), sun2 = toSun * toSun;
    hazeC += uSunC * uHaze * .4 * sun2 * sun2 * toSun;
    fogFactor = 1. - (1. - fogFactor) * exp(-vFogDepth / fogFar * (.45 + uHaze * toSun * .7));
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeC, fogFactor);
#endif`;

// the film curve: the same on the plain path (Three's own tone mapping slot) and in the finishing pass
export const FILM = 'vec3 film(vec3 c) { c = max(vec3(0.), c); float l = dot(c, vec3(.3, .59, .11)); c = max(vec3(0.), mix(vec3(l), c, 1.1)); return clamp(c * (1.9 * c + .32) / (c * (1.72 * c + .5) + .16), 0., 1.); }';
C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', FILM + '\nvec3 CustomToneMapping( vec3 color ) { return film( color ); }');

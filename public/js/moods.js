// When the race happens: a summer's day, sunset, Halloween night or Christmas. Changes the light, the sky,
// the weather and who has their lamps lit. Purely visual: every mood drives the same.
import * as THREE from '../lib/three.module.min.js';
import { SCALE } from './track.js';
import { U } from './look.js';
import { glowTex } from './kit.js';

export const MOODS = {
  day: {
    name: "Summer's day", top: '#2f7fd0', mid: '#93cbf0', bot: '#e6f3f2', fog: ['#cfe6f2', 220, 1500],
    sun: ['#ffedc8', 2.75, [-300, 420, 250]], hemi: ['#cfe6ff', '#7f9a62', 1.15], cloud: ['#ffffff', '#c9d7e0'], hills: '#6d8f72', water: '#1f7fb0', lit: 0, lamps: .1, dark: false, sunGlow: 1, glow: .4, clouds: .47, wet: 0, haze: .45, rays: .35, tint: [1.02, 1.01, .97],
  },
  sunset: {
    name: 'Sunset', top: '#3c4d98', mid: '#ef8f6a', bot: '#ffd08a', fog: ['#eebb9c', 260, 1500],
    sun: ['#ffb978', 3, [-420, 190, 160]], hemi: ['#d9cfe8', '#6f6a63', 1.35], cloud: ['#ffc2a0', '#a05a62'], hills: '#7d6478', water: '#4a5f8e', lit: .45, lamps: .9, dark: false, sunGlow: 1.1, glow: .5, clouds: .5, wet: .12, haze: 1, rays: 1, tint: [1, 1, 1],
  },
  halloween: {
    name: 'Halloween night', top: '#050817', mid: '#241c4d', bot: '#c2552a', fog: ['#2a2145', 90, 950],
    sun: ['#93a8ff', 1.25, [260, 420, 200]], hemi: ['#6f7bd0', '#3a2d4c', 1.15], cloud: ['#4a4470', '#17142c'], hills: '#1c1a38', water: '#1b2c58', lit: 1, lamps: 2, dark: true, sunGlow: 0, glow: .95, clouds: .42, wet: 1, haze: .15, rays: 0, tint: [.98, .98, 1.08], fireworks: true, pumpkins: true, stars: true,
  },
  christmas: {
    name: 'Christmas Eve', top: '#27457c', mid: '#86a5d2', bot: '#f6d9d2', fog: ['#b9c9e2', 90, 900],
    sun: ['#ffe2cf', 1.5, [-380, 260, 260]], hemi: ['#cfe0ff', '#8f9cc0', 1.5], cloud: ['#dfe8f6', '#7f93b8'], hills: '#dbe6f5', water: '#35608f', lit: .9, lamps: 1.6, dark: true, sunGlow: .7, glow: .6, clouds: .52, wet: .35, haze: .6, rays: .5, tint: [1, 1, 1.05], snow: true,
  },
};
export const MOOD_KEYS = Object.keys(MOODS);

const SHADOW_REACH = 55, BOX = 70;

export function buildMoods(scene, world, boom) {
  const { sun, hemi, sky } = world, fogScene = scene, sunDir = new THREE.Vector3();
  sun.shadow.bias = -.0006; sun.shadow.normalBias = .12;
  const sc = sun.shadow.camera; sc.left = sc.bottom = -SHADOW_REACH; sc.right = sc.top = SHADOW_REACH; sc.near = 10; sc.far = 420; sc.updateProjectionMatrix();

  // snow: a box of flakes that wraps round the camera, moved entirely on the graphics chip
  const flakes = new Float32Array(1400 * 3); for (let i = 0; i < flakes.length; i++) flakes[i] = Math.random() * BOX;
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(flakes, 3));
  const snow = new THREE.Points(fg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, cam: { value: new THREE.Vector3() }, px: { value: 1 } },
    vertexShader: `uniform float t, px; uniform vec3 cam; varying float a; void main(){ vec3 p = position + vec3(sin(t * .7 + position.y) * 1.2 + t * 1.5, -t * 5., cos(t * .5 + position.x) * 1.2); p = mod(p - cam, ${BOX}.) - ${BOX / 2}. + cam; vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; float d = max(1., -v.z); gl_PointSize = clamp(px * 95. / d, 1.5, 9. * px); a = smoothstep(1., 4., d) * .9; }`,
    fragmentShader: 'varying float a; void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(1., 1., 1., a * smoothstep(.5, .2, d)); }',
  }));
  snow.frustumCulled = false; snow.visible = false; snow.renderOrder = 6; world.group.add(snow);

  // stars and a big moon
  const st = []; for (let i = 0; i < 500; i++) { const a = Math.random() * 6.283, y = .12 + Math.random() * .88, r = Math.sqrt(1 - y * y); st.push(Math.cos(a) * r * 2700, y * 2700, Math.sin(a) * r * 2700); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(st, 3));
  const stars = new THREE.Group(); stars.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#dfe6ff', size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: .8 })));
  const moon = new THREE.Mesh(new THREE.CircleGeometry(95, 32), new THREE.MeshBasicMaterial({ color: '#fff3cf', fog: false })); moon.position.set(900, 850, 1700); moon.lookAt(0, 0, 0); stars.add(moon);
  stars.visible = false; world.group.add(stars);

  // Halloween fireworks over the Foyle
  const SHELL = 90, shells = [], cols = ['#ff5b4b', '#ffd84a', '#5ec8ff', '#ff8ad1', '#8dff7a', '#ffffff', '#ff9a2e'];
  for (let k = 0; k < 5; k++) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SHELL * 3), 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 9, map: glowTex(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    p.frustumCulled = false; p.visible = false; world.group.add(p); shells.push({ p, vel: new Float32Array(SHELL * 3), life: 0, wait: k * .9 });
  }
  function launch(s, cam) {
    const a = Math.random() * 6.283, d = 130 + Math.random() * 130, x = cam.position.x + Math.cos(a) * d, y = 75 + Math.random() * 60, z = cam.position.z + Math.sin(a) * d, pos = s.p.geometry.attributes.position;
    const ring = Math.random() < .3;
    for (let i = 0; i < SHELL; i++) {
      const u = ring ? 0 : Math.random() * 2 - 1, q = Math.random() * 6.283, r = Math.sqrt(1 - u * u), v = ring ? 30 : 20 + Math.random() * 14;
      pos.setXYZ(i, x, y, z); s.vel.set([Math.cos(q) * r * v, u * v + (ring ? Math.sin(q * 2) * 5 : 0), Math.sin(q) * r * v], i * 3);
    }
    s.p.material.color.set(cols[Math.floor(Math.random() * cols.length)]); s.life = 1.9; s.p.visible = true; boom?.(d);
  }

  let mood = MOODS.day, time = 0;
  const api = {
    key: 'day', get dark() { return mood.dark; }, get look() { return mood; },
    set(key) {
      mood = MOODS[key] || MOODS.day; api.key = MOODS[key] ? key : 'day';
      sky.top.value.set(mood.top); sky.mid.value.set(mood.mid); sky.bot.value.set(mood.bot);
      fogScene.fog.color.set(mood.fog[0]); fogScene.fog.near = mood.fog[1] * SCALE; fogScene.fog.far = mood.fog[2] * SCALE;
      sun.color.set(mood.sun[0]); sun.intensity = mood.sun[1]; sunDir.set(...mood.sun[2]).normalize();
      hemi.color.set(mood.hemi[0]); hemi.groundColor.set(mood.hemi[1]); hemi.intensity = mood.hemi[2];
      world.clouds.color.set(mood.cloud[0]); world.clouds.emissive.set(mood.cloud[1]); world.clouds.amount.value = mood.clouds; U.uSnow.value = mood.snow ? 1 : 0; U.uWet.value = mood.wet; U.uHaze.value = mood.haze; world.hills.color.set(mood.hills); world.water.color.set(mood.water); world.water.sky.set(mood.mid).lerp(new THREE.Color(mood.top), .25);
      world.light.dir.value.copy(sunDir); world.light.col.value.set(mood.sun[0]); world.light.glow.value = mood.sunGlow;
      world.houses.emissiveIntensity = mood.lit; world.lamps.emissiveIntensity = mood.lamps;
      for (const o of world.nightOnly) o.visible = !!mood.dark;
      world.pumpkins.visible = !!mood.pumpkins; world.setSnow(!!mood.snow); snow.visible = !!mood.snow; stars.visible = !!mood.stars;
      for (const s of shells) { s.life = 0; s.p.visible = false; }
    },
    // focus: what the shadows are centred on
    update(dt, camera, focus, px) {
      time += dt;
      // move the shadow box in whole shadow-pixels, or edges shimmer as you drive
      const q = SHADOW_REACH * 2 / sun.shadow.mapSize.x * 8, f = sun.target.position;
      f.set(Math.round(focus.x / q) * q, Math.round(focus.y / q) * q, Math.round(focus.z / q) * q);
      sun.position.copy(f).addScaledVector(sunDir, 220);
      if (snow.visible) { snow.material.uniforms.t.value = time; snow.material.uniforms.cam.value.copy(camera.position); snow.material.uniforms.px.value = px; }
      if (stars.visible) stars.position.set(camera.position.x, 0, camera.position.z);
      if (mood.fireworks) for (const s of shells) {
        if (s.life <= 0) { s.p.visible = false; if ((s.wait -= dt) <= 0) { s.wait = 1 + Math.random() * 3.5; launch(s, camera); } continue; }
        s.life -= dt; const pos = s.p.geometry.attributes.position, drag = Math.exp(-dt * 1.1);
        for (let i = 0; i < SHELL; i++) { const j = i * 3; s.vel[j] *= drag; s.vel[j + 1] -= 7 * dt; s.vel[j + 2] *= drag; pos.array[j] += s.vel[j] * dt; pos.array[j + 1] += s.vel[j + 1] * dt; pos.array[j + 2] += s.vel[j + 2] * dt; }
        pos.needsUpdate = true; s.p.material.opacity = Math.min(1, s.life);
      }
    },
  };
  api.set('day');
  return api;
}

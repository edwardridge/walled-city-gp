// The six cars: what they look like and how they drive.
import * as THREE from '../lib/three.module.min.js';
import { mat, glowTex } from './kit.js';

// top: top speed (m/s), accel: pull, steer: turning, grip: how quickly the car stops sliding, mu: tyre grip (m/s²),
// mass: who wins a shove, boost: how long boosts last, driver: who drives it when the computer does
export const CARS = {
  daihatsu: {
    name: 'Daihatsu', driver: 'Wee Una', colour: '#f2c230',
    blurb: 'Quick off the line and great in the corners.',
    top: 29.6, accel: 19.1, steer: 1.4, grip: 1.3, mu: 20.8, mass: .7, boost: 1,
    stats: { Speed: 2, Accel: 5, Grip: 5, Weight: 1 },
  },
  mercedes: {
    name: 'Mercedes', driver: 'Big Frank', colour: '#efe3c2',
    blurb: 'Fastest on the straights, slow in the corners.',
    top: 36.1, accel: 10.9, steer: .82, grip: .85, mu: 15.6, mass: 1.75, boost: 1,
    stats: { Speed: 5, Accel: 2, Grip: 2, Weight: 5 },
  },
  nissan: {
    name: 'Nissan', driver: 'Shauna', colour: '#c8202f',
    blurb: 'All-rounder with the longest boosts.',
    top: 32.8, accel: 14.6, steer: 1.08, grip: 1.05, mu: 18.5, mass: 1, boost: 1.45,
    stats: { Speed: 3, Accel: 4, Grip: 3, Weight: 3 },
  },
  taxi: {
    name: 'Black Taxi', driver: 'Dessie', colour: '#3a4152',
    blurb: 'Knows every street in the town. Fast, and hard to shove.',
    top: 34.4, accel: 12.5, steer: .94, grip: .95, mu: 17.1, mass: 1.5, boost: 1.1,
    stats: { Speed: 4, Accel: 3, Grip: 2, Weight: 4 },
  },
  poke: {
    name: 'Poke Van', driver: 'Concepta', colour: '#ff9fc0',
    blurb: 'Ice cream in a hurry. Nippy for a van, with a long boost.',
    top: 31.1, accel: 16.6, steer: 1.2, grip: 1.1, mu: 19.1, mass: 1.35, boost: 1.3,
    stats: { Speed: 3, Accel: 4, Grip: 4, Weight: 3 },
  },
  tractor: {
    name: 'Tractor', driver: 'Farmer Hugh', colour: '#2f9e4b',
    blurb: 'Down from Donegal. Pulls like a train and nothing budges it.',
    top: 31.0, accel: 20.4, steer: 1.28, grip: 1.2, mu: 20.0, mass: 2.3, boost: .9,
    stats: { Speed: 2, Accel: 5, Grip: 4, Weight: 5 },
  },
};
export const CAR_KEYS = Object.keys(CARS);
// how big each one is: length and width in metres
const SIZE = { mercedes: [4.85, 1.9], daihatsu: [3.3, 1.56], nissan: [3.7, 1.68], taxi: [4.5, 1.8], poke: [4.3, 1.85], tractor: [3.7, 1.95] };

// Welds everything inside a group into one painted mesh (and one glowing one, for the lamps), so a car costs a handful of draws, not dozens
// the paint picks up a sheen of sky at a glancing angle, and a highlight from the sun
const shine = (m) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
  vec3 eye = normalize(vViewPosition), nn = normalize(vNormal), up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz), rf = reflect(-eye, nn);
  float fr = .05 + .75 * pow(1. - max(0., dot(eye, nn)), 3.); outgoingLight += mix(vec3(.12, .13, .14), vec3(.62, .74, .86), smoothstep(-.1, .55, dot(rf, up))) * fr * .75;
  #if NUM_DIR_LIGHTS > 0
    outgoingLight += directionalLights[0].color * .22 * pow(max(0., dot(rf, directionalLights[0].direction)), 60.);
  #endif
  #include <opaque_fragment>`); }; return m; };
const PAINT = shine(new THREE.MeshLambertMaterial({ vertexColors: true })), LAMP = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#7a6a48' });
function weld(group) {
  group.updateMatrixWorld(true);
  const back = group.matrixWorld.clone().invert(), sets = [[], []];
  group.traverse(o => { if (o.isMesh) sets[o.material.emissive.r > .02 ? 1 : 0].push(o); });
  group.clear();
  sets.forEach((list, n) => {
    if (!list.length) return;
    const pos = [], nor = [], col = [];
    for (const o of list) {
      const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld.clone().premultiply(back)), c = o.material.color;
      pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
      for (let k = 0; k < g.attributes.position.count; k++) col.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    for (const [name, a] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, 3));
    const m = new THREE.Mesh(g, n ? LAMP : PAINT); m.castShadow = true; group.add(m);
  });
}

const glass = () => mat('#22344a', { emissive: '#0b1420' });
const B = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };

function wheel(r, w) {
  const g = new THREE.Group();
  const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), mat('#1b1b1b')); t.rotation.z = Math.PI / 2; g.add(t);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * .55, r * .55, w + .02, 10), mat('#c9ccd0')); hub.rotation.z = Math.PI / 2; g.add(hub);
  const spoke = B(w + .04, r * 1.1, r * .18, mat('#8d9196'), 0, 0, 0); g.add(spoke);
  return g;
}

// Every model faces +z; y = 0 is the road.
export function buildCar(key) {
  const car = new THREE.Group();
  const body = new THREE.Group(); car.add(body);
  const wheels = [], front = [];
  let wheelR, track, base, exhaust;
  const addWheels = (r, wdt, xs, zf, zr) => {
    for (const [z, isFront] of [[zf, true], [zr, false]]) if (z != null) for (const s of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(s * xs, r, z); car.add(pivot);
      const w = wheel(r, wdt); w.userData.r = r; pivot.add(w); wheels.push(w); if (isFront) front.push(pivot);
    }
  };
  if (key === 'daihatsu') {
    // tall little kei hatchback, mustard yellow
    const paint = mat('#f2c230'), trim = mat('#2b2b2b');
    body.add(B(1.5, .62, 3.2, paint, 0, .62, 0));
    body.add(B(1.42, .78, 2.05, paint, 0, 1.3, -.28));
    body.add(B(1.44, .52, 1.5, glass(), 0, 1.36, -.1));
    body.add(B(1.3, .5, .06, glass(), 0, 1.38, .76));
    body.add(B(1.3, .45, .06, glass(), 0, 1.38, -1.32));
    body.add(B(1.56, .2, .2, trim, 0, .4, 1.62), B(1.56, .2, .2, trim, 0, .4, -1.62));
    for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .08, 12), mat('#fff8d6', { emissive: '#8a7a3a' })); l.rotation.x = Math.PI / 2; l.position.set(s * .5, .72, 1.61); body.add(l); }
    for (const s of [-1, 1]) body.add(B(.24, .18, .06, mat('#d0312d', { emissive: '#4a0d0b' }), s * .58, .8, -1.61));
    body.add(B(1.3, .07, 1.5, mat('#3a3a3a'), 0, 1.72, -.3));
    wheelR = .32; addWheels(.32, .24, .68, 1.05, -1.1); exhaust = new THREE.Vector3(.45, .34, -1.68);
  } else if (key === 'mercedes') {
    // vintage two-tone saloon: chocolate brown below the chrome line, cream above, upright grille and round lamps
    const upper = mat('#efe3c2'), lower = mat('#8a5530'), chrome = mat('#e3e6e8');
    body.add(B(1.82, .36, 4.8, lower, 0, .46, 0));
    body.add(B(1.84, .3, 4.7, upper, 0, .79, 0));
    body.add(B(1.86, .06, 4.84, chrome, 0, .64, 0));
    body.add(B(1.62, .66, 2.2, upper, 0, 1.27, -.3));
    body.add(B(1.64, .48, 1.9, glass(), 0, 1.28, -.3));
    body.add(B(1.46, .46, .06, glass(), 0, 1.26, .82));
    body.add(B(1.46, .44, .06, glass(), 0, 1.26, -1.42));
    body.add(B(1.66, .04, 2.24, chrome, 0, 1.04, -.3));                       // chrome window line
    body.add(B(.56, .46, .12, chrome, 0, .8, 2.38));                          // tall upright grille
    for (let k = 0; k < 5; k++) body.add(B(.04, .38, .14, mat('#8a8f94'), -.2 + k * .1, .8, 2.4));
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(.17, .17, .08, 14), mat('#fff8e0', { emissive: '#8a7a50' })); l.rotation.x = Math.PI / 2; l.position.set(s * .6, .84, 2.39); body.add(l);
      const l2 = l.clone(); l2.scale.setScalar(.7); l2.position.set(s * .82, .84, 2.39); body.add(l2);
    }
    for (const s of [-1, 1]) body.add(B(.46, .24, .08, mat('#c0302a', { emissive: '#4a0d0b' }), s * .6, .82, -2.38));
    body.add(B(1.92, .18, .2, chrome, 0, .4, 2.44), B(1.92, .18, .2, chrome, 0, .4, -2.44));
    wheelR = .36; addWheels(.36, .28, .8, 1.5, -1.5); exhaust = new THREE.Vector3(.6, .3, -2.45);
  } else if (key === 'taxi') {
    // black cab: tall upright cabin, orange light on the roof
    const paint = mat('#1c212c'), trim = mat('#6d747f'), chrome = mat('#d6dade');
    body.add(B(1.74, .56, 4.4, paint, 0, .66, 0), B(1.6, .84, 2.5, paint, 0, 1.34, -.45));
    body.add(B(1.62, .52, 2.2, glass(), 0, 1.4, -.45), B(1.42, .5, .06, glass(), 0, 1.4, .82), B(1.42, .46, .06, glass(), 0, 1.4, -1.72));
    body.add(B(1.3, .2, 1.3, paint, 0, 1.02, 1.4), B(.6, .42, .1, chrome, 0, .82, 2.21));
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(.17, .17, .1, 14), mat('#fff8e0', { emissive: '#8a7a50' })); l.rotation.x = Math.PI / 2; l.position.set(s * .6, .82, 2.2); body.add(l);
      body.add(B(.22, .26, .06, mat('#c0302a', { emissive: '#4a0d0b' }), s * .7, .82, -2.21), B(.14, .3, 1.1, paint, s * .8, .62, 1.4));
    }
    body.add(B(1.8, .16, .18, trim, 0, .42, 2.24), B(1.8, .16, .18, trim, 0, .42, -2.24));
    body.add(B(.62, .2, .26, mat('#ffa31a', { emissive: '#b85e00' }), 0, 1.87, .4), B(.5, .16, .04, mat('#f2c230'), 0, .56, -2.23));
    wheelR = .36; addWheels(.36, .26, .76, 1.4, -1.35); exhaust = new THREE.Vector3(.5, .32, -2.3);
  } else if (key === 'poke') {
    // ice cream van: cream and pink, with a whopping great 99 on the roof
    const cream = mat('#fff3df'), pink = mat('#ff9fc0'), trim = mat('#3a3a3a');
    body.add(B(1.76, .5, 4.1, pink, 0, .62, 0), B(1.72, 1.1, 2.8, cream, 0, 1.4, -.6), B(1.6, .62, .9, cream, 0, 1.12, 1.25));
    body.add(B(1.46, .5, .06, glass(), 0, 1.4, .84), B(1.74, .56, .9, glass(), 0, 1.45, .1), B(1.75, .55, 1.3, mat('#8fd6e8'), 0, 1.5, -1.05));
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) body.add(B(.28, .05, .27, k % 2 ? cream : pink, s * .96, 1.84, -.51 - k * .27));      // striped awnings
    body.add(B(1.2, .4, .06, mat('#ffd84a'), 0, 1.5, -2.02), B(1.8, .16, .16, trim, 0, .4, 2.08), B(1.8, .16, .16, trim, 0, .4, -2.08));
    for (const s of [-1, 1]) body.add(B(.3, .2, .08, mat('#fff8e0', { emissive: '#8a7a50' }), s * .6, .76, 2.05), B(.2, .3, .06, mat('#c0302a', { emissive: '#4a0d0b' }), s * .72, .8, -2.05));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(.3, .8, 10), mat('#d99a4e')); cone.rotation.x = Math.PI; cone.position.set(0, 2.3, -.5); body.add(cone);
    for (const [r2, y] of [[.36, 2.76], [.28, 3.02], [.17, 3.24]]) { const w = new THREE.Mesh(new THREE.SphereGeometry(r2, 12, 8), mat('#ffffff')); w.position.set(0, y, -.5); body.add(w); }
    const flake = B(.1, .62, .1, mat('#5a3420'), .18, 3.2, -.5); flake.rotation.z = -.45; body.add(flake);
    wheelR = .34; addWheels(.34, .26, .78, 1.3, -1.25); exhaust = new THREE.Vector3(.55, .3, -2.12);
  } else if (key === 'tractor') {
    // green tractor: big wheels at the back, wee ones at the front, chimney on the bonnet
    const paint = mat('#2f9e4b'), dark = mat('#22252b'), yel = mat('#ffd02e');
    body.add(B(.86, .66, 1.9, paint, 0, 1.02, .85), B(.9, .1, 1.94, yel, 0, .68, .85), B(.7, .5, .06, dark, 0, 1.02, 1.82));
    body.add(B(1.1, .5, 1.3, dark, 0, .82, -.75), B(1.24, .08, 1.36, paint, 0, 2.36, -.8), B(1.12, .74, 1.2, glass(), 0, 1.66, -.8));
    for (const [x, z] of [[-.56, -.2], [.56, -.2], [-.56, -1.4], [.56, -1.4]]) body.add(B(.08, 1.3, .08, paint, x, 1.72, z));
    for (const s of [-1, 1]) {
      body.add(B(.36, .08, 1.3, paint, s * .78, 1.58, -.85), B(.2, .16, .06, mat('#fff8e0', { emissive: '#8a7a50' }), s * .26, 1.16, 1.84), B(.16, .16, .06, mat('#c0302a', { emissive: '#4a0d0b' }), s * .78, 1.42, -1.5));
    }
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .9, 8), dark); pipe.position.set(.28, 1.75, 1.1); body.add(pipe);
    wheelR = .7; addWheels(.42, .24, .62, 1.25); addWheels(.72, .38, .76, null, -.85); exhaust = new THREE.Vector3(.28, .7, -1.55);
  } else {
    // rounded red hatchback
    const paint = mat('#c8202f'), trim = mat('#2b2b2b');
    body.add(B(1.62, .58, 3.6, paint, 0, .6, 0));
    body.add(B(1.56, .3, 1.2, paint, 0, .98, 1.15));
    body.add(B(1.5, .6, 2.0, paint, 0, 1.18, -.5));
    body.add(B(1.52, .44, 1.85, glass(), 0, 1.2, -.48));
    const ws = B(1.4, .06, .9, glass(), 0, 1.16, .55); ws.rotation.x = -.55; body.add(ws);
    body.add(B(1.66, .22, .2, trim, 0, .38, 1.8), B(1.66, .22, .2, trim, 0, .38, -1.8));
    body.add(B(1.2, .16, .06, trim, 0, .76, 1.81));
    for (const s of [-1, 1]) body.add(B(.36, .16, .08, mat('#fff8e0', { emissive: '#8a7a50' }), s * .55, .84, 1.79));
    for (const s of [-1, 1]) body.add(B(.2, .34, .06, mat('#c0302a', { emissive: '#4a0d0b' }), s * .66, .98, -1.81));
    body.add(B(1.3, .08, .3, paint, 0, 1.5, -1.45));
    wheelR = .33; addWheels(.33, .26, .74, 1.15, -1.2); exhaust = new THREE.Vector3(.5, .32, -1.86);
  }
  // soft shadow
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, SIZE[key][0] * 1.17), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, opacity: .55 }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = .04; sh.renderOrder = 3; car.add(sh);
  // headlights on the road, switched on after dark
  const beams = new THREE.Mesh(new THREE.PlaneGeometry(7, 13).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex(), color: '#ffe9b0', transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  beams.position.set(0, .12, SIZE[key][0] / 2 + 5.5); beams.renderOrder = 3; beams.visible = false; car.add(beams);
  weld(body); for (const w of wheels) weld(w);
  // boost flame
  const flame = new THREE.Mesh(new THREE.ConeGeometry(.18, 1, 8), new THREE.MeshBasicMaterial({ color: '#ffb02e', transparent: true, opacity: .9 }));
  flame.rotation.x = -Math.PI / 2; flame.position.copy(exhaust).add(new THREE.Vector3(0, 0, -.5)); flame.visible = false; car.add(flame);
  return { group: car, body, wheels, front, wheelR, flame, shadow: sh, length: SIZE[key][0], width: SIZE[key][1], beams };
}

let _shadow;
function shadowTex() {
  if (_shadow) return _shadow;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _shadow = new THREE.CanvasTexture(c); return _shadow;
}

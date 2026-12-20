// The three cars: what they look like and how they drive.
import * as THREE from '../lib/three.module.min.js';
import { mat } from './world.js';

// top: top speed (m/s), accel: pull, steer: turning, grip: how quickly the car stops sliding, mu: tyre grip (m/s²),
// mass: who wins a shove, boost: how long boosts last
export const CARS = {
  daihatsu: {
    name: 'Daihatsu', colour: '#f2c230',
    blurb: 'Quick off the line and great in the corners.',
    top: 27.5, accel: 15, steer: 1.4, grip: 1.3, mu: 36, mass: .7, boost: 1,
    stats: { Speed: 2, Accel: 5, Grip: 5, Weight: 1 },
  },
  mercedes: {
    name: 'Mercedes', colour: '#efe3c2',
    blurb: 'Fastest on the straights, slow in the corners.',
    top: 33.5, accel: 8.5, steer: .82, grip: .85, mu: 27, mass: 1.75, boost: 1,
    stats: { Speed: 5, Accel: 2, Grip: 2, Weight: 5 },
  },
  nissan: {
    name: 'Nissan', colour: '#c8202f',
    blurb: 'All-rounder with the longest boosts.',
    top: 30.5, accel: 11.5, steer: 1.08, grip: 1.05, mu: 32, mass: 1, boost: 1.45,
    stats: { Speed: 3, Accel: 4, Grip: 3, Weight: 3 },
  },
};
export const CAR_KEYS = ['mercedes', 'daihatsu', 'nissan'];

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
    for (const [z, isFront] of [[zf, true], [zr, false]]) for (const s of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(s * xs, r, z); car.add(pivot);
      const w = wheel(r, wdt); pivot.add(w); wheels.push(w); if (isFront) front.push(pivot);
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
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, key === 'mercedes' ? 5.6 : 4.2), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, opacity: .55 }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = .04; sh.renderOrder = 3; car.add(sh);
  // boost flame
  const flame = new THREE.Mesh(new THREE.ConeGeometry(.18, 1, 8), new THREE.MeshBasicMaterial({ color: '#ffb02e', transparent: true, opacity: .9 }));
  flame.rotation.x = -Math.PI / 2; flame.position.copy(exhaust).add(new THREE.Vector3(0, 0, -.5)); flame.visible = false; car.add(flame);
  return { group: car, body, wheels, front, wheelR, flame, shadow: sh, length: key === 'mercedes' ? 4.85 : key === 'nissan' ? 3.7 : 3.3, width: key === 'mercedes' ? 1.9 : key === 'nissan' ? 1.68 : 1.56 };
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

// Derry power-ups: what each one is called, its icon, how likely it is, and what it looks like out on the road.
import * as THREE from '../lib/three.module.min.js';
import { mat, textTex } from './kit.js';

// weights: [when leading, in the middle, at the back]
export const ITEMS = {
  shamrock: { name: 'Shamrock', what: 'Speed boost. Save it for a straight', w: [3, 3, 4] },
  pint: { name: 'The black stuff', what: 'Drop a slippy spill behind you', w: [4, 2, 1] },
  meg: { name: 'Roaring Meg', what: 'Fires at the car in front', w: [1, 3, 3] },
};
export const ITEM_KEYS = Object.keys(ITEMS);

export function pickItem(placeFrac) {
  const col = placeFrac < .34 ? 0 : placeFrac < .67 ? 1 : 2;
  const total = ITEM_KEYS.reduce((t, k) => t + ITEMS[k].w[col], 0);
  let r = Math.random() * total;
  for (const k of ITEM_KEYS) { r -= ITEMS[k].w[col]; if (r <= 0) return k; }
  return 'shamrock';
}

// little drawings for the item slot
export const ICONS = {
  shamrock: '<svg viewBox="0 0 48 48"><g fill="#2fa84f" stroke="#145c2a" stroke-width="2"><circle cx="17" cy="18" r="8"/><circle cx="31" cy="18" r="8"/><circle cx="24" cy="29" r="8"/></g><path d="M24 30 Q26 40 33 45" stroke="#145c2a" stroke-width="3" fill="none"/></svg>',
  pint: '<svg viewBox="0 0 48 48"><path d="M13 6h22l-3 38H16z" fill="#1b0f0a" stroke="#fff" stroke-width="2"/><path d="M13.4 6h21.2l-.8 8H14.2z" fill="#f4ead2"/></svg>',
  meg: '<svg viewBox="0 0 48 48"><rect x="4" y="18" width="30" height="13" rx="5" fill="#2a2a2a" transform="rotate(-15 19 24)"/><circle cx="14" cy="34" r="7" fill="#6b4a2b" stroke="#3b2a1a" stroke-width="2"/><circle cx="39" cy="14" r="6" fill="#111"/></svg>',
  spud: '<svg viewBox="0 0 48 48"><path d="M10 30c-5-9 3-20 14-20s18 8 15 18-24 14-29 2z" fill="#c69a5b" stroke="#6b4a22" stroke-width="2"/><g fill="#6b4a22"><circle cx="19" cy="20" r="1.6"/><circle cx="30" cy="18" r="1.6"/><circle cx="26" cy="28" r="1.6"/><circle cx="17" cy="30" r="1.6"/></g></svg>',
  rain: '<svg viewBox="0 0 48 48"><path d="M12 24a8 8 0 0 1 3-15 11 11 0 0 1 20 3 7 7 0 0 1 1 12z" fill="#8c98a6"/><g stroke="#5ec8ff" stroke-width="3" stroke-linecap="round"><path d="M15 30l-3 8M24 30l-3 8M33 30l-3 8"/></g></svg>',
  pastie: '<svg viewBox="0 0 48 48"><path d="M8 20h32l-4 22H12z" fill="#f4f1ea" stroke="#b0503a" stroke-width="2"/><g fill="#f2c230" stroke="#b8860b"><rect x="13" y="10" width="4" height="14" rx="1"/><rect x="20" y="7" width="4" height="16" rx="1"/><rect x="27" y="9" width="4" height="15" rx="1"/></g><ellipse cx="24" cy="23" rx="12" ry="6" fill="#c98a3a" stroke="#8a5a1a" stroke-width="2"/></svg>',
  rocket: '<svg viewBox="0 0 48 48"><path d="M24 3c7 6 8 16 6 26H18c-2-10-1-20 6-26z" fill="#d8342c" stroke="#fff" stroke-width="2"/><circle cx="24" cy="16" r="4" fill="#5ec8ff"/><path d="M18 29l-6 8h8zM30 29l6 8h-8z" fill="#f2c230"/><path d="M21 31h6l-3 12z" fill="#ff9a2e"/></svg>',
  hands: '<svg viewBox="0 0 48 48"><g fill="#6f8f7c" stroke="#2c4a3a" stroke-width="2"><path d="M4 30l10-12 9 6-7 4z"/><path d="M44 30L34 18l-9 6 7 4z"/></g><circle cx="24" cy="23" r="4" fill="#f2c230"/></svg>',
};

// the boxes themselves: a spinning crate in the game's colours with a gold question mark
let boxParts = null;      // every box shares one shape and one picture
export function makeBoxMesh() {
  boxParts ||= [new THREE.BoxGeometry(1.5, 1.5, 1.5), new THREE.MeshLambertMaterial({ map: textTex('?', 128, 128, '#1d3557', '#f2c230', '900 104px Bungee, Impact, sans-serif'), emissive: '#1a2a40', transparent: true, opacity: .93 }), new THREE.EdgesGeometry(new THREE.BoxGeometry(1.56, 1.56, 1.56)), new THREE.LineBasicMaterial({ color: '#f2c230' })];
  const g = new THREE.Group(); g.add(new THREE.Mesh(boxParts[0], boxParts[1]), new THREE.LineSegments(boxParts[2], boxParts[3])); return g;
}

// a spilt pint: dark puddle with a creamy rim and the tipped-over glass
export function makeSpill() {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CircleGeometry(2.1, 20), new THREE.MeshBasicMaterial({ color: '#1b0f0a', transparent: true, opacity: .9, depthWrite: false }));
  p.rotation.x = -Math.PI / 2; p.position.y = .06; p.renderOrder = 3; g.add(p);
  const rim = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.25, 24), new THREE.MeshBasicMaterial({ color: '#efe2c0', transparent: true, opacity: .9, depthWrite: false }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = .065; rim.renderOrder = 3; g.add(rim);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(.32, .26, 1, 10), new THREE.MeshLambertMaterial({ color: '#d9eef5', transparent: true, opacity: .6 }));
  glass.rotation.z = Math.PI / 2; glass.position.set(.6, .3, .4); g.add(glass);
  return g;
}

export function makeCannonball() {
  return new THREE.Mesh(new THREE.SphereGeometry(.55, 14, 10), mat('#151515'));
}

// a spud, for the spud gun
export function makeSpud() {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(.34, 1), mat('#c69a5b', { flatShading: true })); m.scale.set(1, .85, 1.35); return m;
}

export function makeCloud() {
  const g = new THREE.Group();
  const m = new THREE.MeshLambertMaterial({ color: '#7d8894', transparent: true, opacity: .95 });
  for (const [x, y, z, r] of [[0, 0, 0, 1.4], [1.3, -.2, 0, 1.1], [-1.3, -.2, .2, 1.1], [.5, .5, -.4, 1.1]]) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m); s.position.set(x, y, z); g.add(s); }
  const drops = [];
  for (let k = 0; k < 24; k++) drops.push((Math.random() - .5) * 3, -Math.random() * 4, (Math.random() - .5) * 2.4, 0, -.6, 0);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(drops, 3));
  const rain = new THREE.LineSegments(dg, new THREE.LineBasicMaterial({ color: '#9fd6ff' }));
  g.add(rain); g.userData.rain = rain;
  return g;
}

export function makeShield() {
  return new THREE.Mesh(new THREE.SphereGeometry(3.2, 20, 14), new THREE.MeshBasicMaterial({ color: '#7fe0a0', transparent: true, opacity: .22, depthWrite: false }));
}

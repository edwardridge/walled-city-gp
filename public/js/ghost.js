// Time trial ghosts: remembers where you were ten times a second, and plays your best lap back as a see-through car.
import * as THREE from '../lib/three.module.min.js';
import { buildCar, CARS } from './cars.js';

const STEP = .1, keyFor = (track) => 'wcgp-ghost2-' + track;      // one for each track. (2: the tracks grew, so older laps don't compare)
const round = (v) => Math.round(v * 100) / 100;

export function loadGhost(store, track) {
  try { const g = JSON.parse(store(keyFor(track)) || 'null'); return g && CARS[g.car] && g.ms > 0 && g.path?.length > 50 ? g : null; } catch (e) { return null; }
}

export function makeGhost(scene, store, track) {
  let best = loadGhost(store, track), path = [], model = null, at = 0;
  const turn = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
  function drop() { if (model) { scene.remove(model.group); model = null; } }
  function dress() {
    drop(); if (!best) return;
    model = buildCar(best.car); model.shadow.visible = false; model.group.visible = false;
    model.group.traverse(o => { if (!o.isMesh) return; o.castShadow = false; if (o === model.flame || o === model.beams) return; o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = .32; o.material.depthWrite = false; });
    scene.add(model.group);
  }
  dress();
  return {
    get best() { return best; }, get at() { return model?.group.position; },
    remove: drop,
    lapStart() { path = []; at = 0; },
    // t: seconds into this lap. Returns how far ahead (−) or behind (+) your best you are, in seconds, or null
    tick(t, r) {
      if (path.length <= t / STEP) path.push([round(r.x), round(r.y), round(r.z), round(r.heading), r.idx]);
      if (!best || !model) return null;
      const p = best.path, f = Math.min(p.length - 1.001, t / STEP), k = Math.floor(f), a = p[k], b = p[k + 1], u = f - k;
      model.group.visible = Math.hypot(a[0] - r.x, a[2] - r.z) > 3.2;      // not when it's right on top of you
      model.group.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u); model.group.rotation.y = turn(a[3], b[3], u);
      if (r.idx < 5 && t > 5) return null;
      while (at < p.length - 1 && (p[at][4] < r.idx || (at < 20 && p[at][4] > r.idx + 200))) at++;
      return t - at * STEP;
    },
    // a finished lap: keep it if it's the best yet
    lapDone(ms, car) {
      const better = !best || ms < best.ms;
      if (better && path.length > 50) { best = { car, ms, path }; store(keyFor(track), JSON.stringify(best)); dress(); }
      return better;
    },
  };
}

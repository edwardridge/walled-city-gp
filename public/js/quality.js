// Picks how much detail the phone can manage: watches the frame rate and steps down until the game runs smoothly.
const LEVELS = [
  { dpr: 2, shadows: 2048, post: true }, { dpr: 1.5, shadows: 1024, post: true }, { dpr: 1.5, shadows: 1024 }, { dpr: 1.25, shadows: 0 }, { dpr: 1, shadows: 0 }, { dpr: .75, shadows: 0 },
];
import { U } from './look.js';
const SLOW = 1 / 45, WINDOW = 90;      // under 45 frames a second for a while: too much

export function makeQuality(renderer, sun, store, onChange) {
  let level = Math.min(LEVELS.length - 1, Math.max(0, parseInt(store('wcgp-detail')) || 0)), n = 0, sum = 0, before = 0, auto = true;
  function apply() {
    const q = LEVELS[level];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr));
    if (sun.castShadow !== q.shadows > 0) sun.castShadow = q.shadows > 0;
    if (q.shadows && sun.shadow.mapSize.x !== q.shadows) { sun.shadow.mapSize.set(q.shadows, q.shadows); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    U.uLite.value = q.post ? 0 : 1;      // no fine surface detail
    onChange();
  }
  apply();
  return {
    get level() { return level; }, get shadows() { return sun.castShadow; }, get post() { return !!LEVELS[level].post; },
    set(l) { auto = false; level = l; apply(); },
    // called once a frame while racing, with the real time since the last one
    frame(dt) {
      if (!auto || dt > .25) return;                 // a long gap is a switched-away tab, not a slow phone
      sum += dt; if (++n < WINDOW) return;
      const avg = sum / n; n = sum = 0;
      // less detail made no difference, so it isn't detail holding it back (iPhones in low power mode stop at 30): put it back
      if (before && avg > before * .88) { auto = false; level--; before = 0; apply(); store('wcgp-detail', String(level)); return; }
      before = 0;
      if (avg > SLOW && level < LEVELS.length - 1) { before = avg; level++; apply(); store('wcgp-detail', String(level)); n = -30; }
    },
  };
}

// Sound: engine, skids, bumps and beeps made in the browser, and a jaunty jig played on recorded instruments.
// Phones only allow sound after a finished tap, so it starts on pointerup / touchend / click / keydown.
import { TUNES, CHORDS } from './tunes.js';
let ctx = null, master = null, sfx = null, music = null, muted = false;
let engine = null, skid = null, noiseBuf = null, musicOn = false, nextNote = 0, step = 0;

export function isMuted() { return muted; }
export function running() { return !!ctx && ctx.state === 'running'; }

function silentLoop() {
  // A silent looping <audio> nudges iPhones into playback mode, so the ring/silent switch doesn't mute the game.
  const rate = 8000, n = rate / 2, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  const a = document.createElement('audio'); a.loop = true; a.setAttribute('playsinline', ''); a.src = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  a.volume = 0.01; return a;
}
let silent = null;

export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 1; const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -14; squash.ratio.value = 5; squash.attack.value = .004; squash.release.value = .16; master.connect(squash); squash.connect(ctx.destination);
      sfx = ctx.createGain(); sfx.gain.value = .8; sfx.connect(master);
      music = ctx.createGain(); music.gain.value = .22; music.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      silent = silentLoop();
      loadBank();
    }
    if (ctx.state !== 'running') ctx.resume();
    if (silent && silent.paused) silent.play().catch(() => { });
  } catch (e) { }
}
for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, unlock, { passive: true });

export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, .03);
}

// ---------- engine ----------
const ENGINE = { daihatsu: [78, 2.4, 'square'], mercedes: [36, 1.1, 'sawtooth'], nissan: [55, 1.6, 'sawtooth'], taxi: [42, 1.2, 'sawtooth'], poke: [66, 1.8, 'square'], tractor: [27, .9, 'square'] };
export function startEngine(key) {
  if (!ctx) return;
  stopEngine();
  const [base, k, type] = ENGINE[key];
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o1.type = type; o2.type = 'triangle'; o2.detune.value = 7;
  f.type = 'lowpass'; f.frequency.value = 600; f.Q.value = 4; g.gain.value = 0;
  const o3 = ctx.createOscillator(), wob = ctx.createOscillator(), wg = ctx.createGain(); o3.type = 'sawtooth'; o3.detune.value = -11; wob.frequency.value = 23; wg.gain.value = base * .05; wob.connect(wg); wg.connect(o1.frequency); wg.connect(o3.frequency);
  const og = ctx.createGain(); og.gain.value = .5; o3.connect(og); og.connect(f);
  o1.connect(f); o2.connect(f); f.connect(g); g.connect(sfx); for (const o of [o1, o2, o3, wob]) o.start();
  // three beds of noise: tyres sliding, a wall scraping past, and the wind
  const bed = (freq, q, kind = 'bandpass') => { const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const nf = ctx.createBiquadFilter(); nf.type = kind; nf.frequency.value = freq; nf.Q.value = q; const ng = ctx.createGain(); ng.gain.value = 0; n.connect(nf); nf.connect(ng); ng.connect(sfx); n.start(0, Math.random()); return { n, nf, ng }; };
  engine = { o1, o2, o3, wob, f, g, base, k, top: 1 }; skid = { slide: bed(1700, 2.2), wall: bed(950, 1.1), wind: bed(420, .6) };
}
export function stopEngine() {
  if (engine) { try { for (const o of [engine.o1, engine.o2, engine.o3, engine.wob]) o.stop(); } catch (e) { } engine = null; }
  if (skid) { try { for (const k in skid) skid[k].n.stop(); } catch (e) { } skid = null; }
}
// speed in m/s, top speed, sliding 0..1, boosting
export function engineUpdate(speed, top, slide, boosting, wall = 0, gas = true) {
  if (!engine || !ctx) return;
  const t = ctx.currentTime;
  const r = Math.min(1.2, speed / top), gears = 5, gr = Math.min(gears - 1, Math.floor(r * gears)), within = r * gears - gr;
  const f = engine.base * (1 + within * 1.1 + gr * .22) * (boosting ? 1.15 : 1);
  engine.o1.frequency.setTargetAtTime(f, t, .05); engine.o2.frequency.setTargetAtTime(f * .5, t, .05);
  engine.o3.frequency.setTargetAtTime(f * 1.005, t, .05); engine.wob.frequency.setTargetAtTime(18 + r * 40, t, .1);
  engine.f.frequency.setTargetAtTime((gas ? 520 : 300) + r * (gas ? 2100 : 900) + (boosting ? 900 : 0), t, .06);
  engine.g.gain.setTargetAtTime((gas ? .1 : .06) + r * .07, t, .08);
  skid.slide.ng.gain.setTargetAtTime(slide * .13, t, .05); skid.slide.nf.frequency.setTargetAtTime(1300 + r * 900, t, .1);
  skid.wall.ng.gain.setTargetAtTime(wall * .22, t, .03);
  skid.wind.ng.gain.setTargetAtTime(Math.max(0, r - .35) ** 2 * .55 + (boosting ? .12 : 0), t, .15); skid.wind.nf.frequency.setTargetAtTime(300 + r * 800, t, .15);
}
export function engineIdle(on) { if (skid && ctx && !on) for (const k in skid) skid[k].ng.gain.setTargetAtTime(0, ctx.currentTime, .05); if (engine && ctx) engine.g.gain.setTargetAtTime(on ? .09 : 0, ctx.currentTime, .1); }

// ---------- one-shots ----------
function tone(freq, dur, type = 'square', vol = .3, slide = 0, when = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur + .02);
}
function burst(dur, freq, vol, q = 1, when = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + when, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * .2), t + dur); f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(f); f.connect(g); g.connect(sfx); s.start(t); s.stop(t + dur + .02);
}
export const beep = (go) => tone(go ? 880 : 440, go ? .6 : .25, 'square', .22);
export const bump = (k = 1) => { burst(.18, 500, .5 * Math.min(1, k)); tone(90, .15, 'sine', .35 * Math.min(1, k), -40); };
export const scrape = () => burst(.12, 2600, .12, 3);
export const boost = () => { burst(.6, 3000, .25); tone(300, .5, 'sawtooth', .08, 500); };
export const miniTurbo = () => { tone(500, .25, 'square', .12, 400); burst(.3, 2500, .15); };
export const boom = (dist) => { const v = Math.max(.05, Math.min(.6, 60 / (dist + 30))); burst(1.2, 400, v, .7); tone(60, .8, 'sine', v, -25); };
export const itemReady = () => { tone(784, .08, 'square', .14); tone(1175, .18, 'square', .14, 0, .08); };
export const warn = () => { for (let k = 0; k < 3; k++) tone(720, .12, 'square', .2, -200, k * .18); };
export const drift = (tier) => { tone([520, 660, 880][tier - 1], .16, 'square', .1, 160); tone([1040, 1320, 1760][tier - 1], .12, 'triangle', .12, 0, .04); };
export const bun = (n) => { const f = 880 * Math.pow(2, Math.min(n, 10) / 12); tone(f, .07, 'square', .09); tone(f * 1.5, .16, 'square', .08, 0, .055); };
export const trick = () => { tone(600, .22, 'triangle', .22, 700); tone(1400, .2, 'square', .06, 400, .1); };
export const lap = () => { tone(660, .12, 'square', .18); tone(990, .25, 'square', .18, 0, .12); };
export const land = () => burst(.15, 300, .35);
export const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i === 3 ? .7 : .18, 'square', .18, 0, i * .16));

// ---------- music: see tunes.js for the tunes ----------
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---------- recorded instruments ----------
// Real flute, violin and guitar notes (see public/audio/CREDITS.txt), pitched to the notes in between.
// If they can't be loaded, the made-in-the-browser voices further down play instead.
const BANK = {
  flute: { C5: 72, E5: 76, A5: 81, C6: 84, E6: 88 },
  fiddle: { C4: 60, E4: 64, G4: 67, A4: 69, C5: 72, E5: 76, G5: 79 },
  guitar: { G2: 43, A2: 45, B2: 47, D3: 50, G3: 55, B3: 59, D4: 62, Fs4: 66 },
};
const CENTS = { 'fiddle-C4': 15, 'fiddle-A4': -14, 'fiddle-G5': -9 };   // small tuning corrections
const bank = {}; let recorded = false, loading = null;
function loadBank() {
  return loading ||= Promise.all(Object.entries(BANK).flatMap(([inst, notes]) => Object.entries(notes).map(async ([name, midi]) => {
    const r = await fetch(`audio/${inst}-${name}.mp3`); if (!r.ok) throw new Error('no sample');
    const raw = await r.arrayBuffer(), buf = await new Promise((ok, bad) => ctx.decodeAudioData(raw, ok, bad));
    // find where the note really starts and how loud it is, so every note speaks on time and at the same level
    const d = buf.getChannelData(0); let pk = 0, sum = 0; const n = Math.min(d.length, buf.sampleRate);
    for (let i = 0; i < n; i++) { pk = Math.max(pk, Math.abs(d[i])); sum += d[i] * d[i]; }
    let on = 0; while (on < n && Math.abs(d[on]) < pk * .25) on++;
    (bank[inst] ||= []).push({ midi, buf, on: Math.max(0, on / buf.sampleRate - .012), gain: .23 / Math.sqrt(sum / n), cents: CENTS[inst + '-' + name] || 0 });
  }))).then(() => { recorded = true; }).catch(() => { });
}
function note(inst, m, t, dur, vol, out, { attack = .012, rel = .07, bright = 7000, bend = 0 } = {}) {
  let s = bank[inst][0]; for (const c of bank[inst]) if (Math.abs(c.midi - m) < Math.abs(s.midi - m)) s = c;
  const src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  src.buffer = s.buf; const rate = Math.pow(2, (m - s.midi) / 12 + (s.cents + (Math.random() - .5) * 7) / 1200);
  src.playbackRate.setValueAtTime(rate * Math.pow(2, bend / 12), t); if (bend) src.playbackRate.linearRampToValueAtTime(rate, t + .07);
  f.type = 'lowpass'; f.frequency.value = bright; const v = vol * s.gain;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + attack); g.gain.setValueAtTime(v, t + Math.max(attack, dur - .01)); g.gain.exponentialRampToValueAtTime(v * .01, t + Math.max(attack, dur - .01) + rel);
  src.connect(f); f.connect(g); g.connect(out); src.start(t, s.on); src.stop(t + dur + rel + .02);
}

// hand drums, worked out once: a skin's uneven overtones, a stick's tap and a slight fall in pitch
let skins = null;
function drumBuf(f0, decay, tap, wires = 0) {
  const sr = ctx.sampleRate, n = Math.floor(sr * decay * 4), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  const modes = [[1, 1, 1], [1.59, .45, .6], [2.14, .3, .45], [2.65, .18, .35], [3.16, .1, .3]].map(([k, a, l]) => [k * (1 + (Math.random() - .5) * .02), a, decay * l]);
  let lp = 0, pk = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr; let v = 0;
    for (const [k, a, l] of modes) v += a * Math.exp(-t / l) * Math.sin(2 * Math.PI * f0 * k * (t + .012 * (1 - Math.exp(-t / .03))));
    const r = Math.random() * 2 - 1; lp += (r - lp) * .25;
    v += tap * lp * Math.exp(-t / .008) * 2 + wires * r * Math.exp(-t / .06);
    d[i] = v * Math.min(1, i / 40); pk = Math.max(pk, Math.abs(d[i]));
  }
  for (let i = 0; i < n; i++) d[i] /= pk; return b;
}
function hit(buf, t, vol, out) {
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; s.playbackRate.value = 1 + (Math.random() - .5) * .04;
  g.gain.value = vol; s.connect(g); g.connect(out); s.start(t);
}
// a small room, so the players sound as if they're in the same pub
let room = null;
function setupRoom() {
  const sr = ctx.sampleRate, n = Math.floor(sr * 1.3), b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += ((Math.random() * 2 - 1) - lp) * (.55 - .4 * t); d[i] = lp * Math.pow(1 - t, 3.2); } }
  room = ctx.createConvolver(); room.buffer = b; const wet = ctx.createGain(); wet.gain.value = .3; room.connect(wet); wet.connect(music);
  skins = { low: [0, 1, 2].map(k => drumBuf(74 + k * 2, .2, .5)), high: [0, 1, 2].map(k => drumBuf(128 + k * 5, .07, .8)), big: drumBuf(52, .3, .7), snare: [0, 1].map(k => drumBuf(190 + k * 6, .05, .8, .8)) };
}
const seats = {};
function seat(name, pan) {      // each player's place in the room
  if (!seats[name]) { const g = ctx.createGain(); if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(music); p.connect(room); } else { g.connect(music); g.connect(room); } seats[name] = g; }
  return seats[name];
}

// Which tune, and how it's played. `lift` is the last lap: quicker, and up a tone.
let tune = TUNES.menu, lift = false, kit = null;
export function setMusic(on) { musicOn = on; if (ctx && on) { nextNote = ctx.currentTime + .1; } }
export function playTune(id, last = false) {
  const t = TUNES[id] || TUNES.menu; if (t === tune && last === lift) return;
  if (t !== tune) { step = 0; if (ctx) nextNote = Math.max(nextNote, ctx.currentTime + .15); } tune = t; lift = last;
}
function setupKit() {
  const sr = ctx.sampleRate, make = (sec, fn) => { const n = Math.floor(sr * sec), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0); let lp = 0; for (let i = 0; i < n; i++) { const r = Math.random() * 2 - 1; lp += (r - lp) * .5; d[i] = fn(i / sr, r, r - lp) * Math.min(1, i / 20) * Math.min(1, (n - i) / 60); } return b; };
  kit = {
    kick: make(.32, (t, r) => Math.sin(2 * Math.PI * (48 * t + 6.5 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 11) + r * .35 * Math.exp(-t * 260)),
    snare: make(.24, (t, r, h) => (Math.sin(2 * Math.PI * 195 * t) * .5 * Math.exp(-t * 26) + h * 1.1 * Math.exp(-t * 19)) * .8),
    hat: make(.07, (t, r, h) => h * .8 * Math.exp(-t * 85)), open: make(.26, (t, r, h) => h * .6 * Math.exp(-t * 15)), crash: make(1.6, (t, r, h) => h * .7 * Math.exp(-t * 3.2)),
  };
}
function bass(m, t, dur, vol, out) {
  while (m > 47) m -= 12; const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'sawtooth'; o2.type = 'sine'; o.frequency.value = hz(m); o2.frequency.value = hz(m); f.type = 'lowpass'; f.Q.value = 3; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(180, t + Math.min(.3, dur));
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.setValueAtTime(vol * .8, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(f); f.connect(g); o2.connect(g); g.connect(out); for (const q of [o, o2]) { q.start(t); q.stop(t + dur + .02); }
}
function synth(m, t, dur, vol, out, cut = 2600) {
  const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.Q.value = 5; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(cut * .35, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(vol * .15, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .04); f.connect(g); g.connect(out);
  for (const c of [-8, 8]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = c; o.connect(f); o.start(t); o.stop(t + dur + .05); }
}
export function musicTick() {
  if (!ctx || !musicOn || ctx.state !== 'running') return;
  if (nextNote < ctx.currentTime - .5) nextNote = ctx.currentTime + .05;      // back from the background: don't rush to catch up
  if (!room) setupRoom(); if (!kit) setupKit();
  while (nextNote < ctx.currentTime + .3) {
    const u = tune, B = u.bar, Q = u.q / (lift ? 1.09 : 1), key = lift ? 2 : 0, n = step % (B * 32), bar = Math.floor(n / B), pos = n % B, round = Math.floor(step / (B * 32));
    const inB = bar >= 16, part = inB ? u.b : u.a, k = (bar % 8) * B + pos, m = part[k], chord = CHORDS[(inB ? u.cb : u.ca)[bar % 8]].map(c => c + key), again = (bar >> 3) % 2 === 1;
    const t = nextNote + Q * u.swing[pos % u.swing.length] + Math.random() * .005, beat = B === 6 ? 3 : 4, easy = u.feel === 'easy', dark = u.feel === 'dark', full = !easy && (round > 0 || bar >= 4);
    if (m > 0) {
      let len = 1; while (k + len < part.length && part[k + len] === -1) len++;
      const strong = pos === 0 ? 1 : pos % beat === 0 ? .9 : .7 + Math.random() * .08, d = Q * len, same = part[k - 1] === m;
      const player = (who, p, vol) => {
        if (who === 'synth') { synth(p, t, d * .92, vol * .17 * strong, seat('synth', -.15)); if (again) synth(p - 12, t, d * .9, vol * .09, seat('synth2', .3), 1500); return; }
        if (!recorded) { if (who === 'flute') whistle(p, t, d * .92, same); else fiddle(p - 12, t, d * .95); return; }
        const fl = who === 'flute', out = seat(who, fl ? -.3 : .35), late = fl ? 0 : .006 + Math.random() * .008, low = fl ? 0 : -12, cut = same || (len === 1 && pos === 0 && bar % 2 === 1), opt = fl ? { bright: 5200 + strong * 2500, rel: .06, attack: .016 } : { bright: 4200 + strong * 2400, bend: pos === 0 && len > 1 ? -.5 : 0, rel: .08, attack: .012 };
        if (cut) { note(who, p + low + (fl ? 3 : 2), t + late, .032, vol * .6 * strong, out, { attack: .004, rel: .02 }); note(who, p + low, t + late + .034, d * .96 - .034, vol * strong, out, opt); } else note(who, p + low, t + late, d * .95, vol * strong, out, opt);
      };
      player(u.lead, m + key, .66); if (again || inB) player(u.second, m + key, u.second === 'flute' ? .5 : .55);
      // a third player finds the harmony underneath when the B part comes round again
      if (inB && again && pos % 2 === 0 && recorded) { let h = chord.map(c => c + 12).filter(c => c < m + key - 2).pop(); if (h) { while (h < 60) h += 12; note('fiddle', h, t + .01, d * .9, .24, seat('fiddle2', .6), { bright: 3000 }); } }
    }
    const strum1 = (notes, vol, up) => { if (recorded) (up ? [...notes].reverse() : notes).forEach((c, i) => note('guitar', c, t + i * (up ? .007 : .011) + Math.random() * .003, pos === 0 ? .5 : .24, vol * (1 - i * .08), seat('guitar', .12), { bright: 5200, rel: .1 })); else strum(notes, t, vol * .35); };
    const dr = seat('drum', -.08), dry = seat('kit', 0), low = skins.low[step % 3], high = skins.high[step % 3], fill = bar % 8 === 7;
    if (B === 6) {
      if (pos === 0) strum1(chord, .46); else if (pos === 3) strum1(chord.slice(1), .34); else if (pos === 5 || (u.feel === 'gallop' && pos === 2)) strum1(chord.slice(1), .2, true);
      hit(pos === 0 || pos === 3 ? low : high, t, pos === 0 ? .7 : pos === 3 ? .5 : .16, dr);
      if (full) { if (pos === 0) hit(kit.kick, t, .85, dry); if (pos === 3) { hit(kit.snare, t, .42, dry); if (u.feel === 'gallop') hit(kit.kick, t, .4, dry); } if (u.feel === 'gallop' && pos === 5) hit(kit.kick, t, .5, dry); hit(pos === 5 ? kit.open : kit.hat, t, pos % 3 ? .13 : .22, dry); }
      if (pos === 0) bass(chord[0], t, Q * 2.6, .3, dry); else if (pos === 3) bass(chord[bar % 2 ? 0 : 1], t, Q * 1.8, .24, dry); else if (pos === 5) bass(chord[0], t, Q * .8, .18, dry);
    } else if (easy) {
      if (pos === 0 || pos === 4) strum1(chord, .36); else if (pos % 2) strum1(chord.slice(2), .13, true);
      if (pos === 0) bass(chord[0], t, Q * 3.4, .22, dry); else if (pos === 4) bass(chord[1], t, Q * 2.6, .18, dry); hit(pos % 4 === 0 ? low : high, t, pos === 0 ? .5 : pos === 4 ? .34 : .08, dr);
    } else {
      if (dark) { synth(chord[[0, 2, 1, 3, 2, 1, 3, 2][pos]] + 12, t, Q * .9, .045, seat('arp', pos % 2 ? .5 : -.5), 1200 + 900 * Math.sin(step / 40)); bass(chord[0] + (pos === 7 ? 12 : 0), t, Q * .85, pos % 2 ? .2 : .32, dry); }
      else { if (pos % 4 === 0) strum1(chord, .42); else if (pos % 4 === 2) strum1(chord.slice(1), .3); else if (pos % 4 === 3) strum1(chord.slice(1), .16, true); if (pos % 2 === 0) bass(chord[pos === 4 ? 1 : 0], t, Q * 1.6, pos === 0 ? .32 : .22, dry); hit(pos % 4 === 0 ? low : high, t, pos % 4 === 0 ? .55 : .14, dr); }
      if (full) { if (pos % 4 === 0 || (dark && pos === 6 && bar % 2)) hit(kit.kick, t, .85, dry); if (pos === 2 || pos === 6) hit(kit.snare, t, dark ? .5 : .36, dry); hit(pos % 4 === 3 ? kit.open : kit.hat, t, pos % 2 ? .24 : .14, dry); }
    }
    if (full && fill && pos >= B - 3) hit(kit.snare, t, .2 + .13 * (pos - B + 3), dry);
    if (!easy && bar % 8 === 0 && pos === 0 && step) hit(kit.crash, t, .26, dry);
    nextNote += Q; step++;
  }
}

// ---------- the marching band's own tune ----------
// Flutes in two parts over snare and a big drum, louder the closer you get; the jig drops back to let them by.
const MARCH = [74, 74, 78, 81, 81, 78, 79, 83, 81, -1, 78, 74, 76, 78, 76, 73, 74, 76, 78, 81, 86, 85, 83, 81, 79, 83, 81, 76, 74, -1, 74, -1];
let bandOut = null, bandNext = 0, bandStep = 0;
export function bandTick(near, playing) {
  if (!ctx || ctx.state !== 'running' || !room) return;
  if (!bandOut) { bandOut = ctx.createGain(); bandOut.gain.value = 0; bandOut.connect(master); }
  bandOut.gain.setTargetAtTime(playing ? near * .55 : 0, ctx.currentTime, playing ? .15 : .03);
  music.gain.setTargetAtTime(.22 * (1 - .75 * near * (playing ? 1 : .3)), ctx.currentTime, .3);
  if (near < .02 || !playing) { bandNext = 0; return; }
  if (bandNext < ctx.currentTime) bandNext = ctx.currentTime + .06;
  const E = 60 / 112 / 2;
  while (bandNext < ctx.currentTime + .2) {
    const k = bandStep % 32, m = MARCH[k], t = bandNext;
    if (m > 0 && recorded) { const d = E * (MARCH[k + 1] === -1 ? 1.9 : .85); note('flute', m, t, d, .5, bandOut); note('flute', m, t + .012, d, .35, bandOut, { bend: .15 }); note('flute', m - (k % 4 ? 3 : 5), t + .006, d, .3, bandOut); }
    else if (m > 0) tone(hz(m), E * .8, 'triangle', .1 * near, 0, t - ctx.currentTime);
    if (k % 2 === 0) hit(skins.big, t, k % 4 ? .7 : 1, bandOut);
    hit(skins.snare[k % 2], t, k % 2 ? .25 : .4, bandOut); if (k % 4 === 3) { hit(skins.snare[0], t + E / 2, .22, bandOut); }
    bandNext += E; bandStep++;
  }
}
let lastFall = 0;
export const bandFall = (vol) => {      // a skittle, a squawk from a flute
  if (!ctx || vol < .03) return; const now = ctx.currentTime; if (now - lastFall < .035) return; lastFall = now;
  tone(520 + Math.random() * 500, .09, 'triangle', .3 * vol, -200); burst(.1, 2400, .3 * vol, 2);
  if (Math.random() < .5) tone(1100 + Math.random() * 700, .3, 'sine', .12 * vol, -700, .04);
  if (Math.random() < .3) tone(70, .5, 'sine', .4 * vol, -25, .05);
};
export const baa = (vol) => { if (!ctx || vol < .03) return; const now = ctx.currentTime; if (now - lastFall < .09) return; lastFall = now; const f = 330 + Math.random() * 160; for (let k = 0; k < 5; k++) tone(f * (k % 2 ? 1.07 : 1), .085, 'sawtooth', .11 * vol, -20, k * .065); };
export const spudFire = () => { burst(.12, 1500, .35, 2); tone(320, .14, 'sine', .3, -220); };
export const spudHit = () => { burst(.16, 700, .45, 1.5); tone(160, .12, 'sine', .3, -80); };
export const empty = () => burst(.03, 3000, .12, 2);
function env(g, t, a, peak, dur, rel = .06) {
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + Math.max(a, dur - rel)); g.gain.linearRampToValueAtTime(0, t + dur);
}
function vibrato(osc, t, dur, f, depth) {
  if (dur < .3) return;
  const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.6; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * depth, t + .25);
  l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + dur + .05);
}
function whistle(m, t, dur, cut) {
  if (cut) { blip(m + 3, t, .035); t += .035; dur -= .035; }
  const f = hz(m), o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
  o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f * 2;
  const g2 = ctx.createGain(); g2.gain.value = .12;
  lp.type = 'lowpass'; lp.frequency.value = 5000;
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(lp); lp.connect(music);
  env(g, t, .018, .42, dur, .04); vibrato(o, t, dur, f, .006); vibrato(o2, t, dur, f * 2, .006);
  o.start(t); o2.start(t); o.stop(t + dur + .02); o2.stop(t + dur + .02);
  // a breath of air at the start of each note
  const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
  s.buffer = noiseBuf; bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 2; ng.gain.setValueAtTime(.06, t); ng.gain.exponentialRampToValueAtTime(.001, t + .06);
  s.connect(bp); bp.connect(ng); ng.connect(music); s.start(t); s.stop(t + .07);
}
function blip(m, t, dur) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = hz(m);
  env(g, t, .005, .3, dur, .01); o.connect(g); g.connect(music); o.start(t); o.stop(t + dur + .01);
}
function fiddle(m, t, dur) {
  const f = hz(m), o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 1700; lp.Q.value = 1.5;
  o.connect(lp); lp.connect(g); g.connect(music);
  env(g, t, .04, .1, dur, .05); vibrato(o, t, dur, f, .008);
  o.start(t); o.stop(t + dur + .02);
}
function strum(chord, t, vol) {
  chord.forEach((m, i) => {
    const tt = t + i * .012, o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = hz(m); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2600, tt); lp.frequency.exponentialRampToValueAtTime(500, tt + .3);
    g.gain.setValueAtTime(vol * .5, tt); g.gain.exponentialRampToValueAtTime(.001, tt + .45);
    o.connect(lp); lp.connect(g); g.connect(music); o.start(tt); o.stop(tt + .5);
  });
}
function bodhran(t, accent) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(accent > .7 ? 120 : 190, t); o.frequency.exponentialRampToValueAtTime(accent > .7 ? 55 : 110, t + .12);
  g.gain.setValueAtTime(.9 * accent, t); g.gain.exponentialRampToValueAtTime(.001, t + (accent > .7 ? .22 : .08));
  o.connect(g); g.connect(music); o.start(t); o.stop(t + .25);
  const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), ng = ctx.createGain();
  s.buffer = noiseBuf; lp.type = 'lowpass'; lp.frequency.value = 700; ng.gain.setValueAtTime(.25 * accent, t); ng.gain.exponentialRampToValueAtTime(.001, t + .05);
  s.connect(lp); lp.connect(ng); ng.connect(music); s.start(t); s.stop(t + .06);
}

// ---------- power-up sounds ----------
export const rollTick = () => tone(1200 + Math.random() * 400, .04, 'square', .07);
export const itemGet = () => { tone(784, .1, 'square', .15); tone(1175, .25, 'square', .15, 0, .09); };
export const splash = () => { burst(.5, 900, .35, 2); tone(140, .3, 'sine', .2, -60); };
export const glug = () => [0, .09, .18].forEach(w => tone(220 - w * 300, .08, 'sine', .25, -60, w));
export const thunder = () => { burst(1.6, 260, .5, .6); burst(.25, 2000, .2, 1, .05); };
export const rocket = () => { burst(1.2, 5000, .3, .5); tone(200, 1.2, 'sawtooth', .1, 900); };
export const crackle = () => { for (let k = 0; k < 4; k++) burst(.05, 4000 + Math.random() * 3000, .12, 4, Math.random() * .3); };
export const shieldUp = () => [523, 659, 784].forEach((f, i) => tone(f, .35, 'triangle', .15, 0, i * .05));
export const shieldPop = () => { tone(900, .25, 'triangle', .2, -600); burst(.2, 3000, .15); };
export const spin = () => { tone(700, .6, 'square', .12, -550); burst(.6, 1800, .2, 1.5); };
export const munch = () => [0, .12, .24].forEach(w => burst(.07, 1200, .25, 2, w));

// used by automated tests: render some of the music offline and return the samples
export async function renderMusicForTest(sec) {
  await loading;
  const keep = { ctx, music, noiseBuf, musicOn, nextNote, step, room, skins, kit }, keepSeats = { ...seats };
  room = kit = null; for (const k in seats) delete seats[k];
  const off = new OfflineAudioContext(1, 44100 * sec, 44100);
  ctx = off; music = off.createGain(); music.gain.value = .22; music.connect(off.destination);
  noiseBuf = off.createBuffer(1, 44100, 44100); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  musicOn = true; nextNote = .05; step = 0;
  Object.defineProperty(off, 'state', { value: 'running' });
  const end = sec - .3; let t = 0; while (t < end) { Object.defineProperty(off, 'currentTime', { value: t, configurable: true }); musicTick(); t += .2; }
  const buf = await off.startRendering();
  ({ ctx, music, noiseBuf, musicOn, nextNote, step, room, skins, kit } = keep); for (const k in seats) delete seats[k]; Object.assign(seats, keepSeats);
  return Array.from(buf.getChannelData(0));
}

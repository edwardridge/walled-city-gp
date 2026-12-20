// Sound: engine, skids, bumps, beeps and a jaunty jig, all made in the browser.
// Phones only allow sound after a finished tap, so it starts on pointerup / touchend / click / keydown.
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
      master = ctx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ctx.destination);
      sfx = ctx.createGain(); sfx.gain.value = .8; sfx.connect(master);
      music = ctx.createGain(); music.gain.value = .22; music.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      silent = silentLoop();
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
const ENGINE = { daihatsu: [78, 2.4, 'square'], mercedes: [36, 1.1, 'sawtooth'], nissan: [55, 1.6, 'sawtooth'] };
export function startEngine(key) {
  if (!ctx) return;
  stopEngine();
  const [base, k, type] = ENGINE[key];
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o1.type = type; o2.type = 'triangle'; o2.detune.value = 7;
  f.type = 'lowpass'; f.frequency.value = 600; f.Q.value = 4; g.gain.value = 0;
  o1.connect(f); o2.connect(f); f.connect(g); g.connect(sfx); o1.start(); o2.start();
  // skid hiss
  const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
  const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1800; nf.Q.value = 1.4;
  const ng = ctx.createGain(); ng.gain.value = 0; n.connect(nf); nf.connect(ng); ng.connect(sfx); n.start();
  engine = { o1, o2, f, g, base, k, top: 1 }; skid = { n, ng };
}
export function stopEngine() {
  if (engine) { try { engine.o1.stop(); engine.o2.stop(); } catch (e) { } engine = null; }
  if (skid) { try { skid.n.stop(); } catch (e) { } skid = null; }
}
// speed in m/s, top speed, sliding 0..1, boosting
export function engineUpdate(speed, top, slide, boosting) {
  if (!engine || !ctx) return;
  const t = ctx.currentTime;
  const r = Math.min(1.2, speed / top), gears = 4, gr = Math.min(gears - 1, Math.floor(r * gears)), within = r * gears - gr;
  const f = engine.base * (1 + within * 1.1 + gr * .22) * (boosting ? 1.15 : 1);
  engine.o1.frequency.setTargetAtTime(f, t, .05); engine.o2.frequency.setTargetAtTime(f * .5, t, .05);
  engine.f.frequency.setTargetAtTime(400 + r * 1400, t, .08);
  engine.g.gain.setTargetAtTime(.1 + r * .1, t, .08);
  skid.ng.gain.setTargetAtTime(slide * .12, t, .05);
}
export function engineIdle(on) { if (engine && ctx) engine.g.gain.setTargetAtTime(on ? .09 : 0, ctx.currentTime, .1); }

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
export const lap = () => { tone(660, .12, 'square', .18); tone(990, .25, 'square', .18, 0, .12); };
export const land = () => burst(.15, 300, .35);
export const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i === 3 ? .7 : .18, 'square', .18, 0, i * .16));

// ---------- music: an Irish trad-style jig in D ----------
// An original tune in the shape of a session jig: an A part and a B part, each played twice (AABB),
// 6/8 time. Tin whistle and fiddle on the tune, bouzouki strumming chords, bodhrán keeping the beat.
// Each number is a MIDI note for one quaver; -1 holds the note before it.
const A = [
  74, 78, 81, 86, 81, 78,   79, 83, 86, 83, 81, 79,   78, 81, 86, 81, 78, 74,   76, 74, 76, 78, 79, 81,
  86, 85, 83, 81, 78, 81,   83, 79, 83, 81, 78, 74,   76, 78, 79, 78, 76, 73,   74, -1, -1, 74, -1, -1,
];
const Bp = [
  81, 86, 86, 90, 86, 81,   83, 86, 86, 88, 86, 83,   81, 86, 86, 90, 88, 86,   85, 81, 83, 85, 83, 81,
  86, 90, 88, 86, 85, 83,   81, 78, 81, 83, 81, 78,   79, 83, 81, 78, 76, 73,   74, -1, -1, 74, -1, -1,
];
const CHORDS_A = ['D', 'G', 'D', 'A', 'D', 'G', 'A', 'D'], CHORDS_B = ['D', 'G', 'D', 'A', 'D', 'Bm', 'A', 'D'];
const VOICE = { D: [50, 57, 62, 66], G: [43, 55, 59, 62], A: [45, 57, 61, 64], Bm: [47, 54, 59, 62] };
const BEAT = 60 / 116, Q = BEAT / 3;          // dotted crotchet at 116, so a quaver is a third of that
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function setMusic(on) { musicOn = on; if (ctx && on) { nextNote = ctx.currentTime + .1; } }
export function musicTick() {
  if (!ctx || !musicOn || ctx.state !== 'running') return;
  while (nextNote < ctx.currentTime + .3) {
    const n = step % 192, bar = Math.floor(n / 6), pos = n % 6;
    const part = bar < 16 ? A : Bp, k = (bar % 8) * 6 + pos;
    const note = part[k];
    if (note > 0) {
      let len = 1; while (k + len < part.length && part[k + len] === -1) len++;
      const prev = part[k - 1];
      const cut = prev === note;              // repeated note: put a quick cut on it, as a whistle player would
      whistle(note, nextNote, Q * len * .92, cut);
      fiddle(note - 12, nextNote, Q * len * .95);
    }
    const chord = VOICE[(bar < 16 ? CHORDS_A : CHORDS_B)[bar % 8]];
    if (pos === 0 || pos === 3) strum(chord, nextNote, pos === 0 ? .2 : .14);
    else if (pos === 2 || pos === 5) strum(chord.slice(1), nextNote, .07);
    bodhran(nextNote, pos === 0 ? 1 : pos === 3 ? .75 : .3);
    nextNote += Q; step++;
  }
}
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
  const keep = { ctx, music, noiseBuf, musicOn, nextNote, step };
  const off = new OfflineAudioContext(1, 44100 * sec, 44100);
  ctx = off; music = off.createGain(); music.gain.value = .22; music.connect(off.destination);
  noiseBuf = off.createBuffer(1, 44100, 44100); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  musicOn = true; nextNote = .05; step = 0;
  Object.defineProperty(off, 'state', { value: 'running' });
  const end = sec - .3; let t = 0; while (t < end) { Object.defineProperty(off, 'currentTime', { value: t, configurable: true }); musicTick(); t += .2; }
  const buf = await off.startRendering();
  ({ ctx, music, noiseBuf, musicOn, nextNote, step } = keep);
  return Array.from(buf.getChannelData(0));
}

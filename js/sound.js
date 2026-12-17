// Small synthesized sounds (Web Audio, no files). Everything is quiet and soft.
// Browsers only allow audio after a click or key press, so the context is made
// on the first interaction; before that every call is a silent no-op. Sound is
// off until the visitor turns it on; that choice is stored, and the context is
// suspended while the tab is hidden.

const KEY = 'h2-sound';
const LEVEL = 0.55;          // master level when on

let ctx = null, master = null, noiseBuf = null;
let on = readPref();
let hum = null, bed = null, pourNoise = null, sea = null;
let seaLevel = 0;
const live = { V: 0, I: 0, active: true };
let nextBubble = 0, schedTimer = 0;
const listeners = new Set();

function readPref() {
  try { return localStorage.getItem(KEY) === 'on'; } catch { return false; }
}
function writePref() {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
}

function unlock() {
  if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 4;
  master = ctx.createGain();
  master.gain.value = on ? LEVEL : 0;
  master.connect(comp).connect(ctx.destination);
  // one second of white noise, reused by every noisy sound
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startLoops();
  schedTimer = setInterval(scheduleBubbles, 60);
}
['pointerdown', 'keydown', 'touchend'].forEach((ev) => addEventListener(ev, unlock, { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else ctx.resume();
});

/* ---------------- building blocks ---------------- */
function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone({ f = 440, f2 = null, type = 'sine', a = 0.004, d = 0.08, peak = 0.1, at = 0, dest = master }) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  env(g, t, a, peak, d);
  o.connect(g).connect(dest);
  o.start(t); o.stop(t + a + d + 0.05);
}
function noise({ type = 'bandpass', f = 1000, f2 = null, q = 1, a = 0.01, d = 0.2, peak = 0.1, at = 0, dest = master }) {
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const flt = ctx.createBiquadFilter(); flt.type = type; flt.Q.value = q;
  flt.frequency.setValueAtTime(f, t);
  if (f2) flt.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  const g = ctx.createGain();
  env(g, t, a, peak, d);
  s.connect(flt).connect(g).connect(dest);
  s.start(t, Math.random() * 0.5); s.stop(t + a + d + 0.05);
}

/* ---------------- steady sounds: supply hum, bubbling bed, pouring ---------------- */
function startLoops() {
  // hum: a low transformer note, barely there
  hum = ctx.createGain(); hum.gain.value = 0;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
  [[100, 1], [200, 0.35], [300, 0.12]].forEach(([f, a]) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = f; g.gain.value = a;
    o.connect(g).connect(lp); o.start();
  });
  lp.connect(hum).connect(master);
  // a soft fizz under the bubble pops
  bed = ctx.createGain(); bed.gain.value = 0;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.8;
  s.connect(bp).connect(bed).connect(master); s.start();
  // pouring water: filtered noise with a slow wobble
  pourNoise = ctx.createGain(); pourNoise.gain.value = 0;
  const p = ctx.createBufferSource(); p.buffer = noiseBuf; p.loop = true;
  const pf = ctx.createBiquadFilter(); pf.type = 'bandpass'; pf.frequency.value = 900; pf.Q.value = 1.4;
  const lfo = ctx.createOscillator(), lg = ctx.createGain();
  lfo.frequency.value = 5.5; lg.gain.value = 260;
  lfo.connect(lg).connect(pf.frequency); lfo.start();
  p.connect(pf).connect(pourNoise).connect(master); p.start();
  // underwater ambience for the intro: low rumble with a slow swell, and a
  // muffled hiss above it
  sea = ctx.createGain(); sea.gain.value = 0;
  const rumble = ctx.createBufferSource(); rumble.buffer = noiseBuf; rumble.loop = true;
  const rl = ctx.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 260; rl.Q.value = 0.6;
  const swell = ctx.createGain(); swell.gain.value = 0.7;
  const sl = ctx.createOscillator(), sg = ctx.createGain();
  sl.frequency.value = 0.13; sg.gain.value = 0.3;
  sl.connect(sg).connect(swell.gain); sl.start();
  rumble.connect(rl).connect(swell).connect(sea); rumble.start();
  const hiss = ctx.createBufferSource(); hiss.buffer = noiseBuf; hiss.loop = true;
  const hb = ctx.createBiquadFilter(); hb.type = 'bandpass'; hb.frequency.value = 900; hb.Q.value = 0.5;
  const hg = ctx.createGain(); hg.gain.value = 0.08;
  hiss.connect(hb).connect(hg).connect(sea); hiss.start(0, 0.37);
  sea.connect(master);
  applyLive();
  applySea();
}
function applySea() {
  if (!ctx || !sea) return;
  sea.gain.setTargetAtTime(0.11 * seaLevel, ctx.currentTime, 0.6);
}
function applyLive() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const powered = live.active && live.V > 0.05;
  hum.gain.setTargetAtTime(powered ? 0.006 + 0.003 * Math.min(1, live.V / 6.5) : 0, t, 0.25);
  const k = live.active ? Math.min(1, live.I / 0.25) : 0;
  bed.gain.setTargetAtTime(0.0035 * Math.sqrt(k), t, 0.3);
}
// little rising pops, more of them at higher current
function scheduleBubbles() {
  if (!ctx || !on || ctx.state !== 'running' || !live.active) return;
  const rate = Math.min(26, (live.I / 0.14) * 7);   // pops per second; ~7 at 5.5 V
  if (rate < 0.3) return;
  const now = ctx.currentTime;
  if (nextBubble < now) nextBubble = now;
  while (nextBubble < now + 0.12) {
    const f = 500 + Math.random() * 900;
    tone({ f, f2: f * (1.6 + Math.random()), a: 0.003, d: 0.035 + Math.random() * 0.03, peak: 0.008 + Math.random() * 0.01, at: nextBubble - now });
    nextBubble += (-Math.log(1 - Math.random())) / rate;
  }
}

/* ---------------- one-shot sounds ---------------- */
const FX = {
  // knob detent
  tick() { tone({ f: 2100, f2: 1500, type: 'triangle', a: 0.002, d: 0.025, peak: 0.035 }); },
  // buttons and tabs
  click() {
    tone({ f: 900, f2: 600, type: 'sine', a: 0.003, d: 0.05, peak: 0.05 });
    noise({ type: 'highpass', f: 3000, a: 0.002, d: 0.02, peak: 0.015 });
  },
  // baking soda falling from the scoop
  sprinkle() {
    for (let i = 0; i < 7; i++) noise({ type: 'bandpass', f: 4000 + Math.random() * 3000, q: 3, a: 0.004, d: 0.05, peak: 0.02, at: i * 0.04 + Math.random() * 0.03 });
    noise({ type: 'bandpass', f: 2500, q: 0.7, a: 0.05, d: 0.35, peak: 0.012 });
  },
  splash() { noise({ type: 'bandpass', f: 700, f2: 300, q: 0.9, a: 0.02, d: 0.35, peak: 0.05 }); },
  pop(pitch = 1) { tone({ f: 520 * pitch, f2: 980 * pitch, a: 0.003, d: 0.07, peak: 0.06 }); },
  // intro
  whoosh(dur = 0.8) { noise({ type: 'bandpass', f: 300, f2: 2400, q: 0.8, a: dur * 0.6, d: dur * 0.4, peak: 0.06 }); },
  crackle(dur = 0.7) {
    const n = Math.round(dur * 55);
    for (let i = 0; i < n; i++) noise({ type: 'highpass', f: 2500 + Math.random() * 4000, a: 0.001, d: 0.008 + Math.random() * 0.02, peak: 0.02 + Math.random() * 0.03, at: Math.random() * dur });
  },
  zap() {
    tone({ f: 1800, f2: 120, type: 'sawtooth', a: 0.002, d: 0.16, peak: 0.05 });
    noise({ type: 'highpass', f: 1500, a: 0.002, d: 0.12, peak: 0.08 });
  },
  boom() {
    tone({ f: 70, f2: 34, a: 0.01, d: 0.9, peak: 0.22 });
    noise({ type: 'lowpass', f: 400, f2: 90, a: 0.01, d: 0.6, peak: 0.08 });
  },
  // the intro's tap ripple
  blip() { tone({ f: 380, f2: 760, a: 0.004, d: 0.12, peak: 0.03 }); },
  // the charge building before the strike
  charge(dur = 1.1) {
    noise({ type: 'bandpass', f: 400, f2: 3200, q: 2.5, a: dur * 0.9, d: dur * 0.1, peak: 0.025 });
    tone({ f: 90, f2: 180, type: 'sawtooth', a: dur * 0.9, d: dur * 0.1, peak: 0.012 });
  },
  // one short electric crackle for the strike
  strike() {
    FX.crackle(0.35);
    tone({ f: 1600, f2: 140, type: 'sawtooth', a: 0.002, d: 0.14, peak: 0.035 });
    noise({ type: 'highpass', f: 1800, a: 0.002, d: 0.1, peak: 0.06 });
  },
  // a burst of bubbles that thins out
  bubbles(dur = 2.4) {
    const n = Math.round(dur * 16);
    for (let i = 0; i < n; i++) {
      const at = Math.pow(Math.random(), 1.8) * dur, f = 420 + Math.random() * 900;
      tone({ f, f2: f * (1.5 + Math.random()), a: 0.003, d: 0.04 + Math.random() * 0.04, peak: (0.02 + Math.random() * 0.02) * (1 - at / dur), at });
    }
  },
};

/* ---------------- public API ---------------- */
export const sound = {
  get on() { return on; },
  setOn(v) {
    on = !!v; writePref();
    if (master) master.gain.setTargetAtTime(on ? LEVEL : 0, ctx.currentTime, 0.05);
    listeners.forEach((fn) => fn(on));
  },
  onChange(fn) { listeners.add(fn); },
  play(name, ...args) {
    if (!ctx || !on || ctx.state !== 'running' || !FX[name]) return;
    FX[name](...args);
  },
  // the scene calls this every frame: supply voltage, cell current, whether the scene is shown
  live(V, I, active = true) {
    if (live.V === V && live.I === I && live.active === active) return;
    live.V = V; live.I = I; live.active = active;
    applyLive();
  },
  // underwater ambience level, 0..1 (the intro)
  ambience(level) {
    seaLevel = level;
    applySea();
  },
  pouring(v) {
    if (!ctx) return;
    pourNoise.gain.setTargetAtTime(v ? 0.035 : 0, ctx.currentTime, v ? 0.08 : 0.15);
  },
  get ready() { return !!ctx; },
};

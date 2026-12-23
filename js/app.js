// Page entry: tabs, data + model fit, live readout, tooltip/popup UI, 3D scene.
import { PARTS } from './content/parts.js';
import { loadTrials } from './data.js';
import * as State from './state.js';
import { sound } from './sound.js';
import { createIntro } from './intro.js';
import {
  setTrials, measuredAt, testedRange, soda, isOriginalSetup, startSodaG,
  START_ML, START_SPACING_MM, improvedVoltageFor, improvedOp,
} from './physics.js';
import { output, limitMax } from './supply.js';
import { SPACING_MM } from './lab/dials.js';

const M = window.H2Model;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// first visit: the intro (bubbles) plays over everything; the lab is built under it
// (buildLab) and draws its first frame just before the bubble pops (revealLab)
const intro = createIntro({ prepare: buildLab, reveal: revealLab });
const introPlaying = () => !!intro && !intro.done;

/* ---------------- tabs ---------------- */
// #experiment, #findings, or #findings/<section> for a part of the write-up
let scene = null;
let trial = null;
let learnOpen = false;   // the Learn more panel
let lastI = 0, lastV = 0; // what the supply delivers now, for the sound
let findingsMod = null;
function showView(hash) {
  let [name, section] = hash.split('/');
  if (name !== 'findings') name = 'experiment';
  if (section === 'methods') section = 'setup';   // the section's old name, for old links
  const changed = document.body.dataset.view !== name;
  document.body.dataset.view = name;
  $('#experiment').hidden = name !== 'experiment';
  $('#findings').hidden = name !== 'findings';
  $$('[data-tab]').forEach((a) => {
    if (a.dataset.tab === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (scene) name === 'experiment' ? scene.resume() : scene.pause();
  if (name !== 'experiment') closeLearn(false);
  syncSound();
  if (name === 'findings') {
    if (!findingsMod) findingsMod = import('./findings/findings.js').then((m) => { m.initFindings(); return m; });
    const target = section && document.getElementById(section);
    if (target) requestAnimationFrame(() => target.scrollIntoView({ behavior: changed ? 'auto' : 'smooth', block: 'start' }));
    else if (changed) scrollTo(0, 0);
  }
}
addEventListener('hashchange', () => showView(location.hash.slice(1)));
// links inside the write-up scroll even when the hash is already the same
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-goto]');
  if (!a) return;
  e.preventDefault();
  history.replaceState(null, '', `#findings/${a.dataset.goto}`);
  showView(`findings/${a.dataset.goto}`);
});
showView(location.hash.slice(1));

// Clicking the 3D scene moves the browser's Tab starting point to the canvas,
// which comes after the header, so the next Tab skipped the header and went to
// the readout. When the click leaves nothing focused, move the starting point
// back to the top of the page (an empty spot just before the brand link).
const focusStart = $('[data-focus-start]');
$('[data-canvas]').addEventListener('pointerup', () => {
  const a = document.activeElement;
  if (a && a !== document.body) return;
  focusStart.focus({ preventScroll: true });
  focusStart.blur();
});

/* ---------------- sound ---------------- */
// hum and bubbling follow the supply, only while the 3D scene is on screen
// (and not during the intro, which has its own sound)
function syncSound() {
  const on = document.body.dataset.view === 'experiment' && !!scene && !introPlaying();
  sound.live(lastV, lastI, on);
}
function initSound() {
  const btn = $('[data-sound]');
  const show = (v) => {
    btn.setAttribute('aria-pressed', String(v));
    btn.title = v ? 'Sound on' : 'Sound off';
  };
  show(sound.on);
  sound.onChange(show);
  btn.addEventListener('click', () => sound.setOn(!sound.on));
  // soft clicks for buttons and tabs
  document.addEventListener('click', (e) => {
    if (e.target.closest('.btn, .sbtn, .chip-btn, .tab, .learn-nav button, .learn-tab, .popup-more, .link-btn, .popup-close, .icon-btn')) sound.play('click');
  });
}

/* ---------------- readout ---------------- */
const ONSET_V = 3.1;   // apparent onset from the linear fit of current vs voltage
function fmt(x, d) { return Number.isFinite(x) ? x.toFixed(d) : '–'; }
function setR(k, t) { $$(`[data-r="${k}"]`).forEach((el) => { el.textContent = t; }); }
function setS(k, t) { $$(`[data-s="${k}"]`).forEach((el) => { el.textContent = t; }); }
function updateReadout() {
  if (!M.fitted.fitted) return;
  const s = State.get();
  const r = output(s);
  const V = r.V;   // the voltage the supply delivers: below the setting when it limits the current
  const flowing = r.I > 1e-4;
  // my measured efficiencies only apply to the conditions I measured
  const asRun = isOriginalSetup(s) && !r.cc && !s.off;
  const [lo, hi] = testedRange();
  setR('V', fmt(r.V, 2));
  setR('I', fmt(r.I, 3));
  setR('rate', fmt(r.ratePerMin, 2));
  setR('vol100', fmt(r.vol60, 2));
  setR('volFE', fmt(r.vol60Measured, 2));
  setR('fe', fmt(r.fe * 100, 1));
  const tested = measuredAt(V);
  setR('feLabel', !asRun ? 'assumed' : tested ? 'measured' : V >= lo && V <= hi ? 'interpolated' : 'assumed');
  setR('veff', flowing ? fmt(r.voltEff * 100, 1) : '–');
  setR('e100', flowing ? fmt(r.kWhPerKg, 0) : '–');
  setR('e90', flowing ? fmt(r.kWhPerKg / M.MARGINAL_FE, 0) : '–');

  let note;
  if (V < 3.0) note = `Below the ~${ONSET_V} V onset: almost no current, so no bubbles.`;
  else if (V < lo) note = 'Above onset but below my tested range: the model’s estimate.';
  else if (tested) note = `I tested ${fmt(V, 1)} V: ${tested.n} trials, mean efficiency ${fmt(tested.fe * 100, 1)}%.`;
  else note = `Between my tested voltages (${fmt(lo, 1)}–${fmt(hi, 1)} V, every 0.5 V).`;
  if (!isOriginalSetup(s)) note = 'Setup changed from my runs: the current is the model’s, and the efficiency is assumed to be my measured value at this voltage.';
  if (r.cc) note = `Current limit ${fmt(r.limitA, 3)} A: the supply lowers its output to ${fmt(V, 2)} V to hold the current there (C.C).`;
  if (s.off) note = 'The supply is off. Turn it on with its green switch.';
  setR('note', note);
  updateLimit(s, r);

  // setup values
  const k = soda(s);
  setS('level', fmt(s.levelMl, 0));
  setS('soda', fmt(k.g, 1));
  setS('conc', fmt(k.c, 3));
  setS('spacing', fmt(s.spacingMm, 0));
  $('[data-setup-reset]').hidden = isOriginalSetup(s) && s.spilledMl === 0 && s.limitA >= limitMax && !s.off;
  lastI = r.I;
  lastV = V;
  syncSound();
  if (s.mode === 'improved') updateCompare(s, r);

  // the scale is the voltage setting (the dials), which the supply delivers in C.V
  const sl = $('[data-vscale]');
  sl.style.setProperty('--v', String(s.V / State.V_MAX));
  sl.setAttribute('aria-valuenow', fmt(s.V, 2));
  sl.setAttribute('aria-valuetext', r.cc || s.off
    ? `set to ${fmt(s.V, 2)} volts, delivering ${fmt(V, 2)} volts and ${fmt(r.I, 3)} amps`
    : `${fmt(V, 2)} volts, ${fmt(r.I, 3)} amps`);
  return r;
}

/* ---------------- improved setup: comparison and 1 s current log ---------------- */
// The fair comparison leads: both cells passing the current my setup passes
// now, so the same hydrogen per second, and the voltage and energy per kg
// each one needs. The same-voltage numbers follow as a secondary line.
function setC(k, t) { $$(`[data-c="${k}"]`).forEach((el) => { el.textContent = t; }); }
function updateCompare(s, imp) {
  const mine = output({ ...s, mode: 'mine' });
  const on = mine.I > 1e-4, onI = imp.I > 1e-4;
  const Vs = on ? improvedVoltageFor(mine.I) : null;
  const at = Vs ? improvedOp(Vs) : null;            // the improved cell at my current
  const e0 = on ? mine.kWhPerKg / mine.fe : NaN, e1 = at ? at.kWhPerKg / at.fe : NaN;
  setC('I', fmt(mine.I, 3));
  setC('V0', on ? fmt(mine.V, 2) : '–'); setC('V1', Vs ? fmt(Vs, 2) : '–');
  setC('e0', fmt(e0, 0)); setC('e1', fmt(e1, 0));
  setC('fe0', fmt(mine.fe * 100, 1));
  const same = $('[data-c="same"]');
  if (Vs) {
    same.innerHTML = `Same current, so the same hydrogen per second. The improved cell needs <b>${fmt(mine.V - Vs, 2)} V less</b>, so it uses about <b>${fmt((1 - e1 / e0) * 100, 0)}% less energy</b> per kg of hydrogen.`;
  } else {
    same.textContent = 'Below about 3 V neither cell passes much current.';
  }
  const volt = $('[data-c="volt"]');
  volt.innerHTML = onI
    ? `At the same ${fmt(s.V, 2)} V, the improved cell passes <b>${fmt(imp.I, imp.I < 10 ? 2 : 1)} A</b> instead of ${fmt(mine.I, 3)} A and makes <b>${fmt(imp.ratePerMin, 1)} mL</b> of H<sub>2</sub> a minute instead of ${fmt(mine.ratePerMin, 2)}.`
    : '';
  volt.hidden = !onI;
  // details behind More: both cells at the same voltage
  setC('V', fmt(s.V, 2));
  setC('R0', fmt(mine.R, 1)); setC('R1', fmt(imp.R, 2));
  setC('run0', fmt(mine.vol60Measured, 2)); setC('run1', fmt(imp.volRunExpected, 1));
  if (!trialLog) pushIdleLog(imp.I, false);
}
// The sparkline: while idle it logs the model current once a second; during an
// improved run it shows that run's log (the current creeps up as the cell warms).
const idleLog = [];
let trialLog = null;
function pushIdleLog(I, tick) {
  if (tick) { idleLog.push(I); if (idleLog.length > 60) idleLog.splice(0, 1); }
  else if (idleLog.length) idleLog[idleLog.length - 1] = I;
  else idleLog.push(I);
  drawSpark(idleLog, 60, 'last 60 s');
}
function drawSpark(data, span, label) {
  const svg = $('[data-spark]');
  if (!svg || !data.length) return;
  const W = 240, H = 46, pad = 5;
  let lo = Math.min(...data), hi = Math.max(...data);
  const minSpan = Math.max(1e-6, hi * 0.002);
  if (hi - lo < minSpan) { const m = (hi + lo) / 2; lo = m - minSpan; hi = m + minSpan; }
  const x = (i) => (span <= 1 ? 0 : (i / (span - 1)) * W);
  const y = (val) => H - pad - ((val - lo) / (hi - lo)) * (H - 2 * pad);
  let d = '';
  data.forEach((val, i) => { d += `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(val).toFixed(1)}`; });
  const end = x(data.length - 1).toFixed(1);
  svg.querySelector('.spark-line').setAttribute('d', d);
  svg.querySelector('.spark-area').setAttribute('d', `${d}L${end} ${H}L0 ${H}Z`);
  setC('sparkI', fmt(data[data.length - 1], 3));
  setC('sparkSpan', label);
}
setInterval(() => {
  if (State.get().mode !== 'improved' || trialLog || document.hidden) return;
  pushIdleLog(output(State.get()).I, true);
}, 1000);

function idleHintFor(mode) {
  return mode === 'improved' ? 'Predicted, not measured. Turn a V knob or run a 3 min trial' : IDLE_HINT;
}
function initMode() {
  const btns = $$('[data-mode-btn]');
  const hint = $('[data-hint]');
  const show = (mode) => {
    document.body.dataset.mode = mode;
    btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modeBtn === mode)));
    $('[data-cmp]').hidden = mode !== 'improved';
    const tp = document.body.dataset.trial;
    if (tp !== 'running' && tp !== 'refill') hint.textContent = idleHintFor(mode);
  };
  btns.forEach((b) => b.addEventListener('click', () => {
    const mode = b.dataset.modeBtn;
    if (mode === State.get().mode) return;
    if (State.locked()) { ui.toast('Settings stay fixed while a trial runs'); return; }
    if (scene && scene.busy()) { ui.toast('One moment, still moving things'); return; }
    if (trial) trial.clear();
    ui.closePopup();
    idleLog.length = 0;
    trialLog = null;
    State.set({ mode }, 'mode');
    ui.say(mode === 'improved' ? 'Showing the improved setup. Everything here is predicted, not measured.' : 'Showing my setup.');
  }));
  State.subscribe((st) => show(st.mode));
  show(State.get().mode);
}

// The small scale in the readout: shows where you are against the tested range.
// It is also a keyboard and touch way to set the voltage.
function initScale() {
  const sl = $('[data-vscale]');
  const [lo, hi] = testedRange();
  sl.style.setProperty('--lo', String(lo / State.V_MAX));
  sl.style.setProperty('--hi', String(hi / State.V_MAX));
  sl.style.setProperty('--onset', String(ONSET_V / State.V_MAX));
  $('.vscale-tested-label', sl).textContent = `tested ${fmt(lo, 1)}–${fmt(hi, 1)} V`;
  sl.addEventListener('keydown', (e) => {
    const V = State.get().V;
    const by = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05, PageUp: 0.5, PageDown: -0.5 }[e.key];
    let next = null;
    if (by != null) next = V + by;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = State.V_MAX;
    if (next == null) return;
    e.preventDefault();
    State.set({ V: next }, 'scale');
  });
  const track = $('.vscale-track', sl);
  let dragId = null;
  const fromX = (x) => {
    const b = track.getBoundingClientRect();
    const v = ((x - b.left) / b.width) * State.V_MAX;
    State.set({ V: Math.round(v / 0.05) * 0.05 }, 'scale');
  };
  sl.addEventListener('pointerdown', (e) => {
    dragId = e.pointerId;
    sl.setPointerCapture(e.pointerId);
    fromX(e.clientX);
  });
  sl.addEventListener('pointermove', (e) => { if (e.pointerId === dragId) fromX(e.clientX); });
  const end = (e) => { if (e.pointerId === dragId) dragId = null; };
  sl.addEventListener('pointerup', end);
  sl.addEventListener('pointercancel', end);
}

/* ---------------- the supply's current limit (also the A dials in the scene) ---------------- */
// A log scale from 10 mA to the supply's 10 A, so small limits are easy to set.
const LIMIT_LOG = [-2, Math.log10(limitMax)];
function initLimit() {
  const input = $('[data-limit-input]');
  input.min = String(LIMIT_LOG[0]);
  input.max = String(LIMIT_LOG[1]);
  input.addEventListener('input', () => {
    const a = Math.round(10 ** Number(input.value) * 1000) / 1000;
    if (State.set({ limitA: a }, 'limit') === false) updateLimit(State.get(), output(State.get()));
  });
}
function updateLimit(s, r) {
  const input = $('[data-limit-input]');
  const a = s.limitA ?? limitMax;
  if (document.activeElement !== input) input.value = String(Math.log10(Math.max(0.01, a)));
  input.setAttribute('aria-valuetext', `${fmt(a, 3)} amperes${r.cc ? ', limiting the current' : ''}`);
  $('[data-limit-val]').textContent = a >= 1 ? fmt(a, 2) : fmt(a, 3);
  const mode = $('[data-supply-mode]');
  mode.textContent = s.off ? 'Power off' : r.cc ? 'C.C · current limited' : 'C.V · constant voltage';
  mode.dataset.mode = s.off ? 'off' : r.cc ? 'cc' : 'cv';
}

/* ---------------- setup buttons (same actions as the 3D objects) ---------------- */
function initSetup() {
  const box = $('[data-setup]');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'pour' || act === 'soda') {
      if (!scene) return;
      if (State.locked()) { ui.toast('Settings stay fixed while a trial runs'); return; }
      if (act === 'pour') scene.pour(100); else scene.addSoda();
    } else {
      if (State.get().mode === 'improved') { ui.toast('The improved setup is fixed. Switch to “My setup” to move the rods.'); return; }
      const s = State.get().spacingMm + (act === 'apart' ? 2 : -2);
      State.set({ spacingMm: Math.min(SPACING_MM[1], Math.max(SPACING_MM[0], s)) }, 'button');
    }
  });
  $('[data-setup-reset]').addEventListener('click', () => {
    if (scene && scene.busy()) { ui.toast('One moment, still pouring'); return; }
    const ok = State.set({ levelMl: START_ML, sodaG: startSodaG(), spacingMm: START_SPACING_MM, spilledMl: 0, limitA: limitMax, off: false }, 'reset');
    if (ok !== false && scene) scene.resetSetup();
  });
}

/* ---------------- tooltip + popup ---------------- */
const tt = $('[data-tooltip]');
const pop = $('[data-popup]');
const ui = {
  // The part of the canvas the page leaves free: below the nav, above the
  // control bar and, on wider screens, left of the readout card. On phones the
  // readout sits above the bar and the Learn more tab just under the nav.
  sceneFrame(w, h) {
    const nav = $('.topnav').getBoundingClientRect().bottom;
    const bar = $('[data-controlbar]').getBoundingClientRect().top;
    const ro = $('[data-readout]').getBoundingClientRect();
    const tab = $('[data-learn-open]').getBoundingClientRect();
    // docked at the right on wider screens; on phones it spans the width above the bar
    // (and in the improved setup it can reach past the middle of the screen)
    const side = ro.left > w * 0.4;
    const top = side ? nav : Math.max(nav, tab.bottom + 6);
    const bottom = side ? bar - 8 : ro.top - 8;
    const right = side ? ro.left - 16 : w;
    // the trial and result cards centre over the scene, not the whole window
    $('#experiment').style.setProperty('--scene-cx', `${Math.round(right / 2)}px`);
    // while a trial runs, the timer card takes the top (or, on phones, the bottom) of that area
    const tc = $('[data-trialcard]');
    const c = tc.hidden ? null : tc.getBoundingClientRect();
    return { top, bottom, left: 0, right, card: c && { top: c.top, bottom: c.bottom } };
  },
  showTooltip(id, x, y) {
    id = partFor(id);
    const p = PARTS[id];
    tipId = id;
    if (p) ui.showTip(p.name, LIVE_LINES[id] ? LIVE_LINES[id]() : p.line, x, y);
  },
  // keep a live tooltip current while water pours or soda is added
  refreshTip() {
    if (!tt.classList.contains('is-on') || !LIVE_LINES[tipId]) return;
    const el = $('[data-tt-line]', tt), line = LIVE_LINES[tipId]();
    if (el.textContent !== line) el.textContent = line;
  },
  showTip(name, line, x, y) {
    $('[data-tt-name]', tt).textContent = name;
    $('[data-tt-line]', tt).textContent = line;
    tt.hidden = false;
    const w = tt.offsetWidth, h = tt.offsetHeight;
    let left = x + 16, top = y + 18;
    if (left + w > innerWidth - 12) left = x - w - 16;
    if (top + h > innerHeight - 90) top = y - h - 14;
    tt.style.left = `${left}px`;
    tt.style.top = `${top}px`;
    requestAnimationFrame(() => tt.classList.add('is-on'));
  },
  hideTooltip() {
    tipId = null;
    tt.classList.remove('is-on');
  },
  openPopup(id, x, y) {
    id = partFor(id);
    const p = PARTS[id];
    if (!p) return;
    $('[data-popup-kicker]', pop).textContent = p.kicker;
    $('[data-popup-title]', pop).innerHTML = p.name.replace(/₂/g, '<sub>2</sub>');
    $('[data-popup-body]', pop).innerHTML = p.body;
    pop.hidden = false;
    pop.classList.remove('is-on');
    const w = pop.offsetWidth, h = pop.offsetHeight;
    // open on the opposite half of the screen so the part stays visible
    const readout = $('[data-readout]').getBoundingClientRect();
    let left, top;
    if (x < innerWidth / 2) {
      left = innerWidth - w - 24;
      top = readout.bottom + 14;
    } else {
      left = 24;
      top = 84;
    }
    top = Math.max(76, Math.min(top, innerHeight - h - 90));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    requestAnimationFrame(() => pop.classList.add('is-on'));
    lastPart = id;
    $('[data-popup-learn]', pop).hidden = !p.learn;
    sound.play('click');
  },
  onKnobStep() { sound.play('tick'); },
  sfx(name) { sound.play(name); },
  pouring(v) { sound.pouring(v); },
  // short message above the control bar
  toast(text, ms = 2600) {
    const el = $('[data-toast]');
    el.textContent = text;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), ms);
  },
  // read out to screen readers only
  say(text) {
    const el = $('[data-say]');
    el.textContent = '';
    requestAnimationFrame(() => { el.textContent = text; });
  },
  closePopup() {
    if (pop.hidden) return;
    pop.classList.remove('is-on');
    setTimeout(() => { if (!pop.classList.contains('is-on')) pop.hidden = true; }, 300);
    if (scene) scene.picker?.clearSelection();
  },
};
// in the improved setup the shared beaker opens its KOH text
function partFor(id) {
  return State.get().mode === 'improved' && id === 'beaker' ? 'beakerKOH' : id;
}
const NOT_IN_IMPROVED = 'Not used in the improved setup. Switch to “My setup” to use it.';
// tooltips that show the current setup
const LIVE_LINES = {
  waterBeaker: () => {
    const s = State.get();
    if (s.mode === 'improved') return NOT_IN_IMPROVED;
    return s.levelMl >= 1000 ? 'The cell is at its 1000 mL mark.' : `100 mL of water. Click to pour it into the cell (${fmt(s.levelMl, 0)} mL now).`;
  },
  bag: () => {
    if (State.get().mode === 'improved') return NOT_IN_IMPROVED;
    const s = State.get(), k = soda(s);
    return `${fmt(k.g, 1)} g in ${fmt(s.levelMl, 0)} mL, ${fmt(k.c, 3)} mol/L. Click to add 1 g.`;
  },
  beaker: () => `${fmt(State.get().levelMl, 0)} mL of baking soda solution, the electrolyte.`,
  anode: () => `Oxygen forms here. Drag sideways to change the spacing (${fmt(State.get().spacingMm, 0)} mm).`,
  tubeO2: () => `Catches the oxygen. Drag sideways to move the rod (${fmt(State.get().spacingMm, 0)} mm apart).`,
};
let tipId = null;
setInterval(() => ui.refreshTip(), 200);
const IDLE_HINT = 'Turn a V knob, pour water, add baking soda or slide the red-clip rod';
let lastPart = null; // the Learn more panel opens at this part's topic
let toastTimer = 0;
$('[data-popup-close]').addEventListener('click', () => ui.closePopup());
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!pop.hidden && pop.classList.contains('is-on')) ui.closePopup();
  else if (learnOpen) closeLearn();
});

/* ---------------- Learn more panel ---------------- */
const learn = $('[data-learn]');
const learnBody = $('[data-learn-body]');
const learnTab = $('[data-learn-open]');
let focusTimer = 0;
function goTopic(topic, smooth = true) {
  const el = $(`[data-topic="${topic}"]`, learnBody);
  if (!el) return;
  learnBody.scrollTo({ top: el.offsetTop - 4, behavior: smooth ? 'smooth' : 'auto' });
  $$('.topic', learnBody).forEach((t) => t.classList.toggle('is-focus', t === el));
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => el.classList.remove('is-focus'), 2200);
  markTopic(topic);
}
function markTopic(topic) {
  $$('[data-learn-go]', learn).forEach((b) => b.setAttribute('aria-current', String(b.dataset.learnGo === topic)));
}
// With the panel open, the control bar sits in the space to its left (css);
// if the bar is too wide for that space, or for the window, its hint text goes.
const bar = $('[data-controlbar]');
function fitBar() {
  bar.classList.remove('is-tight');
  if (innerWidth <= 760) return;
  const room = learnOpen ? innerWidth - learn.offsetWidth - 10 - 2 * 16 : innerWidth - 2 * 16;
  if (bar.offsetWidth > room) bar.classList.add('is-tight');
}
addEventListener('resize', fitBar);
document.fonts?.ready.then(fitBar);
new MutationObserver(fitBar).observe($('[data-hint]'), { childList: true, characterData: true, subtree: true });
function openLearn(topic) {
  topic = topic || (lastPart && PARTS[lastPart] && PARTS[lastPart].learn) || 'reactions';
  ui.closePopup();
  const wasOpen = learnOpen;
  learnOpen = true;
  learn.inert = false;
  learn.classList.add('is-open');
  document.body.classList.add('learn-open');
  learnTab.setAttribute('aria-expanded', 'true');
  fitBar();
  goTopic(topic, wasOpen);
  $('#learn-title').focus({ preventScroll: true });
}
function closeLearn(returnFocus = true) {
  if (!learnOpen) return;
  learnOpen = false;
  learn.classList.remove('is-open');
  learn.inert = true;
  document.body.classList.remove('learn-open');
  learnTab.setAttribute('aria-expanded', 'false');
  fitBar();
  if (returnFocus) learnTab.focus({ preventScroll: true });
}
learnTab.addEventListener('click', () => openLearn());
$('[data-learn-close]').addEventListener('click', () => closeLearn());
$('[data-popup-learn]').addEventListener('click', () => openLearn(lastPart && PARTS[lastPart].learn));
$$('[data-learn-go]', learn).forEach((b) => b.addEventListener('click', () => goTopic(b.dataset.learnGo)));
learn.addEventListener('click', (e) => { if (e.target.closest('a[href^="#"]')) closeLearn(false); });
// keep the topic chips in step with scrolling
learnBody.addEventListener('scroll', () => {
  let cur = null;
  for (const t of $$('.topic', learnBody)) if (t.offsetTop - 40 <= learnBody.scrollTop) cur = t.dataset.topic;
  if (learnBody.scrollTop + learnBody.clientHeight >= learnBody.scrollHeight - 4) cur = 'safety';
  markTopic(cur || 'reactions');
}, { passive: true });

/* ---------------- boot ---------------- */
function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

// The page (data, model fit, cards, controls) starts at once; the 3D lab right
// after it, or, under the intro, once its first screen has drawn.
async function boot() {
  try {
    const trials = await loadTrials();
    M.fit(trials);
    setTrials(trials);
  } catch (err) {
    console.warn('Data did not load; using model defaults.', err);
  }
  State.set({ sodaG: startSodaG() }, 'system');
  initSound();
  initScale();
  initMode();
  initSetup();
  initLimit();
  const more = $('[data-readout-more]');
  more.addEventListener('click', () => {
    const open = $('[data-readout]').classList.toggle('is-open');
    more.setAttribute('aria-expanded', String(open));
    more.textContent = open ? 'Less' : 'More';
  });
  updateReadout();
  State.subscribe(updateReadout);
}
const booted = boot();

let labBuilt = null;
function buildLab() {
  if (!labBuilt) labBuilt = booted.then(makeLab);
  return labBuilt;
}

async function makeLab() {
  if (!webglOK()) {
    $('[data-fallback]').hidden = false;
    $('[data-trial-run]').hidden = true;
    return null;
  }
  const { createExperimentScene } = await import('./lab/index.js');
  // under the intro the scene draws nothing until revealLab
  const held = introPlaying();
  scene = createExperimentScene($('[data-canvas]'), ui, { held });
  initDragFade();
  $('[data-reset-view]').addEventListener('click', () => { ui.closePopup(); scene.resetView(); });
  if (document.body.dataset.view !== 'experiment') scene.pause();
  syncSound();

  // 60 s trial
  const { createTrial } = await import('./trial.js');
  const hint = $('[data-hint]');
  trial = createTrial({
    scene, ui,
    onPhase(p) {
      const mode = State.get().mode, live = p === 'running' || p === 'refill';
      hint.textContent = live ? 'Gas collects at the top of each tube' : idleHintFor(mode);
      if (live) ui.closePopup();
      if (live && mode === 'improved' && !trialLog) {
        trialLog = [];
        drawSpark([output(State.get()).I], 181, 'this run');
      }
      if (p === 'idle') trialLog = null;
    },
    onLog(log, span) { trialLog = log; drawSpark(log, span + 1, 'this run'); },
  });
  State.onBlocked(() => ui.toast('Settings stay fixed while a trial runs'));
  window.__trial = trial;

  window.__scene = scene; // handy for checking things from the console
  window.__state = State;
  if (held) await scene.warm();
  return scene;
}

// The intro hands over. With focus (the film's H₂ bubble on screen) the lab's
// first frame is that bubble and the camera pulls back to the lab view; ui
// resolves when the cards should come in, near the end of that move. Without
// it (Skip intro, a missed cue) the lab view shows at once. Resolves once the
// first frame is on screen. Sound turned on in the reef stays on.
async function revealLab({ sound: soundOn = false, instant = false, focus = null } = {}) {
  const s = await buildLab();
  if (soundOn) sound.setOn(true);
  let ui = null;
  if (s) {
    if (document.body.dataset.view === 'experiment') {
      ui = new Promise((resolve) => s.arrive({ focus: instant ? null : focus, onUI: resolve }));
    }
    s.hold(false);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }
  syncSound();
  return { ui };
}
if (intro) intro.onDone(syncSound);
else buildLab();

// While the scene is dragged, the bars and cards fade out so the whole model
// shows, and fade back when it is let go. Web Animations sit on top of each
// element's own opacity (a hidden card stays hidden) and can turn around
// mid-fade.
function initDragFade() {
  const els = $$('.topnav, [data-readout], [data-controlbar], [data-learn-open], [data-trialcard], .tube-labels, .gas-badges, [data-popup], [data-result]');
  let anims = null;
  scene.stage.onDrag((on) => {
    if (on) {
      if (anims) { anims.forEach((a) => { a.playbackRate = 1; a.play(); }); return; }
      anims = els.map((el) => el.animate([{ opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'both' }));
      const mine = anims;
      mine[0].onfinish = () => {
        if (anims !== mine || mine[0].playbackRate > 0) return;
        mine.forEach((a) => a.cancel());
        anims = null;
      };
    } else if (anims) {
      anims.forEach((a) => { a.playbackRate = -0.55; a.play(); });   // back in about 0.3 s
    }
  });
}


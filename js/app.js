// Page entry: tabs, data + model fit, live readout, tooltip/popup UI, 3D scene.
import { PARTS } from './content/parts.js';
import { loadTrials } from './data.js';
import * as State from './state.js';
import { setTrials, opFromState, measuredAt, testedRange } from './physics.js';

const M = window.H2Model;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------------- tabs ---------------- */
// #experiment, #findings, or #findings/<section> for a part of the write-up
let scene = null;
let trial = null;
let findingsMod = null;
function showView(hash) {
  let [name, section] = hash.split('/');
  if (name !== 'findings') name = 'experiment';
  const changed = document.body.dataset.view !== name;
  document.body.dataset.view = name;
  $('#experiment').hidden = name !== 'experiment';
  $('#findings').hidden = name !== 'findings';
  $$('[data-tab]').forEach((a) => {
    if (a.dataset.tab === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (scene) name === 'experiment' ? scene.resume() : scene.pause();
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

/* ---------------- readout ---------------- */
const ONSET_V = 3.1;   // apparent onset from the linear fit of current vs voltage
function fmt(x, d) { return Number.isFinite(x) ? x.toFixed(d) : '–'; }
function setR(k, t) { $$(`[data-r="${k}"]`).forEach((el) => { el.textContent = t; }); }
function updateReadout() {
  if (!M.fitted.fitted) return;
  const V = State.get().V;
  const r = opFromState(State.get());
  const flowing = r.I > 1e-4;
  const [lo, hi] = testedRange();
  setR('V', fmt(r.V, 2));
  setR('I', fmt(r.I, 3));
  setR('rate', fmt(r.ratePerMin, 2));
  setR('vol100', fmt(r.vol60, 2));
  setR('volFE', fmt(r.vol60Measured, 2));
  setR('fe', fmt(r.fe * 100, 1));
  const tested = measuredAt(V);
  setR('feLabel', tested ? 'measured' : V >= lo && V <= hi ? 'interpolated' : 'assumed');
  setR('veff', flowing ? fmt(r.voltEff * 100, 1) : '–');
  setR('e100', flowing ? fmt(r.kWhPerKg, 0) : '–');
  setR('e90', flowing ? fmt(r.kWhPerKg / M.MARGINAL_FE, 0) : '–');

  let note;
  if (V < 3.0) note = `Below the ~${ONSET_V} V onset: almost no current, so no bubbles.`;
  else if (V < lo) note = 'Above onset but below my tested range: the model’s estimate.';
  else if (tested) note = `I tested ${fmt(V, 1)} V: ${tested.n} trials, mean efficiency ${fmt(tested.fe * 100, 1)}%.`;
  else note = `Between my tested voltages (${fmt(lo, 1)}–${fmt(hi, 1)} V, every 0.5 V).`;
  setR('note', note);

  const sl = $('[data-vscale]');
  sl.style.setProperty('--v', String(V / State.V_MAX));
  sl.setAttribute('aria-valuenow', fmt(V, 2));
  sl.setAttribute('aria-valuetext', `${fmt(V, 2)} volts, ${fmt(r.I, 3)} amps`);
  return r;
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

/* ---------------- tooltip + popup ---------------- */
const tt = $('[data-tooltip]');
const pop = $('[data-popup]');
const ui = {
  // the part of the canvas not covered by the nav, readout (phones) and control bar
  sceneFrame(w, h) {
    const nav = $('.topnav').getBoundingClientRect().bottom;
    const bar = $('[data-controlbar]').getBoundingClientRect().top;
    const ro = $('[data-readout]').getBoundingClientRect();
    const bottom = ro.top > h / 2 ? ro.top - 8 : bar - 8;
    return { top: nav, bottom };
  },
  showTooltip(id, x, y) {
    const p = PARTS[id];
    if (p) ui.showTip(p.name, p.line, x, y);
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
    tt.classList.remove('is-on');
  },
  openPopup(id, x, y) {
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
  },
  onKnobStep() {},   // soft click sound arrives with stage 6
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
let lastPart = null; // the side panel (stage 6) scrolls to this part's topic
let toastTimer = 0;
$('[data-popup-close]').addEventListener('click', () => ui.closePopup());
addEventListener('keydown', (e) => { if (e.key === 'Escape') ui.closePopup(); });

/* ---------------- boot ---------------- */
function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

async function boot() {
  try {
    const trials = await loadTrials();
    M.fit(trials);
    setTrials(trials);
  } catch (err) {
    console.warn('Data did not load; using model defaults.', err);
  }
  initScale();
  const more = $('[data-readout-more]');
  more.addEventListener('click', () => {
    const open = $('[data-readout]').classList.toggle('is-open');
    more.setAttribute('aria-expanded', String(open));
    more.textContent = open ? 'Less' : 'More';
  });
  updateReadout();
  State.subscribe(updateReadout);

  if (!webglOK()) {
    $('[data-fallback]').hidden = false;
    $('[data-trial-run]').hidden = true;
    return;
  }
  const { createExperimentScene } = await import('./scene/index.js');
  scene = createExperimentScene($('[data-canvas]'), ui);
  $('[data-reset-view]').addEventListener('click', () => { ui.closePopup(); scene.resetView(); });
  if (document.body.dataset.view !== 'experiment') scene.pause();

  // 60 s trial
  const { createTrial } = await import('./trial.js');
  const hint = $('[data-hint]');
  const idleHint = hint.textContent;
  trial = createTrial({
    scene, ui,
    onPhase(p) {
      hint.textContent = p === 'running' || p === 'refill' ? 'Gas collects at the top of each tube' : idleHint;
      if (p === 'running' || p === 'refill') ui.closePopup();
    },
  });
  State.onBlocked(() => ui.toast('Settings stay fixed while a trial runs'));
  window.__trial = trial;

  window.__scene = scene; // handy for checking things from the console
  window.__state = State;
}

boot();

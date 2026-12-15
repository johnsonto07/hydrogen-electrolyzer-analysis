// Page entry: tabs, data + model fit, live readout, tooltip/popup UI, 3D scene.
import { PARTS } from './content/parts.js';
import { loadTrials } from './data.js';

const M = window.H2Model;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------------- tabs ---------------- */
let scene = null;
function showView(name) {
  if (name !== 'findings') name = 'experiment';
  document.body.dataset.view = name;
  $('#experiment').hidden = name !== 'experiment';
  $('#findings').hidden = name !== 'findings';
  $$('[data-tab]').forEach((a) => {
    if (a.dataset.tab === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (scene) name === 'experiment' ? scene.resume() : scene.pause();
}
addEventListener('hashchange', () => showView(location.hash.slice(1)));
showView(location.hash.slice(1));

/* ---------------- readout ---------------- */
const state = { V: M.defaults.V };
function fmt(x, d) { return Number.isFinite(x) ? x.toFixed(d) : '–'; }
function updateReadout() {
  if (!M.fitted.fitted) return;
  const r = M.solve({ V: state.V });
  const set = (k, t) => { const el = $(`[data-r="${k}"]`); if (el) el.textContent = t; };
  set('V', fmt(r.V, 2));
  set('I', fmt(r.I, 3));
  set('rate', fmt(r.rateMlS * 60, 2));
  set('vol', `${fmt(r.volMl, 2)} · ${fmt(r.volMl * M.MARGINAL_FE, 2)}`);
  set('veff', fmt(r.voltEff * 100, 1));
  set('energy', `${fmt(r.kWhPerKg, 0)} · ${fmt(r.kWhPerKg / M.MARGINAL_FE, 0)}`);
  return r;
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
    if (!p) return;
    $('[data-tt-name]', tt).textContent = p.name;
    $('[data-tt-line]', tt).textContent = p.line;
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
  closePopup() {
    if (pop.hidden) return;
    pop.classList.remove('is-on');
    setTimeout(() => { if (!pop.classList.contains('is-on')) pop.hidden = true; }, 300);
    if (scene) scene.picker?.clearSelection();
  },
};
let lastPart = null; // the side panel (stage 6) scrolls to this part's topic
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
  } catch (err) {
    console.warn('Data did not load; using model defaults.', err);
  }
  updateReadout();

  if (!webglOK()) {
    $('[data-fallback]').hidden = false;
    return;
  }
  const { createExperimentScene } = await import('./scene/index.js');
  scene = createExperimentScene($('[data-canvas]'), ui);
  $('[data-reset-view]').addEventListener('click', () => { ui.closePopup(); scene.resetView(); });
  if (document.body.dataset.view !== 'experiment') scene.pause();

  // show the supply display at the current operating point
  const r = M.fitted.fitted ? M.solve({ V: state.V }) : null;
  if (r) scene.parts.supply.userData.parts.display.draw([pad(r.V, 2, 5), fmt(r.I, 3), fmt(r.V * r.I, 3)]);
  window.__scene = scene; // handy for checking things from the console
}
function pad(x, d, len) { return x.toFixed(d).padStart(len, '0'); }

boot();

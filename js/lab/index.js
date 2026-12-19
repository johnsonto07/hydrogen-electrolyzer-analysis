// The 3D lab: the bench from the interactive-lab kit (bench.js and the files it
// imports), drawn with the kit's lights, camera and focus pull, behind the same
// interface the rest of the site uses (app.js, trial.js, intro.js). The page's
// cards, the model, the trial and the Findings tab are the site's own; this file
// only connects them to the scene in both directions.
import * as T from 'three';
import { buildBench } from './bench.js';
import { focusPull } from './focus.js';
import { POUR_MS, transfer, pourStart, pourEnd } from './timing.js';
import { dialNames, turnDial, limitMax, NOTCH, SPACING_MM } from './dials.js';
import { clamp } from './util.js';
import * as State from '../state.js';
import { output } from '../supply.js';
import { IMPROVED, soda as sodaOf, SODA_SAT_G_PER_L, startSodaG } from '../physics.js';

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const TAN = Math.tan(Math.PI / 12);   // half of the camera's 30° field of view
const PULL_MS = 3270;                 // the move from the film's bubble to the lab view
const MAX_ML = 1000;                  // the cell's top mark
const HOME = { yaw: 0.088, pitch: 0.246, zoom: 1 };

// The bench's hotspots and the site's part texts (content/parts.js). The
// improved setup has its own texts for the parts that change.
const PART = {
  supply: 'supply', coarse: 'knob_vCoarse', fine: 'knob_vFine', ampCoarse: 'knob_aCoarse', ampFine: 'knob_aFine',
  power: 'power', cell: 'beaker', water: 'waterBeaker', soda: 'bag', spoon: 'bag',
  cathode: 'cathode', anode: 'anode', tubeH2: 'tubeH2', tubeO2: 'tubeO2', clips: 'clips', leads: 'leads', holder: 'holder',
};
const IMPROVED_PART = { cathode: 'iCathode', anode: 'iAnode', tubeH2: 'iTubeH2', tubeO2: 'iTubeO2', clips: 'iClips', leads: 'iLeads' };
const DIAL_NAME = { coarse: 'V-COARSE', fine: 'V-FINE', ampCoarse: 'A-COARSE', ampFine: 'A-FINE' };

// the site's settings in the bench's terms
function benchState(s) {
  const better = s.mode === 'improved';
  return {
    v: s.V, limit: s.limitA ?? limitMax, off: !!s.off, enhanced: better,
    ml: better ? IMPROVED.levelMl : s.levelMl,
    gap: better ? IMPROVED.spacingMm : s.spacingMm,
  };
}
const readings = (o) => ({ v: o.V, amps: o.I, watts: o.V * o.I, cc: o.cc });

// held: the intro is still on screen, so nothing is drawn until hold(false)
export function createExperimentScene(canvas, ui, { held = false } = {}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x090514, 0);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1, 0.028, 80);
  const model = buildBench();
  scene.add(model.scene);
  const render = focusPull(renderer, scene, camera, model.focusBubble);
  scene.add(new T.HemisphereLight(0xfff4ff, 0x8864b4, 1.51));
  for (const [x, y, z, power, c] of [[-4, 7, 5, 2.29, 0xfff7ff], [6, 4, 1, 1.67, 0xc1b7ff], [-1, 4, -5, 2.34, 0xb398ff]]) {
    const l = new T.DirectionalLight(c, power);
    l.position.set(x, y, z);
    scene.add(l);
  }
  const glow = new T.PointLight(0xaf85ff, 5.1, 6, 2);
  glow.position.set(-0.1, 2.52, -0.82);
  scene.add(glow);

  const mobile = matchMedia('(max-width:760px) and (orientation:portrait),(max-width:620px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- settings -> bench ---------- */
  let gas = [0, 0];
  let lastMode = State.get().mode;
  function sync(s, source) {
    const snap = source === 'reset' || source === 'system' || s.mode !== lastMode;
    lastMode = s.mode;
    model.set(benchState(s), readings(output(s)), snap);
  }
  sync(State.get(), 'system');
  State.subscribe(sync);

  /* ---------- framing: the bench fits the part of the canvas the cards leave free ---------- */
  let w = 1, h = 1, visW = 1, visH = 1, centerX = 0.5, centerY = 0.5, dist = 20, pourDist = 20;
  let quality = 1, heavy = 0;
  function resize() {
    w = canvas.clientWidth; h = canvas.clientHeight;
    if (!w || !h) return false;
    const f = ui.sceneFrame(w, h);
    visW = Math.max(1, f.right - f.left);
    visH = Math.max(h * 0.405, f.bottom - f.top);
    centerX = f.left + visW * 0.517;
    centerY = f.top + visH * 0.518;
    const ppu = Math.min(visW / (mobile.matches ? 10.46 : 10.95), visH / 6.42);
    dist = h / (2 * TAN * ppu);
    pourDist = Math.max(dist * (mobile.matches ? 0.94 : 1.025), (h * 8.3) / (2 * TAN * visH));
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8, Math.sqrt(2550000 / (w * h))) * quality);
    renderer.setSize(w, h, false);
    if (trialTo) trialFrame();
    return true;
  }

  /* ---------- camera ---------- */
  // orb eases toward desired: quickly under the visitor's hand, more slowly when
  // the page moves the view (Reset view, the trial close-up)
  let desired = { ...HOME }, orb = { ...HOME }, rate = 14;
  let trialTo = 0, trialMix = 0, trialFit = 20;
  const trialAim = new T.Vector3(0, 3, 0);
  let clock = null, action = null;
  const aim = new T.Vector3(), target = new T.Vector3();
  function glideTo(next) { desired = { ...next }; rate = 3.4; }

  // the close view of the tube tops for a trial, with room beside them for the
  // labels; the tops sit just clear of the timer card
  let trialBand = null;
  function trialFrame() {
    const better = State.get().mode === 'improved';
    model.scene.updateMatrixWorld(true);
    const a = model.tubes[0].tube.localToWorld(new T.Vector3(0, 3.751, 0));
    const b = model.tubes[1].tube.localToWorld(new T.Vector3(0, 3.751, 0));
    const f = ui.sceneFrame(w, h);
    if (f.card) {
      const low = f.card.top > h / 2;
      trialBand = low ? [f.top + 22, f.card.top - 12] : [Math.max(f.top, f.card.bottom + (better ? 58 : 26)), f.bottom];
    }
    const [top, bottom] = trialBand || [f.top + visH * 0.158, f.bottom];
    const depth = better ? 3.9 : 2.25;    // how much tube to show below the tops
    const halfW = Math.abs(b.x - a.x) / 2 + (visH > visW ? 1.5 : 2.1);
    const ppu = Math.min(visW / (2 * halfW), Math.max(40, bottom - top) / depth);
    trialFit = h / (2 * TAN * ppu);
    trialAim.copy(a).add(b).multiplyScalar(0.5);
    trialAim.y -= (centerY - top) / ppu;
  }

  // u runs from 0 (the film's bubble) to 1 (the lab view); outside the handoff it is 1
  function pose(u = 1) {
    const p = clock?.p || { x: 0.368 * w, y: 0.531 * h, d: 0.231 * h };
    const wide = smooth((u - 0.15) / 0.85), glide = smooth(u), aimK = smooth((u - 0.11) / 0.77);
    // keep the raised beaker in frame while it pours
    const f = action?.kind === 'water' ? action.progress : 0;
    const carry = smooth(f / 0.245) * (1 - smooth((f - 0.801) / 0.199));
    const focal = model.focus(u);
    aim.set(carry * 0.344, 2.064 + carry * 1.24, 0).lerp(trialAim, trialMix * (1 - carry));
    target.copy(focal).lerp(aim, aimK);
    const a = lerp(0.069, orb.yaw, wide), b = lerp(0.002, orb.pitch, wide);
    const start = (0.152 * h) / (2 * TAN * p.d);
    let framing = lerp(dist, trialFit, trialMix) / orb.zoom;
    framing = lerp(framing, Math.max(framing, pourDist), carry);
    const D = lerp(start, framing, Math.pow(glide, 1.83));
    camera.position.set(D * Math.sin(a) * Math.cos(b), D * Math.sin(b), D * Math.cos(a) * Math.cos(b)).add(target);
    camera.lookAt(target);
    const x = lerp(p.x, centerX, glide), y = lerp(p.y, centerY, glide);
    camera.setViewOffset(w, h, w * 0.5 - x, h * 0.5 - y, w, h);
    camera.updateMatrixWorld();
    model.focusBubble.visible = u < 0.899;
    if (model.focusBubble.visible) {
      model.focusBubble.position.copy(focal);
      model.focusBubble.scale.setScalar(0.076 * (1 - 0.94 * smooth((u - 0.5) / 0.4)));
    }
    // in the trial close-up the cell's mL labels would run across the tubes
    model.cinematic(u, lerp(1, 0.25, trialMix));
    placeBadges(u, carry > 0.059);
    render(u);
  }

  /* ---------- H₂ and O₂ badges beside the tubes ---------- */
  const badges = ['h2', 'o2'].map((k) => document.querySelector(`[data-gas-badge="${k}"]`));
  const pt = new T.Vector3();
  function placeBadges(u, carrying) {
    for (const [i, badge] of badges.entries()) {
      if (!badge) continue;
      const d = model.indicator(i, pt).project(camera);
      const x = ((d.x + 1) * w) / 2, y = ((1 - d.y) * h) / 2;
      const offset = (h / (2 * TAN * (dist / orb.zoom))) * 0.319 + (w > 900 && h > 600 ? 25 : 15);
      const px = x + (i === 0 ? -1 : 1) * offset;
      const ok = !carrying && u > 0.94 && trialMix < 0.03 && Math.cos(orb.yaw) > 0.825 && orb.pitch < 0.66 && orb.zoom < 1.725
        && y > 90 && px > (mobile.matches ? 51 : 88) && px < w - (mobile.matches ? 51 : 100);
      if (badge.hidden === ok) badge.hidden = !ok;
      if (ok) badge.style.transform = `translate3d(${px.toFixed(1)}px,${y.toFixed(1)}px,0) translate(${i === 0 ? '-100%' : '0'},-50%)`;
    }
  }
  badges.forEach((badge, i) => badge?.addEventListener('click', () => {
    const r = badge.getBoundingClientRect();
    ui.openPopup(partOf(i === 0 ? 'cathode' : 'anode'), r.left + r.width / 2, r.top + r.height / 2);
  }));

  /* ---------- the loop ---------- */
  const tickers = new Set();
  let running = true, last = performance.now(), elapsed = 0;
  function frame(now) {
    if (!running) return;
    if (held) { last = now; return; }
    if (document.hidden) { last = now; return; }
    const delta = (now - last) / 1000;
    if (delta < 0.013 && !clock) return;           // at most ~75 frames a second
    if (!clock && reduced.matches && !action && !pointers.size && delta < 0.045) return;
    last = now;
    const dt = Math.min(0.09, delta) * (window.__timeScale || 1);
    elapsed += dt;
    // a device that can't keep up draws fewer pixels
    if (!clock && elapsed > 1 && elapsed < 12 && quality === 1) {
      heavy = clamp(heavy + (delta > 0.052 ? 1 : -0.45), 0, 16);
      if (heavy > 12) { quality = 0.74; resize(); }
    }
    if (action) {
      action.progress = clamp((now - action.started) / action.duration, 0, 1);
      action.onFrame(action.progress);
      if (action.progress >= 1) action = null;
    }
    const k = reduced.matches ? 1 : 1 - Math.exp(-dt * rate);
    for (const key in orb) orb[key] = lerp(orb[key], desired[key], k);
    trialMix = Math.abs(trialTo - trialMix) < 0.002 ? trialTo : lerp(trialMix, trialTo, k);
    if (rate < 14 && trialMix === trialTo && Math.abs(orb.yaw - desired.yaw) + Math.abs(orb.pitch - desired.pitch) + Math.abs(orb.zoom - desired.zoom) < 0.003) rate = 14;
    model.update(elapsed, dt, gas, action);
    for (const t of tickers) t(dt);
    if (clock) {
      const t = clamp((now - clock.start) / PULL_MS, 0, 1);
      pose(t);
      if (t > 0.79 && !clock.ui) { clock.ui = true; clock.onUI?.(); }
      if (t === 1) clock = null;
    } else pose();
  }
  renderer.setAnimationLoop(frame);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && clock) clock.start += Math.max(0, performance.now() - last);
  });
  addEventListener('resize', () => { if (resize() && !running) pose(); });
  // the cards change size (More, Improved setup): refit
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => { if (running && !clock) resize(); });
    document.querySelectorAll('[data-readout], [data-controlbar]').forEach((el) => ro.observe(el));
  }
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  let framed = resize();

  /* ---------- the handoff from the intro film ---------- */
  // A tap or Escape during the move finishes it at once.
  function finishPullback(e) {
    if (!clock || (e.type === 'keydown' && !['Escape', 'Enter', ' '].includes(e.key))) return;
    e.preventDefault();
    e.stopPropagation();
    const c = clock;
    clock = null;
    pose(1);
    if (!c.ui) c.onUI?.();
  }
  addEventListener('pointerdown', finishPullback, true);
  addEventListener('keydown', finishPullback, true);

  /* ---------- input: orbit, zoom, dials, rod spacing, parts ---------- */
  const pointers = new Map(), ray = new T.Raycaster(), ndc = new T.Vector2();
  const dragListeners = new Set();
  let drag = null, pinch = 0, hoverAt = 0, orbiting = false;
  const partOf = (id) => (id && ((State.get().mode === 'improved' && IMPROVED_PART[id]) || PART[id])) || null;
  function hit(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(ndc, camera);
    let back = null;
    for (const i of ray.intersectObjects(model.hotspots.filter((g) => g.visible), true)) {
      let a = i.object, id = null, ok = true;
      while (a) { if (a.userData.id && !id) id = a.userData.id; if (!a.visible) ok = false; a = a.parent; }
      if (!ok || !id) continue;
      if (id === 'cell') { back = id; continue; }   // the glass is in front of everything inside it
      return id;
    }
    return back;
  }
  const pointing = (on) => { canvas.classList.toggle('is-pointing', on); canvas.classList.toggle('is-grab', !on); };
  function orbitDrag(on) {
    if (orbiting === on) return;
    orbiting = on;
    canvas.classList.toggle('is-turning', on);
    dragListeners.forEach((fn) => fn(on));
  }
  function zoom(f) { desired.zoom = clamp(desired.zoom * f, 0.68, Math.min(3.15, dist / 5.95)); rate = 14; }
  const pinchGap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

  // a dial turned to a setting: the voltage, or the current limit
  let tickAt = null;
  function setDial(id, value, e) {
    const amp = id.startsWith('amp');
    const v = amp ? Math.max(0.001, Math.round(value * 1000) / 1000) : Math.round(value * 100) / 100;
    if (State.set(amp ? { limitA: v } : { V: v }, 'knob') === false) return;
    const s = State.get(), shown = amp ? s.limitA : s.V;
    const step = amp ? 0.05 : 0.05;
    if (tickAt === null || Math.abs(shown - tickAt) >= step) { tickAt = shown; ui.onKnobStep?.(); }
    if (e) ui.showTip(DIAL_NAME[id], amp ? `${s.limitA.toFixed(3)} A limit${output(s).cc ? ' · C.C' : ''}` : `${s.V.toFixed(2)} V`, e.clientX, e.clientY);
  }
  function setSpacing(mm, e) {
    const v = clamp(2 * Math.round(mm / 2), SPACING_MM[0], SPACING_MM[1]);
    if (v !== State.get().spacingMm) State.set({ spacingMm: v }, 'drag');
    if (e) ui.showTip('Rod spacing', `${State.get().spacingMm.toFixed(0)} mm between the rods`, e.clientX, e.clientY);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (clock || e.button !== 0) return;
    ui.hideTooltip();
    const id = hit(e);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size === 1) {
      const s = State.get();
      drag = { x: e.clientX, y: e.clientY, id, pose: { ...desired }, V: s.V, limit: s.limitA ?? limitMax, spacing: s.spacingMm, moved: false };
    } else { drag = null; pinch = pinchGap(); orbitDrag(false); }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (clock) return;
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType !== 'mouse' || e.timeStamp - hoverAt < 55) return;
      hoverAt = e.timeStamp;
      const id = partOf(hit(e));
      pointing(!!id);
      if (id) ui.showTooltip(id, e.clientX, e.clientY); else ui.hideTooltip();
      return;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2) { const next = pinchGap(); if (pinch > 0) zoom(next / pinch); pinch = next; return; }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) < 5 && !drag.moved) return;
    drag.moved = true;
    if (dialNames.includes(drag.id)) {
      setDial(drag.id, turnDial(drag.id, drag.id.startsWith('amp') ? drag.limit : drag.V, dx - dy), e);
      return;
    }
    if ((drag.id === 'anode' || drag.id === 'tubeO2') && State.get().mode !== 'improved') {
      setSpacing(drag.spacing + (dx * 2 * TAN * (dist / orb.zoom)) / (h * 0.03) * (Math.cos(orb.yaw) < 0 ? -1 : 1), e);
      return;
    }
    if (['spoon', 'water', 'soda'].includes(drag.id)) return;
    orbitDrag(true);
    desired.yaw = drag.pose.yaw - dx * 0.008;
    desired.pitch = clamp(drag.pose.pitch + dy * 0.006, -0.025, 1.31);
    rate = 14;
  });
  function up(e) {
    if (!pointers.has(e.pointerId)) return;
    const d = drag;
    pointers.delete(e.pointerId);
    drag = null;
    tickAt = null;
    orbitDrag(false);
    if (!d || e.type !== 'pointerup') return;
    if (d.moved && (dialNames.includes(d.id) || d.id === 'anode' || d.id === 'tubeO2')) { ui.hideTooltip(); return; }
    if (d.moved && !['water', 'spoon', 'soda'].includes(d.id)) return;
    choose(d.id, e.clientX, e.clientY);
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { if (!drag) ui.hideTooltip(); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (clock) return;
    const id = hit(e);
    if (dialNames.includes(id)) {
      const s = State.get(), amp = id.startsWith('amp');
      const by = (e.deltaY < 0 ? 1 : -1) * NOTCH[id];
      setDial(id, (amp ? s.limitA ?? limitMax : s.V) + by, e);
      return;
    }
    zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 20 : 1), -180, 180) * 0.0016));
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    switch (e.key) {
      case 'ArrowRight': desired.yaw += 0.16; break;
      case 'ArrowLeft': desired.yaw -= 0.16; break;
      case 'ArrowUp': desired.pitch = clamp(desired.pitch + 0.1, 0, 1.31); break;
      case 'ArrowDown': desired.pitch = clamp(desired.pitch - 0.1, 0, 1.31); break;
      case '+': case '=': zoom(1.14); break;
      case '-': zoom(0.88); break;
      case 'Home': glideTo(HOME); break;
      default: return;
    }
    rate = Math.min(rate, 14);
    e.preventDefault();
  });

  // a click on a part: the actions (pour, soda, power) or its description
  function choose(id, x, y) {
    if (id === 'water') { pour(); return; }
    if (id === 'soda' || id === 'spoon') { addSoda(); return; }
    if (id === 'power') { togglePower(); return; }
    const part = partOf(id);
    if (part) ui.openPopup(part, x, y); else ui.closePopup();
  }

  /* ---------- pour, baking soda, power ---------- */
  function animate(kind, onFrame) {
    if (reduced.matches) { onFrame(1); return; }
    action = { kind, startMl: State.get().levelMl, started: performance.now(), duration: kind === 'water' ? POUR_MS : 1680, progress: 0, onFrame };
  }
  function blocked() {
    if (State.locked()) { ui.toast('Settings stay fixed while a trial runs'); return true; }
    if (State.get().mode === 'improved') { ui.toast('The improved setup is fixed. Switch to “My setup” to change the solution.'); return true; }
    if (action) { ui.toast('One moment, still pouring'); return true; }
    return false;
  }
  // 100 mL from the small beaker: a 5.35 s lift, tilt, stream and return. The
  // cell's level (and the readout) follow the water as it lands.
  function pour() {
    if (blocked()) return false;
    const start = State.get().levelMl;
    if (start >= MAX_ML) { ui.toast('The cell is at its 1000 mL mark. “Reset setup” empties it.'); return false; }
    const add = Math.min(100, MAX_ML - start);
    ui.hideTooltip();
    let flowing = false;
    animate('water', (u) => {
      const ml = start + Math.round(add * transfer(u));
      if (ml !== State.get().levelMl) State.set({ levelMl: ml }, 'pour');
      const on = u > pourStart && u < pourEnd + 0.03 && u < 1;
      if (on !== flowing) { flowing = on; ui.pouring?.(on); }
      if (u >= 1) ui.say(`Added ${add} mL of water. The cell holds ${start + add} mL.`);
    });
    return true;
  }
  function addSoda() {
    if (blocked()) return false;
    const s = State.get(), g = s.sodaG ?? startSodaG();
    if (g >= (SODA_SAT_G_PER_L * s.levelMl) / 1000) {
      ui.toast('It won’t dissolve: the solution is saturated (about 96 g per liter at 20 °C)', 3800);
      return false;
    }
    ui.hideTooltip();
    let added = false;
    animate('soda', (u) => {
      if (u > 0.489 && !added) {
        added = true;
        State.set({ sodaG: (State.get().sodaG ?? startSodaG()) + 1 }, 'soda');
        ui.sfx?.('sprinkle');
      }
      if (u >= 1) ui.say(`Added 1 g of baking soda: ${sodaOf(State.get()).g.toFixed(1)} g in the cell.`);
    });
    return true;
  }
  function togglePower() {
    const on = !State.get().off;
    if (State.set({ off: on }, 'power') === false) return;
    ui.sfx?.('click');
    ui.say(on ? 'Power off.' : 'Power on.');
  }

  /* ---------- the trial: gas in the tubes, the predicted line, label anchors ---------- */
  const v3 = new T.Vector3();
  function toScreen(obj, x, y) {
    v3.set(x, y, 0);
    obj.localToWorld(v3);
    v3.project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v3.x + 1) / 2) * r.width, y: r.top + ((1 - v3.y) / 2) * r.height, front: v3.z < 1 };
  }
  function tubeEdges(i, ml) {
    const t = model.tubes[i].tube, y = model.heightFor(ml), r = model.tubeRadius;
    const a = toScreen(t, -r, y), b = toScreen(t, r, y);
    return a.x < b.x ? { left: a, right: b } : { left: b, right: a };
  }
  const trialView = {
    setGas(h2, o2) { gas = [h2, o2]; },
    showPredicted(ml) { model.setGhost(ml); },
    edges: { h2: (ml) => tubeEdges(0, ml), o2: (ml) => tubeEdges(1, ml) },
    focus() { trialTo = 1; trialFrame(); glideTo({ yaw: 0, pitch: 0.21, zoom: 1 }); },
    release() { trialTo = 0; trialBand = null; glideTo(HOME); },
  };

  return {
    stage: { onDrag: (fn) => dragListeners.add(fn), reduceMotion: reduced },
    picker: { clearSelection() {} },
    trial: trialView,
    pour,
    addSoda,
    busy: () => !!action,
    hold(on) { held = !!on; if (!held) last = performance.now(); },
    // compile the shaders and draw the first frames of the handoff out of sight
    async warm() {
      resize();
      try { await renderer.compileAsync(scene, camera); } catch { /* compiles on the first draw instead */ }
      model.update(0, 0, gas, null);
      pose(0);
      pose(1);
    },
    // The lab takes over from the intro. focus: the film's H₂ bubble on screen
    // ({ x, y, d } in px), from which the camera pulls back to the lab view over
    // 3.27 s; onUI() is called when the cards should come in (near the end of
    // that move). Without focus (Skip intro, a missed cue, reduced motion) the
    // lab view is there at once.
    arrive({ focus = null, onUI = null } = {}) {
      desired = { ...HOME }; orb = { ...HOME }; trialTo = trialMix = 0; rate = 14;
      resize();
      if (focus && !reduced.matches) {
        clock = { start: performance.now(), p: focus, ui: false, onUI };
        pose(0);
      } else {
        clock = null;
        pose(1);
        onUI?.();
      }
    },
    get smallMl() { return 100; },
    resetSetup() { sync(State.get(), 'reset'); },
    resetView() { trialTo = 0; glideTo(HOME); },
    addTicker: (f) => tickers.add(f),
    removeTicker: (f) => tickers.delete(f),
    // for checks from the console or a test (window.__scene)
    debug: {
      camera, model, renderer,
      get pulling() { return !!clock; },
      // draw one moment u of the handoff from the bubble at p and stop there;
      // still(null) lets the loop run again
      still(u, p) {
        if (u === null) { running = true; last = performance.now(); renderer.setAnimationLoop(frame); return; }
        running = false;
        renderer.setAnimationLoop(null);
        resize();
        const keep = clock;
        clock = { p, start: 0 };
        model.update(elapsed, 0, gas, null);
        pose(u);
        clock = keep;
      },
      get view() { return { ...orb, trialMix, rate }; },
      hit: (x, y) => hit({ clientX: x, clientY: y }),
      // where a part is on screen (the centre of its bounding box), in page px
      where(id) {
        let obj = null;
        model.scene.traverse((o) => { if (!obj && o.userData.id === id) obj = o; });
        if (!obj) return null;
        const c = new T.Box3().setFromObject(obj).getCenter(new T.Vector3()).project(camera);
        const r = canvas.getBoundingClientRect();
        return { x: r.left + ((c.x + 1) / 2) * r.width, y: r.top + ((1 - c.y) / 2) * r.height };
      },
    },
    pause() { running = false; renderer.setAnimationLoop(null); ui.hideTooltip(); },
    resume() {
      if (!framed) framed = resize();
      if (!running) { running = true; last = performance.now(); renderer.setAnimationLoop(frame); }
    },
  };
}

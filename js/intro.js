// The opening: a sunlit reef that waits for "Dive in", then one camera move
// down into a water molecule, through 2H2O -> 2H2 + O2, out through a hydrogen
// bubble and into the 3D lab, ending exactly on its normal view.
//
// The <head> script decides whether to play (first visit, a reload or ?intro;
// Experiment tab; no reduced motion) and sets html.intro-on. This file runs
// the page side: the overlay (title, Dive in, Skip intro), input, sound cues
// and the handoff. The 3D work is in js/intro/ (director.js runs the timeline)
// and draws on the site's own renderer: the stage is made here, used by the
// intro first and then handed to the lab (scene/index.js) as it is.
import { sound } from './sound.js';

const KEY = 'h2-intro-seen';
const root = document.documentElement;
const $ = (s) => document.querySelector(s);

export function markIntroSeen() {
  try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked: it plays again next time */ }
}

// Once the intro is done, skipped or never shown, nothing in it may take focus
// or show up in the page's text: hide it, make it inert, then take it out.
function retire() {
  for (const el of document.querySelectorAll('[data-intro], [data-intro-skip]')) {
    el.hidden = true;
    el.inert = true;
    el.remove();
  }
}

// fewer fish, particles and pixels on small or slow devices (?q=low / ?q=high to force)
function pickQuality() {
  const q = /[?&]q=(low|high)\b/.exec(location.search);
  if (q) return q[1];
  const small = Math.min(screen.width, screen.height) < 700;
  const cores = navigator.hardwareConcurrency || 8, mem = navigator.deviceMemory || 8;
  return small || cores < 4 || mem < 4 ? 'low' : 'high';
}

export function createIntro() {
  if (!root.classList.contains('intro-on')) { retire(); return null; }
  window.__introOn = true;
  const box = $('[data-intro]'), hudEl = $('[data-intro-hud]');
  const diveBtn = $('[data-intro-dive]'), skipBtn = $('[data-intro-skip]');
  const canvas = $('[data-canvas]');
  const quality = pickQuality();

  let dir = null, lab = null, done = false, started = false, paused = false;
  const listeners = new Set();

  // the renderer: made now, so the intro and the lab share it
  const stageReady = import('./scene/stage.js')
    .then((m) => (done ? null : m.createStage(canvas)))
    .catch((err) => { console.warn('Intro: no stage', err); return null; });

  stageReady.then(async (stage) => {
    if (!stage || done) return;
    const { createDirector } = await import('./intro/director.js');
    if (done) return;
    const d = await createDirector({ stage, canvas, hudEl, quality, onCue });
    if (done) { d.finish(); return; }
    dir = d;
    if (lab) dir.attach(lab);
    dir.start();
    root.classList.add('intro-live');
    diveBtn.disabled = false;
    sound.ambience(1);
  }).catch((err) => {
    console.warn('Intro could not start; going straight to the experiment.', err);
    finish(true, true);
  });

  /* ---------- cues from the timeline ---------- */
  function onCue(name) {
    switch (name) {
      case 'whoosh': sound.play('whoosh', 1.6); break;
      case 'arrive': sound.ambience(0.6); break;
      case 'charge': sound.play('charge', 1.1); break;
      case 'strike': sound.play('strike'); break;
      case 'bubbles': sound.play('bubbles', 2.8); sound.ambience(0.3); break;
      case 'lab': sound.ambience(0); break;
      case 'ui': root.classList.add('intro-ui'); break;
      case 'end': finish(false); break;
      case 'lost': finish(true, true); break;
      default:
    }
  }

  /* ---------- input ---------- */
  function onMove(e) { dir?.pointer(e.clientX, e.clientY, true); }
  function onLeave(e) { dir?.pointer(e.clientX, e.clientY, false); }
  function onDown(e) {
    if (!dir || started || e.target.closest('button, a')) return;
    dir.tap(e.clientX, e.clientY);
    sound.play('blip');
  }
  function dive() {
    if (!dir || started || done) return;
    started = true;
    const r = diveBtn.getBoundingClientRect();
    dir.tap(r.left + r.width / 2, r.top + r.height / 2);
    dir.dive();
    sound.play('blip');
    root.classList.add('intro-seq');
    // keep keyboard focus on something that stays on screen
    if (document.activeElement === diveBtn) skipBtn.focus({ preventScroll: true });
  }
  const skip = () => finish(true);
  function onKey(e) { if (e.key === 'Escape') skip(); }
  // any change of tab or section (the nav, a link, the back button) ends it at once
  function onHash() { finish(true, true); }
  function onResize() { dir?.resize(); }
  function onVisibility() {
    if (!dir) return;
    if (document.hidden) dir.pause(); else if (!paused) dir.resume();
  }

  box.addEventListener('pointermove', onMove, { passive: true });
  box.addEventListener('pointerleave', onLeave, { passive: true });
  box.addEventListener('pointerdown', onDown, { passive: true });
  diveBtn.addEventListener('click', dive);
  skipBtn.addEventListener('click', skip);
  addEventListener('keydown', onKey);
  addEventListener('hashchange', onHash);
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  function unlisten() {
    box.removeEventListener('pointermove', onMove);
    box.removeEventListener('pointerleave', onLeave);
    box.removeEventListener('pointerdown', onDown);
    removeEventListener('keydown', onKey);
    removeEventListener('hashchange', onHash);
    removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibility);
  }

  /* ---------- the end ---------- */
  // Normal end: the camera is already on the lab's view, so the overlay just goes.
  // Skip: a short dip through the lab's own background colour hides the jump.
  function finish(skipped, instant = false) {
    if (done) return;
    done = true;
    window.__introOn = false;
    markIntroSeen();
    unlisten();
    sound.ambience(0);
    skipBtn.inert = true;
    const clear = () => {
      root.classList.remove('intro-on', 'intro-live', 'intro-seq', 'intro-ui', 'intro-out', 'intro-reveal');
      retire();
    };
    const handOver = () => {
      dir?.finish();
      lab?.hold(false);
      listeners.forEach((fn) => fn(skipped));
    };
    if (!skipped || instant || !dir) { handOver(); clear(); return; }
    root.classList.add('intro-out');            // the veil comes up (CSS, .16 s)
    setTimeout(() => {
      handOver();
      root.classList.add('intro-ui', 'intro-reveal');
      setTimeout(clear, 360);                   // and fades off the lab
    }, 180);
  }

  const api = {
    stageReady,
    // the lab exists (held: it draws nothing until the intro lets go)
    attach(scene) {
      if (done) { scene.hold(false); return; }
      lab = scene;
      dir?.attach(scene);
    },
    abort() { finish(true, true); },
    onDone(fn) { if (done) fn(true); else listeners.add(fn); },
    get done() { return done; },
    // for checks from the console or a test: window.__intro
    get T() { return dir ? dir.T : -1; },
    get phase() { return done ? 'done' : !dir ? 'loading' : dir.phase; },
    get labReady() { return !!dir?.labReady; },
    get ready() { return !!dir; },
    get debug() { return dir?.debug; },
    dive,
    skip,
    pause() { paused = true; dir?.pause(); },
    resume() { paused = false; dir?.resume(); },
    seek(t) {
      if (!dir) return false;
      paused = true;
      if (t >= 0 && !started) { started = true; root.classList.add('intro-seq'); }
      root.classList.toggle('intro-ui', t >= 19.8);
      return dir.seek(t);
    },
  };
  window.__intro = api;
  return api;
}

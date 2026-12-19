// The opening: a sunlit reef that waits for "Dive in", then one 23 s film
// (reef/assets/dive.mp4) played by the reef's own player: a 7 s dive through the
// canyon with the reef's live fish and shark drawn over it, then 2H2O -> 2H2 + O2
// and out through the collection tube to the apparatus. All of it lives in reef/
// and runs in a same-origin iframe over the page (js/mountReef.js, from the kit).
//
// The <head> script decides whether to play (first visit, a reload or ?intro;
// Experiment tab; no reduced motion) and sets html.intro-on. This file mounts
// the reef and hands over to the lab:
//   - the chemistry starts -> prepare(): build the lab under the overlay and
//     (7 s in)                compile its shaders (not during the dive, whose fish
//                             are drawn on this page's main thread every frame)
//   - the film's close-up  -> reveal({ focus }): the lab's first frame is the same
//     of the H₂ bubble        bubble, sharp, with the bench out of focus behind it;
//     (20.17 s, watchCue)     the film dissolves (250 ms) and the live camera pulls
//                             back to the lab view (3.27 s). The cards come in near
//                             the end of that move.
//   - the cue was missed   -> the film plays on; 0.7 s before its end the reef asks
//     (paused, a slow load)   for the lab (reef/bridge.js), which shows at its own
//                             view as the overlay fades (520 ms)
//   - Skip intro           -> the same, at once
//   - the hash changes     -> the overlay goes at once and the lab shows as usual
// The page under the overlay is inert until the cards come in, so Tab and screen
// readers stay in the reef.
import { mountReef } from './mountReef.js';

const KEY = 'h2-intro-seen';
const root = document.documentElement;
const LOAD_LIMIT_MS = 20000;   // the reef's player hasn't started by then: go straight to the lab
// Bump this with every new build of reef/, together with the ?v= on reef.css,
// bridge.js and reef.js in reef/embed.html and reef/index.html, so browsers fetch
// the frame's page and its files afresh together. (The player's live-*.js chunk
// is named by its content.)
const REEF_VERSION = 'dive1';
// The film's close-up of the hydrogen bubble: from CUE[0] to CUE[1] (s) the
// bubble's centre is at BUBBLE.x, BUBBLE.y of the displayed film and its
// diameter BUBBLE.d of the film's height (measured on reef/assets/dive.mp4).
const CUE = [20.17, 20.45];
const BUBBLE = { x: 0.368, y: 0.531, d: 0.231 };
const FOCUS_FADE_MS = 250;

export function markIntroSeen() {
  try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked: it plays again next time */ }
}

// ?reef=light or ?reef=live is passed on to the reef as ?mode= (its renderer
// picks one by itself; this forces it for testing)
function reefUrl() {
  const m = /[?&]reef=(light|live)\b/.exec(location.search);
  return `reef/embed.html?v=${REEF_VERSION}` + (m ? `&mode=${m[1]}` : '');
}

// prepare(): build the lab (resolves once it can draw). reveal({ sound, instant }):
// show it and resolve once its first frame is on screen.
export function createIntro({ prepare, reveal }) {
  if (!root.classList.contains('intro-on')) return null;
  window.__introOn = true;

  let done = false, handing = false, release = null, frame = null, loadTimer = 0;
  const listeners = new Set();
  const page = [...document.body.children];
  page.forEach((el) => { el.inert = true; });

  function finish() {
    if (done) return;
    done = true;
    window.__introOn = false;
    markIntroSeen();
    clearTimeout(loadTimer);
    removeEventListener('hashchange', onHash);
    page.forEach((el) => { el.inert = false; });
    listeners.forEach((fn) => fn());
    // the cards come in on .intro-ui (CSS); the classes go once they're in
    root.classList.add('intro-ui');
    setTimeout(() => root.classList.remove('intro-on', 'intro-ui'), 1400);
  }

  function frameEl(id) {
    try { return frame?.isConnected ? frame.contentDocument?.getElementById(id) : null; } catch { return null; }
  }

  // Once the lab is ready, watch the film for the bubble's close-up. Paused
  // there, hidden, or with reduced motion, the cue passes and the film plays on
  // to its end (the fallback above).
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function watchCue() {
    const tick = () => {
      if (done || handing || !frame?.isConnected) return;
      const v = frameEl('film'), state = frameEl('experience')?.dataset.state;
      if (v && state === 'film' && !v.paused && !document.hidden && !reduce.matches
        && v.currentTime >= CUE[0] && v.currentTime < CUE[1]) {
        const b = v.getBoundingClientRect();   // the frame covers the window, so these are the page's coordinates
        const focus = { x: b.left + b.width * BUBBLE.x, y: b.top + b.height * BUBBLE.y, d: b.height * BUBBLE.d };
        const sound = frameEl('sound')?.getAttribute('aria-pressed') === 'true';
        const root = frameEl('experience');
        if (root) root.inert = true;
        frame.dispatchEvent(new CustomEvent('reef-lab', { detail: { sound, reason: 'focus', focus } }));
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // The lab takes over in place, after prepare(): at the bubble's close-up
  // (reason 'focus'), just before the end of the film ('complete') or on Skip
  // intro ('skip'). Resolves once the lab's first frame is on screen, with how
  // long the overlay should take to fade.
  async function show({ sound = false, reason = 'complete', focus = null } = {}) {
    if (done) return undefined;
    handing = true;
    const pull = reason === 'focus' && !!focus && !reduce.matches;
    const r = await reveal({ sound, instant: !pull, focus: pull ? focus : null });
    if (done) return undefined;   // the route changed meanwhile: bail() has already let go
    const settle = () => {
      if (done) return;
      finish();
      // keyboard focus moves from the overlay to the experiment
      document.getElementById('experiment')?.focus({ preventScroll: true });
    };
    if (r?.ui) r.ui.then(settle); else settle();
    return { fadeMs: pull ? FOCUS_FADE_MS : 520 };
  }

  // no reef (it didn't load, or something failed): the lab shows as it normally would
  function bail(why) {
    if (done) return;
    if (why) console.warn('Intro:', why);
    release?.();
    if (handing) { finish(); return; }
    handing = true;
    Promise.resolve()
      .then(() => reveal({ instant: true }))
      .catch((err) => console.warn('The lab could not start.', err))
      .finally(finish);
  }

  // The reef asks for the lab as the dive starts (reef-dive). For the first 7 s
  // the player moves the film and draws the fish and shark on this thread every
  // frame, and building the lab then would make them stutter; so wait for its
  // 'film' state, the chemistry (or for Skip), plus a moment for playback to
  // settle. That still leaves about 12 s to build and compile the lab before the bubble cue.
  function filmStarted() {
    return new Promise((resolve) => {
      let el = null;
      try { el = frame?.contentDocument?.getElementById('experience'); } catch { /* not ours */ }
      if (!el) { resolve(); return; }
      const check = () => {
        const s = el.dataset.state;
        if (s === 'done') { mo?.disconnect(); resolve(); return true; }
        if (s === 'film') { mo?.disconnect(); setTimeout(resolve, 600); return true; }
        return false;
      };
      let mo = null;
      if (check()) return;
      mo = new MutationObserver(check);
      mo.observe(el, { attributes: true, attributeFilter: ['data-state'] });
    });
  }

  // any change of tab or section (the nav, a link, the back button) ends it at once
  function onHash() { bail(); }
  addEventListener('hashchange', onHash);

  function api() {
    const a = {
      onDone(fn) { if (done) fn(); else listeners.add(fn); },
      get done() { return done; },
      // for checks from the console or a test: window.__intro
      get frame() { return frame?.isConnected ? frame : null; },
      abort() { bail(); },
    };
    window.__intro = a;
    return a;
  }

  try {
    release = mountReef({
      url: reefUrl(),
      prepareExperiment: () => filmStarted().then(prepare).then(watchCue),
      showExperiment: show,
      onError: (err) => bail(err),
    });
  } catch (err) {
    bail(err);
    return api();
  }
  frame = document.querySelector('iframe[data-reef-overlay]');
  // the reef's bridge sets window.hydrogenIntro inside the frame; without it the
  // page that loaded isn't the reef (a 404, an error page)
  frame?.addEventListener('load', () => {
    clearTimeout(loadTimer);
    let ok = false;
    try { ok = !!frame.contentWindow?.hydrogenIntro; } catch { /* not same-origin */ }
    if (!ok) bail('the reef page did not load');
  }, { once: true });
  // reef.js marks its page data-embedded as soon as it runs. If it hasn't by
  // LOAD_LIMIT_MS, the reef isn't coming; a slow connection that is still
  // fetching the reef's pictures keeps it.
  loadTimer = setTimeout(() => {
    let started = false;
    try { started = frame?.contentDocument?.getElementById('experience')?.dataset.embedded === 'true'; } catch { /* not ours */ }
    if (!started) bail('the reef took too long to load');
  }, LOAD_LIMIT_MS);
  return api();
}

// The opening: a sunlit reef that waits for "Dive in", then one 23 s film
// (reef/assets/dive.mp4) played by the reef's own player: a 7 s dive through the
// canyon with the reef's live fish and shark drawn over it, then 2H2O -> 2H2 + O2
// and out through the collection tube to the apparatus. All of it lives in reef/
// and runs in a same-origin iframe over the page (js/mountReef.js, from the kit).
//
// The <head> script decides whether to play (first visit, a reload or ?intro;
// Experiment tab; no reduced motion) and sets html.intro-on. This file mounts
// the reef and hands over to the lab:
//   - the chemistry starts -> prepare(): build the lab under the overlay, idle
//     (7 s in)                (not during the dive, whose fish and framing are
//                             drawn on this page's main thread every frame)
//   - 0.7 s before the     -> reveal(): the lab starts to draw under the overlay,
//     film's last frame       its camera following the film's pull-back on the
//     (reef/bridge.js)        film's clock; the overlay fades (520 ms) while the
//                             film runs out, and the camera carries on home
//   - Skip intro           -> reveal(): the lab as it is, at its own view
//   - the hash changes     -> the overlay goes at once and the lab shows as usual
// The page under the overlay is inert until the handoff, so Tab and screen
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

  // The film's clock for the lab camera: seconds from the film's last frame,
  // negative while it still runs under the fading overlay. Read off the <video>
  // in the frame; once that has ended or gone, it runs on in real time. Only
  // for a handoff at the film's end: after Skip the film is paused mid-way.
  function filmVideo() {
    try { return frame?.isConnected ? frame.contentDocument?.getElementById('film') : null; } catch { return null; }
  }
  function filmClock() {
    const v = filmVideo();
    const ending = v && v.duration > 0 && (v.ended || (!v.paused && v.duration - v.currentTime < 1.5));
    if (!ending) return null;
    let endAt = null;
    return () => {
      const now = performance.now(), v = filmVideo();
      if (v && !v.ended && v.duration > 0) endAt = now + ((v.duration - v.currentTime) * 1000) / (v.playbackRate || 1);
      if (endAt === null) endAt = now;
      return (now - endAt) / 1000;
    };
  }

  // The lab takes over in place: called by the reef just before the end of the
  // film (reason 'complete') or on Skip intro ('skip'), after prepare(). Skip
  // goes straight to the lab's own view.
  async function show({ sound = false, reason = 'complete' } = {}) {
    if (done) return;
    handing = true;
    const direct = reason === 'skip';
    await reveal({ sound, instant: direct, clock: direct ? null : filmClock() });
    if (done) return;   // the route changed meanwhile: bail() has already let go
    finish();
    // keyboard focus moves from the fading overlay to the experiment
    document.getElementById('experiment')?.focus({ preventScroll: true });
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
  // settle. That still leaves 15 s before the handoff.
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
      prepareExperiment: () => filmStarted().then(prepare),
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

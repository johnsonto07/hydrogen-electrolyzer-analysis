// The opening: a sunlit reef that waits for "Dive in", a four-second push into
// the water, then a 16 s film (2H2O -> 2H2 + O2, out through the collection
// tube) that ends on the apparatus. All of it lives in reef/ and runs in a
// same-origin iframe over the page (js/mountReef.js, from the reef kit).
//
// The <head> script decides whether to play (first visit, a reload or ?intro;
// Experiment tab; no reduced motion) and sets html.intro-on. This file mounts
// the reef and hands over to the lab:
//   - the film starts      -> prepare(): build the lab under the overlay, idle
//                             (not during the push, which is drawn on this
//                             page's main thread; the film plays without it)
//   - 0.7 s before the     -> reveal(): the lab starts to draw under the overlay,
//     film's last frame       its camera following the film's pull-back on the
//     (reef/bridge.js),       film's clock; the overlay fades (520 ms) while the
//     or on Skip intro        film runs out, and the camera carries on home
//   - the hash changes     -> the overlay goes at once and the lab shows as usual
// The page under the overlay is inert until the handoff, so Tab and screen
// readers stay in the reef.
import { mountReef } from './mountReef.js';

const KEY = 'h2-intro-seen';
const root = document.documentElement;
const LOAD_LIMIT_MS = 20000;   // the reef page hasn't loaded by then: go straight to the lab

export function markIntroSeen() {
  try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked: it plays again next time */ }
}

// ?reef=light or ?reef=live is passed on to the reef as ?mode= (its renderer
// picks one by itself; this forces it for testing)
function reefUrl() {
  const m = /[?&]reef=(light|live)\b/.exec(location.search);
  return 'reef/embed.html' + (m ? `?mode=${m[1]}` : '');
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

  // the lab takes over in place: called by the reef just before the end of the
  // film or on Skip intro, after prepare()
  async function show({ sound = false } = {}) {
    handing = true;
    await reveal({ sound, instant: false, clock: filmClock() });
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

  // The reef asks for the lab as the dive starts. Building it then would stall
  // the push into the water, so wait until the film is playing (or the visitor
  // skipped), plus a moment for playback to settle.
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
  loadTimer = setTimeout(() => bail('the reef took too long to load'), LOAD_LIMIT_MS);
  return api();
}

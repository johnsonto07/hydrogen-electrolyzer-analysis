// First-visit intro. A blue greeting ("Splitting water with electricity.")
// lifts like a curtain, the formula rises, a lightning bolt drawn live on a
// canvas snakes around the screen and strikes the arrow, and the flash turns
// everything purple. Then scene/introBuild.js takes over in 3D: molecules fly
// into the scene and the parts pop in.
//
// The <head> script decides whether to play (first visit or a reload, no
// reduced motion, Experiment tab) and sets html.intro-on. Any click, key, wheel or touch skips it.
// Everything is driven by one clock, so the whole intro can be paused or
// jumped to a moment (window.__intro, for checking it).
import { sound } from './sound.js';

const KEY = 'h2-intro-seen';
const root = document.documentElement;
const $ = (s) => document.querySelector(s);

// timeline (seconds)
const T_BOLT = 3.6, T_STRIKE = 4.33, T_HIT = 4.4, T_HIT_END = 4.467, T_FLASH = 4.5;
const T_UI = 6.75, T_END = 7.2;
const WORDS = [0.15, 0.23, 0.6, 0.68];
const CURTAIN = [2.2, 3.0];
const FORMULA_AT = 2.6, FORMULA_STEP = 0.07;
const RISE_DUR = 0.85;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const RISE_EASE = 'cubic-bezier(.2,.7,.2,1)';      // the portfolio's --ease
const CURTAIN_EASE = 'cubic-bezier(.7,0,.2,1)';
const rand = (a, b) => a + Math.random() * (b - a);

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

/* ---------------- the bolt ---------------- */
function createBolt(canvas) {
  const ctx = canvas.getContext('2d');
  const glow = document.createElement('canvas'), gctx = glow.getContext('2d');
  const halo = document.createElement('canvas'), hctx = halo.getContext('2d');
  const small = Math.min(innerWidth, innerHeight) < 700;
  let W = 1, H = 1, dpr = 1;
  let guide = [], cum = [], L = 1, snakeL = 1, coarse = [], jumps = [];
  let pts = [], regenAt = -1, branches = [], sparks = [], lastDraw = -1;
  const STEP = 80;

  function resize() {
    W = innerWidth; H = innerHeight;
    dpr = Math.min(devicePixelRatio || 1, small ? 1 : 1.5);   // a lower-resolution bolt on phones
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    glow.width = Math.ceil(W / 3); glow.height = Math.ceil(H / 3);
    halo.width = Math.ceil(W / 10); halo.height = Math.ceil(H / 10);
  }

  function pointAt(s) {
    s = Math.min(Math.max(s, 0), L);
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const a = guide[i - 1], b = guide[i], u = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, tx: (b.x - a.x) / (cum[i] - cum[i - 1] || 1), ty: (b.y - a.y) / (cum[i] - cum[i - 1] || 1) };
  }

  // Route: in from the bottom-left corner, right along the bottom quarter, up the
  // right side to the top-right corner, then straight down-left onto the arrow.
  function plan(arrow) {
    resize();
    guide = [
      [-0.03, 1.0], [0.1, 0.8], [0.33, 0.78], [0.6, 0.765], [0.85, 0.745],
      [0.935, 0.6], [0.94, 0.33], [0.905, 0.11],
    ].map(([x, y]) => ({ x: x * W, y: y * H }));
    const cornerIdx = guide.length - 1;
    guide.push({ x: arrow.x + 4, y: arrow.y - 2 });
    cum = [0];
    for (let i = 1; i < guide.length; i++) cum.push(cum[i - 1] + Math.hypot(guide[i].x - guide[i - 1].x, guide[i].y - guide[i - 1].y));
    L = cum[cum.length - 1];
    snakeL = cum[cornerIdx];
    // coarse guide points with a fixed jag; the fine jag is redrawn ~30 times a second
    coarse = [];
    for (let s = 0; s < L; s += STEP) {
      const p = pointAt(s), j = s > 0 ? rand(-1, 1) * 0.25 * STEP : 0;
      coarse.push({ x: p.x - p.ty * j, y: p.y + p.tx * j, s });
    }
    coarse.push({ x: guide[guide.length - 1].x, y: guide[guide.length - 1].y, s: L });
    // stepped leader: jumps of 55–120 px with small irregular pauses, then the strike in 3 jumps
    jumps = [{ t: 0, s: 0 }];
    let s = 0;
    const steps = [];
    while (s < snakeL) { s = Math.min(snakeL, s + rand(55, 120)); steps.push(s); }
    const w = steps.map(() => rand(0.45, 1.6)), sum = w.reduce((a, b) => a + b, 0);
    let acc = 0;
    steps.forEach((st, i) => { acc += w[i]; jumps.push({ t: (acc / sum) * (T_STRIKE - T_BOLT) * 0.985, s: st }); });
    const strike = L - snakeL;
    [0.38, 0.72, 1].forEach((f, i) => jumps.push({ t: T_STRIKE - T_BOLT + (i + 1) * ((T_HIT - T_STRIKE) / 3), s: snakeL + strike * f }));
  }

  function tipS(T) {
    const tt = T - T_BOLT;
    let s = 0;
    for (const j of jumps) { if (j.t <= tt) s = j.s; else break; }
    return s;
  }

  // midpoint displacement between two points (roughness about 0.2)
  function jag(a, b, depth, out, rough = 0.22) {
    if (depth === 0) { out.push(b); return; }
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const d = rand(-1, 1) * rough * len;
    const m = { x: (a.x + b.x) / 2 - (dy / len) * d, y: (a.y + b.y) / 2 + (dx / len) * d, s: (a.s + b.s) / 2 };
    jag(a, m, depth - 1, out, rough);
    jag(m, b, depth - 1, out, rough);
  }
  function regen(sTip) {
    const list = coarse.filter((c) => c.s < sTip);
    const tp = pointAt(sTip);
    list.push({ x: tp.x + rand(-2, 2), y: tp.y + rand(-2, 2), s: sTip });
    const out = [list[0]];
    for (let i = 1; i < list.length; i++) jag(list[i - 1], list[i], 4, out);
    out.forEach((p) => { p.f = rand(0.82, 1); });          // slight per-segment flicker
    pts = out;
  }

  function branchFrom(p, dir, len, depth) {
    const ang = Math.atan2(dir.y, dir.x) + (Math.random() < 0.5 ? -1 : 1) * rand(0.35, 1.0);
    const end = { x: p.x + Math.cos(ang) * len, y: p.y + Math.sin(ang) * len, s: 0 };
    const out = [p];
    jag({ ...p, s: 0 }, end, 3, out);
    const kids = [];
    if (depth > 0 && Math.random() < 0.6) {
      const mid = out[Math.floor(out.length * rand(0.35, 0.65))];
      kids.push(...branchFrom(mid, { x: Math.cos(ang), y: Math.sin(ang) }, len * rand(0.4, 0.6), depth - 1));
    }
    return [out, ...kids];
  }

  const coreW = (b) => 1.5 + 3.5 * b * b * b;
  function stroke(c, list, style) {
    c.lineCap = 'round'; c.lineJoin = 'miter'; c.miterLimit = 3;
    for (let i = 1; i < list.length; i += 4) {
      const j = Math.min(list.length - 1, i + 4);
      const st = style(list[i]);
      if (st.a <= 0.003) continue;
      c.strokeStyle = st.c; c.globalAlpha = st.a; c.lineWidth = st.w;
      c.beginPath();
      c.moveTo(list[i - 1].x, list[i - 1].y);
      for (let k = i; k <= j; k++) c.lineTo(list[k].x, list[k].y);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  function draw(T, frame) {
    const dt = lastDraw < 0 ? 1 / 60 : Math.min(0.05, Math.max(0, T - lastDraw));
    lastDraw = T;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (T < T_BOLT || T >= T_FLASH) return;
    const hit = T >= T_HIT;
    const fadeOut = hit ? 1 - clamp01((T - T_HIT_END) / (T_FLASH - T_HIT_END)) : 1;
    const sTip = tipS(T);
    if (T - regenAt > 1 / 30 || T < regenAt) { regen(hit ? L : sTip); regenAt = T; }
    if (pts.length < 2) return;
    const tip = pts[pts.length - 1];
    const fall = W / 3;
    const bright = (p) => (hit ? 1 : (0.12 + 0.88 * Math.exp(-(sTip - p.s) / fall)) * p.f);

    // branches and sparks near the tip (only while it's moving)
    if (frame && !hit) {
      if (Math.random() < 0.4) {
        const back = pts.slice(-Math.min(pts.length - 1, 12));
        const p = back[Math.floor(Math.random() * back.length)];
        const q = pointAt(p.s);
        const life = rand(6, 11) / 60;
        branchFrom(p, { x: q.tx, y: q.ty }, rand(40, 95), 1).forEach((b) => branches.push({ pts: b, age: 0, life }));
      }
      const q = pointAt(sTip);
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = rand(40, 220), fw = rand(60, 200);
        sparks.push({ x: tip.x, y: tip.y, vx: Math.cos(a) * sp + q.tx * fw, vy: Math.sin(a) * sp + q.ty * fw, age: 0, life: rand(0.15, 0.35) });
      }
    }
    branches.forEach((b) => { b.age += dt; });
    branches = branches.filter((b) => b.age < b.life);
    sparks.forEach((p) => { p.age += dt; p.vy += 520 * dt; p.x += p.vx * dt; p.y += p.vy * dt; });
    sparks = sparks.filter((p) => p.age < p.life);

    ctx.globalCompositeOperation = 'lighter';
    // ambient blue light that follows the tip; a big spike on the hit
    const amb = (x, y, r, color, a) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${color},${a})`);
      g.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    };
    if (hit) {
      amb(tip.x, tip.y, Math.max(W, H) * 0.7, '90,150,255', 0.8 * fadeOut);
      ctx.fillStyle = `rgba(50,100,225,${0.14 * fadeOut})`;
      ctx.fillRect(0, 0, W, H);
    } else {
      amb(tip.x, tip.y, Math.max(W, H) * 0.3, '59,114,224', 0.26);
      amb(tip.x, tip.y, 70, '120,170,255', 0.3);
    }

    // glow: drawn small and scaled up, which blurs it cheaply on every browser
    for (const [c, el, scale, wMul, alpha] of [[gctx, glow, 3, 5, hit ? 0.6 : 0.5], [hctx, halo, 10, 7, hit ? 0.26 : 0.14]]) {
      c.setTransform(1 / scale, 0, 0, 1 / scale, 0, 0);
      c.globalCompositeOperation = 'source-over';
      c.clearRect(0, 0, W, H);
      c.globalCompositeOperation = 'lighter';
      stroke(c, pts, (p) => { const b = bright(p); return { c: '#3b72e0', a: alpha * b * fadeOut, w: (hit ? 3.8 : coreW(b)) * wMul }; });
      branches.forEach((br) => { const k = 1 - br.age / br.life; stroke(c, br.pts, () => ({ c: '#3b72e0', a: alpha * 0.7 * k, w: 1.6 * wMul })); });
      ctx.drawImage(el, 0, 0, W, H);
    }
    // core
    stroke(ctx, pts, (p) => { const b = bright(p); return { c: '#eef5ff', a: Math.min(1, b * 1.05) * fadeOut, w: hit ? 3.8 : coreW(b) }; });
    branches.forEach((br) => {
      const k = 1 - br.age / br.life;
      stroke(ctx, br.pts, () => ({ c: '#eef5ff', a: 0.85 * k, w: 0.6 + 1.0 * k }));
    });
    ctx.lineCap = 'round';
    sparks.forEach((p) => {
      const k = 1 - p.age / p.life;
      ctx.strokeStyle = `rgba(225,238,255,${0.9 * k})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.014, p.y - p.vy * 0.014);
      ctx.stroke();
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  return { plan, draw, resize };
}

/* ---------------- the intro ---------------- */
export function createIntro() {
  if (!root.classList.contains('intro-on')) { retire(); return null; }
  window.__introOn = true;
  const greet = $('[data-intro-greet]'), greetIn = greet.firstElementChild, greetP = greet.querySelector('p');
  const words = [...greet.querySelectorAll('.rise > span')];
  const formula = $('[data-intro-formula]');
  const terms = [...formula.querySelectorAll('.term')];
  const termSpans = terms.map((t) => t.firstElementChild);
  const flashEl = $('[data-intro-flash]');
  const ringEl = $('[data-intro-ring]');
  const bolt = createBolt($('[data-intro-fx]'));

  let build = null;          // the 3D half, once the scene exists
  let ready = false;
  // the clock is wall time since the intro began, like the Web Animations below
  let t = 0, wait = 0, t0 = performance.now(), paused = false, done = false, raf = 0;
  let planned = false, spawned = false, arrow = { x: innerWidth / 2, y: innerHeight / 2 };
  const fired = new Set();
  const play = (name, ...args) => sound.play(name, ...args);
  const cues = [
    [0.15, () => play('whoosh', 0.7)], [CURTAIN[0], () => play('whoosh', 0.8)],
    [T_BOLT, () => play('crackle', T_HIT - T_BOLT)], [T_HIT, () => play('zap')], [T_FLASH, () => play('boom')],
  ];

  // The words, the curtain and the formula are Web Animations of transforms, so
  // they stay smooth while the 3D scene loads and compiles behind them.
  const anims = [];
  const anim = (node, from, to, at, dur, easing) => {
    anims.push(node.animate([{ transform: from }, { transform: to }], { duration: dur * 1000, delay: at * 1000, easing, fill: 'both' }));
  };
  words.forEach((w, i) => anim(w, 'translateY(125%)', 'translateY(0)', WORDS[i], RISE_DUR, RISE_EASE));
  // curtain: the screen slides up while its content slides down inside it, so the
  // bottom edge sweeps up over a background that stays put, and the words lift 22vh
  const cDur = CURTAIN[1] - CURTAIN[0];
  anim(greet, 'translateY(0)', 'translateY(-100%)', CURTAIN[0], cDur, CURTAIN_EASE);
  anim(greetIn, 'translateY(0)', 'translateY(100%)', CURTAIN[0], cDur, CURTAIN_EASE);
  anim(greetP, 'translateY(0)', 'translateY(-22vh)', CURTAIN[0], cDur, CURTAIN_EASE);
  termSpans.forEach((sp, i) => anim(sp, 'translateY(125%)', 'translateY(0)', FORMULA_AT + i * FORMULA_STEP, RISE_DUR, RISE_EASE));
  const holdAnims = (T) => anims.forEach((a) => { a.pause(); a.currentTime = Math.max(0, T * 1000); });
  const playAnims = () => anims.forEach((a) => { if (a.currentTime < a.effect.getComputedTiming().endTime) a.play(); });

  function centers() {
    return terms.map((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  }
  function fontPx() { return parseFloat(getComputedStyle(formula).fontSize) || 94; }

  function render(T, frame) {
    // the hit jolts the formula
    formula.style.transform = T >= T_HIT && T < T_FLASH ? `translate(${rand(-3, 3)}px, ${rand(-3, 3)}px)` : '';
    formula.style.opacity = String(1 - clamp01((T - 4.43) / 0.06));   // fades under the flash

    if (!planned && T >= T_BOLT - 0.05) {
      planned = true;
      const cs = centers();
      arrow = cs[1];
      bolt.plan(arrow);
      flashEl.style.setProperty('--fx', `${arrow.x}px`);
      flashEl.style.setProperty('--fy', `${arrow.y}px`);
    }
    if (planned) bolt.draw(T, frame);
    // a thin lavender shockwave ring from the arrow after the flash
    const ru = clamp01((T - T_FLASH) / 0.55);
    if (T >= T_FLASH && ru < 1) {
      const R = 0.26 * Math.max(innerWidth, innerHeight * 0.9) * (1 - Math.pow(1 - ru, 6));
      ringEl.style.cssText = `display:block;left:${arrow.x - R}px;top:${arrow.y - R}px;width:${2 * R}px;height:${2 * R}px;opacity:${Math.pow(1 - ru, 2.5)}`;
    } else ringEl.style.display = 'none';
    // the flash: rises on the hit, then the 3D flash takes over under it at 4.5 s
    const fk = T < 4.42 ? 0 : T < 4.47 ? easeOut((T - 4.42) / 0.05) : T < T_FLASH ? 1 : 0;
    flashEl.style.opacity = String(fk);
    root.classList.toggle('intro-purple', T >= T_FLASH);
    if (build) {
      if (!spawned && T >= T_HIT) {
        spawned = true;
        build.spawn({ terms: centers(), arrow, fontPx: fontPx() });
      }
      build.update(T, (name, ...a) => play(name, ...a));
    }
    root.classList.toggle('intro-ui', T >= T_UI);
  }

  function tick(now) {
    raf = 0;
    if (done) return;
    if (!paused) t = Math.max(t, (now - t0) / 1000);
    // hold just before the bolt until the 3D scene is ready
    let T = t - wait;
    if (!ready && T > T_BOLT - 0.02) { wait += T - (T_BOLT - 0.02); T = T_BOLT - 0.02; }
    if (!paused) for (const [at, fn] of cues) if (T >= at && !fired.has(at)) { fired.add(at); fn(); }
    render(T, !paused);
    if (T >= T_END) { finish(false); return; }
    raf = requestAnimationFrame(tick);
  }

  const SKIP_ON = ['pointerdown', 'keydown', 'wheel', 'touchmove'];
  const skip = () => finish(true);
  function finish(skipped) {
    if (done) return;
    done = true;
    if (raf) cancelAnimationFrame(raf);
    SKIP_ON.forEach((e) => removeEventListener(e, skip, true));
    markIntroSeen();
    build?.finish();
    window.__introOn = false;
    const clear = () => {
      root.classList.remove('intro-on', 'intro-ui', 'intro-out', 'intro-purple');
      anims.forEach((a) => a.cancel());
      retire();
    };
    // the skip button fades out with the rest, but can't take focus meanwhile
    const skipBtn = $('[data-intro-skip]');
    if (skipBtn) skipBtn.inert = true;
    if (skipped) {
      root.classList.add('intro-ui', 'intro-out');
      setTimeout(clear, 380);
    } else clear();
    listeners.forEach((fn) => fn(skipped));
  }

  SKIP_ON.forEach((e) => addEventListener(e, skip, { capture: true, passive: true }));
  $('[data-intro-skip]').addEventListener('click', skip);
  addEventListener('resize', () => { if (planned && !done) bolt.plan(arrow = centers()[1]); });
  const listeners = new Set();
  raf = requestAnimationFrame(tick);

  const api = {
    // the scene exists: hand the 3D half its parts (hidden until their cue)
    attach(scene) {
      if (done) return;
      build = scene.intro();
      ready = true;
    },
    abort() { ready = true; finish(true); },
    onDone(fn) { if (done) fn(true); else listeners.add(fn); },
    get done() { return done; },
    // for checking the intro: pause, or jump to a moment on the timeline
    get T() { return t - wait; },
    pause() { paused = true; anims.forEach((a) => a.pause()); },
    resume() { t0 = performance.now() - t * 1000; paused = false; playAnims(); },
    seek(T) {
      paused = true;
      if (T < T_BOLT) wait = 0;
      t = T + wait;
      for (const [at] of cues) if (at <= T) fired.add(at);
      holdAnims(T);
      render(T, true);
    },
    skip,
  };
  window.__intro = api;
  return api;
}

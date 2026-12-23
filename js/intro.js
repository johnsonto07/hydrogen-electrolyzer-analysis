// The opening: hydrogen bubbles rising on a dark page, the title on
// the left and one large bubble on the right that is a button. Click it and the film bursts from that point, then
// the opening grows to show the live 3D experiment underneath (about 0.8 s).
//
// The <head> script in index.html decides whether it plays (every time the
// site is opened or reloaded; no reduced motion; no #section link) and sets html.intro-on. This file
// draws the bubbles (2D canvas, no libraries) and hands over to the lab:
//   - soon after the first frame -> prepare(): build the lab under the overlay
//   - the pop -> reveal({ instant }): the lab draws its first frame, and only
//     then does the opening grow, so it never opens on an empty page. If the lab
//     isn't ready yet, the bubble wobbles with "Loading…" until it is.
//   - "Read the findings", or any other change of the hash -> the overlay goes at once
//   - an error, or a lab that takes over LOAD_LIMIT_MS -> the same
// The page underneath is inert until the end, so Tab and screen readers stay here.
//
// The earlier opening (a reef and a film) is still in reef/ and js/mountReef.js,
// but nothing loads it. The whole site as it was is on the branch saved/shark-intro.

const root = document.documentElement;
const LOAD_LIMIT_MS = 10000;
// the pop, in ms from its first frame
const STRETCH = 90, BURST = 150, GROW = 540, POP = STRETCH + BURST + GROW, DROPS_END = POP + 90;
const TAU = Math.PI * 2;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/* ---------- drawing a bubble, once, into a sprite ---------- */
// A soap film seen from the front: the colours come from thin-film interference
// (the film is thicker towards the bottom, with some swirl) and the rim is
// brighter because light reflects more at a grazing angle.
function filmSprite(size, { iridescence, body, rim }) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), px = img.data;
  const R = size / 2 - 1.5, N = 1.33, LAV = [0.79, 0.72, 0.95], WAVE = [640, 540, 460];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5 - size / 2) / R, y = (j + 0.5 - size / 2) / R, r = Math.hypot(x, y);
      if (r > 1.02) continue;
      const z = Math.sqrt(Math.max(0, 1 - r * r));
      const wx = x + 0.28 * Math.sin(3.1 * y + 0.6), wy = y + 0.24 * Math.sin(2.7 * x + 1.9);
      const swirl = Math.sin(4.2 * wx + 2.6 * wy) + 0.55 * Math.sin(7.3 * wy - 3.4 * wx + 1.2);
      const nm = 330 + 170 * y + 62 * swirl;
      const inside = Math.sqrt(1 - (1 - z * z) / (N * N));
      const edge = (1 - z) ** 2.6;
      const a = (body + (rim - body) * edge) * (1 - smooth(0.985, 1.006, r));
      const k = (j * size + i) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const s = Math.sin((TAU * N * nm * inside) / WAVE[ch]) ** 2;
        px[k + ch] = 255 * clamp(LAV[ch] * (1 - iridescence) + (0.3 + 0.85 * s) * iridescence + edge * 0.12);
      }
      px[k + 3] = 255 * clamp(a);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
// The reflections: a curved window up on the left, its fainter mirror image low
// on the right, and a small bright spot. Kept apart from the film, which turns.
function lightSprite(size, strength = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), px = img.data, R = size / 2 - 1.5;
  const arc = (r, th, r0, w, th0, span) => {
    const d = Math.abs(Math.atan2(Math.sin(th - th0), Math.cos(th - th0)));
    return Math.exp(-(((r - r0) / w) ** 2)) * (1 - smooth(span * 0.45, span, d));
  };
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5 - size / 2) / R, y = (j + 0.5 - size / 2) / R, r = Math.hypot(x, y);
      if (r > 1) continue;
      const th = Math.atan2(y, x);
      const v = 0.82 * arc(r, th, 0.84, 0.05, -2.3, 0.62)
        + 0.3 * arc(r, th, 0.87, 0.035, 0.85, 0.75)
        + 0.95 * Math.exp(-(((x - 0.47) ** 2 + (y + 0.6) ** 2) / 0.0011));
      const k = (j * size + i) * 4;
      px[k] = 248; px[k + 1] = 244; px[k + 2] = 255;
      px[k + 3] = 255 * clamp(v * strength);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/* ---------- the overlay ---------- */
const MARKUP = `
  <canvas class="intro-canvas" aria-hidden="true"></canvas>
  <div class="intro-copy">
    <div>
      <h1 class="intro-title"><span>Splitting water</span> <span>with electricity</span></h1>
      <p class="intro-line">I built an electrolysis cell, ran 18 trials, and got up to 88% of the current out as hydrogen.</p>
      <a class="intro-link" href="#findings">Read the findings</a>
    </div>
    <button type="button" class="intro-bubble"><span data-label>Check out the experiment</span></button>
    <p class="intro-by">Johnson To, Chemical Engineering at UC Berkeley</p>
  </div>`;

// prepare(): build the lab (resolves once it can draw). reveal({ instant }): show
// it and resolve once its first frame is on screen.
export function createIntro({ prepare, reveal }) {
  if (!root.classList.contains('intro-on')) return null;
  window.__introOn = true;

  const listeners = new Set();
  const page = [...document.body.children];
  let done = false, closed = false;

  // the site takes over: cards come in (.intro-ui, css), everything works again
  function finish() {
    if (done) return;
    done = true;
    window.__introOn = false;
    removeEventListener('hashchange', onHash);
    page.forEach((el) => { el.inert = false; });
    listeners.forEach((fn) => fn());
    root.classList.add('intro-ui');
    setTimeout(() => root.classList.remove('intro-on', 'intro-ui'), 1400);
  }

  const api = {
    onDone(fn) { if (done) fn(); else listeners.add(fn); },
    get done() { return done; },
    abort() { bail(); },
  };
  window.__intro = api;   // for checks from the console or a test

  let overlay = null, view = null;
  // gone at once; the lab carries on building and shows when it's ready
  function bail(why) {
    if (why) console.warn('Intro:', why);
    if (done) { close(); return; }
    finish();
    Promise.resolve().then(() => reveal({ instant: true })).catch((err) => console.warn('The lab could not start.', err));
    if (!overlay) return;
    overlay.classList.add('is-leaving');
    setTimeout(close, 220);
  }
  function close() {
    if (closed) return;
    closed = true;
    view?.stop();
    overlay?.remove();
  }
  function onHash() { bail(); }
  addEventListener('hashchange', onHash);

  try {
    overlay = document.createElement('section');
    overlay.className = 'intro';
    overlay.setAttribute('aria-label', 'Introduction');
    overlay.innerHTML = MARKUP;
    page.forEach((el) => { el.inert = true; });
    document.body.append(overlay);
    view = createView({ overlay, prepare, reveal, finish, close, bail });
  } catch (err) {
    bail(err);
  }
  return api;
}

function createView({ overlay, prepare, reveal, finish, close, bail }) {
  const canvas = overlay.querySelector('.intro-canvas');
  const button = overlay.querySelector('.intro-bubble');
  const label = overlay.querySelector('[data-label]');
  const g = canvas.getContext('2d');
  const film = filmSprite(820, { iridescence: 0.62, body: 0.07, rim: 0.95 });
  const light = lightSprite(820);
  const small = filmSprite(96, { iridescence: 0.22, body: 0.05, rim: 0.85 });
  small.getContext('2d').drawImage(lightSprite(96, 0.9), 0, 0);

  let W = 0, H = 0, dpr = 1, big = { x: 0, y: 0, r: 1 }, bubbles = [], words = [], glowR = 1;
  let raf = 0, last = 0, time = 0, stopped = false;
  let hover = 0, kick = 0, kickAt = 0;
  let pop = null, triggered = false, loading = false;

  /* ---------- small bubbles ---------- */
  function spawn(anywhere) {
    const near = Math.random();              // 0: far and small, 1: close
    const r = 2 + 13 * near ** 3.2;
    return {
      r, x: Math.random() * W, y: anywhere ? Math.random() * (H + 40) : H + r + Math.random() * 60,
      v: 13 + 3.4 * r + Math.random() * 10,   // bigger ones rise faster
      sway: 2 + Math.random() * (3 + r * 0.6), f: 0.5 + Math.random() * 0.9, ph: Math.random() * TAU,
      a: 0.28 + 0.5 * near,
    };
  }
  function resize() {
    W = overlay.clientWidth; H = overlay.clientHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const o = overlay.getBoundingClientRect(), b = button.getBoundingClientRect();
    big = { x: b.left - o.left + b.width / 2, y: b.top - o.top + b.height / 2, r: b.width / 2 };
    glowR = Math.hypot(W, H) * 0.62;
    overlay.style.setProperty('--glow-x', `${big.x}px`);
    overlay.style.setProperty('--glow-y', `${big.y}px`);
    overlay.style.setProperty('--glow-r', `${glowR}px`);
    words = [...overlay.querySelectorAll('h1, p, a')].map((el) => {
      const w = document.createRange(); w.selectNodeContents(el);
      const t = w.getBoundingClientRect();
      return { x0: t.left - o.left, x1: t.right - o.left, y0: t.top - o.top, y1: t.bottom - o.top };
    });
    const n = Math.round(clamp((W * H) / 17000, 24, 84));
    while (bubbles.length < n) bubbles.push(spawn(true));
    bubbles.length = n;
  }
  function drawSmall(dt) {
    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      b.y -= b.v * dt;
      if (b.y < -b.r * 2) { bubbles[i] = spawn(false); continue; }
      const x = b.x + Math.sin(time * b.f * TAU * 0.5 + b.ph) * b.sway;
      const s = 1 + 0.05 * Math.sin(time * 5 * b.f + b.ph);
      // fainter behind the big bubble and the text, so the words stay easy to read
      let over = 1 - 0.7 * (1 - smooth(big.r * 0.8, big.r * 1.05, Math.hypot(x - big.x, b.y - big.y)));
      for (const w of words) {
        const away = Math.hypot(Math.max(w.x0 - x, 0, x - w.x1), Math.max(w.y0 - b.y, 0, b.y - w.y1));
        over = Math.min(over, 0.22 + 0.78 * smooth(b.r, b.r + 26, away));
      }
      g.globalAlpha = b.a * over;
      g.drawImage(small, x - b.r * s, b.y - b.r / s, 2 * b.r * s, (2 * b.r) / s);
    }
    g.globalAlpha = 1;
  }

  /* ---------- the big bubble ---------- */
  function shape(stretch = 0) {
    const since = (performance.now() - kickAt) / 1000;
    const ring = kick * Math.exp(-3.2 * since) * Math.sin(since * 21);
    const idle = (loading ? 0.02 : 0.008) * Math.sin(time * (loading ? 5.2 : 1.7));
    const e = idle + ring, s = 1 + 0.025 * hover + stretch;
    return { rx: big.r * s * (1 + e), ry: big.r * s * (1 - e), y: big.y + 3 * Math.sin(time * 0.9) };
  }
  function drawBig(q) {
    const glow = g.createRadialGradient(big.x, q.y, big.r * 0.55, big.x, q.y, big.r * 1.7);
    glow.addColorStop(0, 'rgba(141,109,179,.20)');
    glow.addColorStop(1, 'rgba(141,109,179,0)');
    g.fillStyle = glow;
    g.fillRect(big.x - big.r * 1.7, q.y - big.r * 1.7, big.r * 3.4, big.r * 3.4);
    g.save();
    g.translate(big.x, q.y);
    g.save();
    g.scale(q.rx, q.ry);
    g.rotate(0.35 * Math.sin(time * 0.23));   // the film drifts around the bubble
    g.drawImage(film, -1, -1, 2, 2);
    g.restore();
    g.drawImage(light, -q.rx, -q.ry, q.rx * 2, q.ry * 2);
    g.restore();
  }

  /* ---------- the pop ---------- */
  function startPop(point) {
    const q = shape();
    // where the film breaks: the click, or the bright spot for the keyboard
    const at = point || { x: big.x - big.r * 0.45, y: q.y - big.r * 0.5 };
    const far = Math.hypot(Math.max(big.x, W - big.x), Math.max(q.y, H - q.y)) + 8;
    const drops = [];
    for (let i = 0; i < 26; i++) {
      const th = (i / 26) * TAU + Math.random() * 0.2;
      const x = big.x + Math.cos(th) * big.r * 0.98, y = q.y + Math.sin(th) * big.r * 0.98;
      const v = 130 + Math.random() * 300;
      const push = Math.atan2(y - at.y, x - at.x);   // thrown away from the break
      drops.push({
        x, y, r: 1 + Math.random() * 2.4, vx: Math.cos(push) * v, vy: Math.sin(push) * v - 40,
        t0: STRETCH + BURST * clamp(Math.hypot(x - at.x, y - at.y) / (2 * big.r)), life: 260 + Math.random() * 260,
      });
    }
    pop = { t0: performance.now(), at, far, drops, y: q.y, handed: false };
  }
  function drawPop(now, dt) {
    const t = now - pop.t0;
    g.globalCompositeOperation = 'source-over';
    // the page's background, now on the canvas so that a hole can be cut in it
    const bg = g.createRadialGradient(big.x, big.y, 0, big.x, big.y, glowR);
    bg.addColorStop(0, '#2a1d42'); bg.addColorStop(0.5, '#1a1229'); bg.addColorStop(1, '#0f0b16');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    overlay.classList.add('is-popping');   // the overlay drops its own background; the text fades
    drawSmall(dt);

    const st = clamp(t / STRETCH), bu = clamp((t - STRETCH) / BURST), gr = clamp((t - STRETCH - BURST) / GROW);
    const q = shape(0.045 * Math.sin((st * Math.PI) / 2));
    const R = big.r * 1.045;
    if (bu < 1) {
      drawBig(q);
      if (bu > 0) {
        // the film draws back from the break: what's behind it shows through
        const hr = 2.05 * R * bu;
        g.save();
        g.beginPath(); g.ellipse(big.x, q.y, q.rx, q.ry, 0, 0, TAU); g.clip();
        g.globalCompositeOperation = 'destination-out';
        g.fillStyle = '#000';
        g.beginPath(); g.arc(pop.at.x, pop.at.y, hr, 0, TAU); g.fill();
        g.globalCompositeOperation = 'source-over';
        g.strokeStyle = `rgba(240,232,255,${0.9 * (1 - bu * 0.5)})`;
        g.lineWidth = 2.5;
        g.beginPath(); g.arc(pop.at.x, pop.at.y, hr, 0, TAU); g.stroke();
        g.restore();
      }
    } else {
      const r = R + (pop.far - R) * easeInOut(gr), fade = 1 - gr;
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = '#000';
      g.beginPath(); g.arc(big.x, pop.y, r, 0, TAU); g.fill();
      g.globalCompositeOperation = 'source-over';
      g.lineWidth = 14; g.strokeStyle = `rgba(185,163,214,${0.16 * fade})`;
      g.beginPath(); g.arc(big.x, pop.y, r + 6, 0, TAU); g.stroke();
      g.lineWidth = 1.75; g.strokeStyle = `rgba(232,222,250,${0.75 * fade})`;
      g.beginPath(); g.arc(big.x, pop.y, r, 0, TAU); g.stroke();
    }
    for (const d of pop.drops) {
      const s = (t - d.t0) / 1000, k = (t - d.t0) / d.life;
      if (k <= 0 || k >= 1) continue;
      const slow = (1 - Math.exp(-4 * s)) / 4;   // the air slows them
      g.fillStyle = `rgba(226,214,248,${0.85 * (1 - k)})`;
      g.beginPath();
      g.arc(d.x + d.vx * slow, d.y + d.vy * slow + 420 * s * s, d.r * (1 - 0.4 * k), 0, TAU);
      g.fill();
    }
    if (!pop.handed && gr > 0.55) {
      pop.handed = true;
      finish();                                  // the cards come in as the opening reaches them
      document.getElementById('experiment')?.focus({ preventScroll: true });
    }
    if (t >= DROPS_END) close();
  }

  /* ---------- the loop ---------- */
  function frame(now) {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    time += dt;
    hover += ((button.matches(':hover') || button.matches(':focus-visible') ? 1 : 0) - hover) * Math.min(1, dt * 9);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (pop) drawPop(performance.now(), dt);
    else { drawSmall(dt); drawBig(shape()); }
  }
  function play() { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(frame); }
  function onVisible() {
    if (!document.hidden) play();
    else if (!pop) cancelAnimationFrame(raf);
  }

  /* ---------- what sets it off ---------- */
  let prepared = null;
  const ready = () => (prepared ||= Promise.resolve().then(prepare));

  async function trigger(point) {
    if (triggered) return;
    triggered = true;
    kick = 0.035; kickAt = performance.now();
    const wait = setTimeout(() => {
      loading = true;
      label.textContent = 'Loading…';
      button.setAttribute('aria-busy', 'true');
    }, 180);
    let limit = 0;
    try {
      await Promise.race([
        ready().then(() => reveal({ instant: true })),
        new Promise((_, no) => { limit = setTimeout(() => no(new Error('the lab took too long to load')), LOAD_LIMIT_MS); }),
      ]);
      if (!stopped) startPop(point);
    } catch (err) {
      if (!stopped) bail(err);
    } finally {
      clearTimeout(wait); clearTimeout(limit);
    }
  }
  function onClick(e) {
    const o = overlay.getBoundingClientRect();
    trigger(e.detail ? { x: e.clientX - o.left, y: e.clientY - o.top } : null);
  }
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('a, button')) return;
    if (['Enter', ' ', 'ArrowDown', 'PageDown', 'Escape'].includes(e.key)) { e.preventDefault(); trigger(null); }
  }
  function onWheel(e) { if (e.deltaY > 4 && !e.ctrlKey) trigger(null); }
  let touchY = null;
  function onTouchStart(e) { touchY = e.touches.length === 1 ? e.touches[0].clientY : null; }
  function onTouchMove(e) { if (touchY !== null && touchY - e.touches[0].clientY > 36) trigger(null); }

  button.addEventListener('click', onClick);
  button.addEventListener('pointerenter', () => { if (!triggered) { kick = 0.014; kickAt = performance.now(); } });
  overlay.addEventListener('wheel', onWheel, { passive: true });
  overlay.addEventListener('touchstart', onTouchStart, { passive: true });
  overlay.addEventListener('touchmove', onTouchMove, { passive: true });
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisible);
  const sized = new ResizeObserver(() => { if (!pop) resize(); });
  sized.observe(overlay);
  sized.observe(button);
  resize();
  document.fonts?.ready.then(() => { if (!stopped && !pop) resize(); });
  play();
  // build the lab once this screen has had a moment to draw
  const early = setTimeout(() => ready().catch((err) => { if (!stopped) bail(err); }), 350);

  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      clearTimeout(early);
      sized.disconnect();
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}

/* The opaque layer stays over the held lab until reveal() has painted it. */
const root = document.documentElement;
const tau = 2 * Math.PI;
const random = Math.random;

export function markIntroSeen() {
  try { localStorage.setItem('h2-intro-seen', '1'); } catch { /* private browsing */ }
}

// Paint once per size. The two sides of the film reflect the same light
// at different intensities, with colour concentrated at grazing angles.
function film(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  c.translate(size / 2, size / 2);
  c.scale(size / 210, size / 210);
  const disk = (fill) => {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(0, 0, 100, 0, tau);
    c.fill();
  };
  const wash = c.createRadialGradient(-8,-15,0,0,0,100);
  ['#efdfff08','#644f9707','#10072138','#9c8acc2a','#ebddff12','#ffffff79']
    .forEach((color,i) => wash.addColorStop([0,.48,.79,.94,.985,1][i],color));
  disk(wash);
  const rim = c.createConicGradient(.25,0,0);
  ['#989aff','#82eeff','#ffc2ce','#9072ee','#eb9bff','#afffff','#f8eeff','#ffb1d2','#989aff']
    .forEach((color,i) => rim.addColorStop(i/8,color));
  const edge = c.createRadialGradient(0,0,67,0,0,100);
  [0,.16,.26,.09,.88].forEach((alpha,i) =>
    edge.addColorStop([0,.54,.84,.96,1][i], 'rgba(255,255,255,'+alpha+')'));
  c.globalCompositeOperation = 'destination-over';
  disk(edge);
  c.globalCompositeOperation = 'source-atop';
  c.globalAlpha = .53;
  disk(rim);
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  // Tapered reflections, in polar coordinates.
  function shine(angle, span, radius, width, color) {
    c.save();
    c.rotate(angle);
    const light = c.createLinearGradient(0,-radius*Math.sin(span),0,radius*Math.sin(span));
    light.addColorStop(0,'transparent');
    light.addColorStop(.48,color);
    light.addColorStop(1,'transparent');
    c.fillStyle = light;
    c.beginPath();
    for (const side of [1,-1]) {
      for (let i=0;i<=64;i++) {
        const u = side*(i/32-1), r = radius + side*width*(1-u*u);
        c.lineTo(r*Math.cos(u*span), r*Math.sin(u*span));
      }
    }
    c.fill();
    c.restore();
  }
  shine(3.96,.75,88,9,'#c5ceff50');
  shine(3.93,.39,90,2.7,'#fffcfffc');
  shine(3.49,.105,92,1.45,'#edffffdf');
  shine(4.38,.21,92,1,'#fff3ffc9');
  shine(4.16,.63,99,.8,'#ffffff');
  shine(5.68,.57,96,1.8,'#ffbadb9c');
  shine(.92,.65,87,8,'#b499ff3f');
  shine(.83,.44,93,2,'#bcffffd4');
  shine(1.31,.25,95,1,'#ffddfcda');
  shine(2.34,.39,97,1.4,'#e6bbffbd');
  return canvas;
}

function effervescence(canvas) {
  const c = canvas.getContext('2d'), sprite = film(96);
  let w, h, bubbles, last = 0, frame;
  function resize() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const scale = Math.min(2,devicePixelRatio);
    canvas.width = w*scale;
    canvas.height = h*scale;
    c.setTransform(scale,0,0,scale,0,0);
    bubbles = Array.from({length: Math.min(105, 30+w*h/16000)}, () => {
      const size = 3 + 18*random()**2.6;
      return { x:random()*w, y:random()*(h+50), size, phase:random()*tau,
        speed: 6+random()*10+size*.83, drift: 3+random()*9, alpha: .28+random()*.58 };
    });
  }
  function draw(now) {
    const dt = Math.min(.06,(now-last)/1000);
    last = now;
    c.clearRect(0,0,w,h);
    for (const b of bubbles) {
      b.y -= dt*b.speed;
      if (b.y < -25) { b.y = h+25; b.x = random()*w; }
      const x = b.x+b.drift*Math.sin(b.phase+now*.00005*b.speed);
      c.globalAlpha = b.alpha * (w > 720 && x < w*.58 && x > w*.055 ? .16 : .8);
      c.drawImage(sprite,x,b.y,b.size,b.size);
    }
    frame = requestAnimationFrame(draw);
  }
  resize();
  addEventListener('resize',resize);
  draw(performance.now());
  return () => { cancelAnimationFrame(frame); removeEventListener('resize',resize); };
}

export function createIntro({ prepare, reveal }) {
  if (!root.classList.contains('intro-on')) return null;
  const overlay = document.createElement('div');
  overlay.className = 'h2-intro';
  overlay.innerHTML = `
    <div class="h2-veil">
      <canvas aria-hidden="true"></canvas>
      <div class="h2-copy">
        <h1>Splitting water<br>with electricity.</h1>
        <p>I built an electrolysis cell and measured the hydrogen it made.</p>
        <a href="#findings">Read the findings</a>
      </div>
      <button type="button"><span aria-live="polite"><svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M10 10 16 29 19 21 27 18Z" fill="#b9a3d640"/>
          <path d="M8 3 9 6M2 10 5 11M4 4 6 6M14 6 16 3M6 16 3 18"/>
        </svg><strong>Click to pop</strong><small>See the experiment</small></span></button>
    </div>`;
  const veil = overlay.firstElementChild;
  const button = veil.querySelector('button');
  const label = button.querySelector('span');
  const link = veil.querySelector('a');
  if (window.matchMedia?.('(pointer: coarse)').matches) {
    veil.querySelector('strong').textContent = 'Tap to pop';
  }
  const page = [...document.body.children].filter(el => !el.inert);
  const surface = film(900);
  surface.setAttribute('aria-hidden','true');
  button.prepend(surface);
  document.body.append(overlay);
  const stop = effervescence(veil.firstElementChild);
  page.forEach(el => { el.inert = true; });
  window.__introOn = true;
  const events = new AbortController();
  const { signal } = events;
  const listeners = new Set();
  let done = false, busy = false, frame, loading, ready, shown;
  const warm = () => ready ??= Promise.resolve().then(prepare);
  const show = () => shown ??= warm().then(() => reveal({ instant: true }));
  function failure(error) {
    console.warn('Could not load the experiment.', error);
    const fallback = document.querySelector('[data-fallback]');
    if (fallback) {
      fallback.hidden = false;
      const message = fallback.querySelector('p');
      if (message) message.innerHTML = 'The experiment could not load. Please reload or <a href="#findings">read the findings</a>.';
    }
    const run = document.querySelector('[data-trial-run]');
    if (run) run.hidden = true;
    finish();
  }
  function finish() {
    if (done) return;
    done = true;
    window.__introOn = false;
    events.abort();
    stop();
    cancelAnimationFrame(frame);
    clearTimeout(loading);
    overlay.remove();
    page.forEach(el => { el.inert = false; });
    markIntroSeen();
    root.classList.add('intro-ui');
    setTimeout(() => root.classList.remove('intro-on','intro-ui'), 600);
    listeners.forEach(fn => fn());
    listeners.clear();
  }
  function abort() {
    if (done) return;
    // Release the route immediately. Unhold the scene even on a trip to
    // Findings so that returning to Experiment works during a slow load.
    show().catch(failure);
    finish();
  }
  function burst(px,py) {
    const box = button.getBoundingClientRect();
    const cx = box.left+box.width/2, cy = box.top+box.height/2, radius = box.width/2;
    const x = px ?? cx, y = py ?? cy;
    const far = Math.hypot(Math.max(cx,innerWidth-cx),Math.max(cy,innerHeight-cy))+5;
    const drops = Array.from({length: 11}, (_,i) => {
      const dot = document.createElement('i');
      const a = tau*(i+random()*.55)/11, v = radius*(1.1+random()*1.2);
      dot.style.width = (2+random()*5)+'px';
      overlay.append(dot);
      return { dot, dx: v*Math.cos(a), dy: v*Math.sin(a) };
    });
    const start = performance.now();
    const clamp = n => Math.min(1,Math.max(0,n));
    function tick(now) {
      const t = now-start;
      const stretch = Math.sin(Math.PI*clamp(t/150));
      button.style.transform = `scale(${1-.042*stretch},${1+.064*stretch})`;
      label.style.opacity = 1-clamp(t/125);
      if (t>120) {
        // The puncture reaches the rim, then the entire aperture expands.
        const p = clamp((t-120)/160), q = clamp((t-280)/540);
        const r = radius*p+(far-radius)*q*q*(3-2*q);
        const mask = `radial-gradient(circle at ${x+(cx-x)*p}px ${y+(cy-y)*p}px, transparent ${r}px, black ${r+1.5}px)`;
        veil.style.maskImage = veil.style.webkitMaskImage = mask;
        surface.style.opacity = 1-p**3;
        const u = clamp((t-120)/620), d = 1-(1-u)**2;
        for (const {dot,dx,dy} of drops) {
          dot.style.transform = `translate(${x+dx*d}px,${y+dy*d+90*u*u}px) scale(${1-u*.7})`;
          dot.style.opacity = 1-u*u;
        }
      }
      if (t<820) frame = requestAnimationFrame(tick);
      else {
        finish();
        document.getElementById('experiment')?.focus({preventScroll:true});
      }
    }
    frame = requestAnimationFrame(tick);
  }
  async function enter(x,y) {
    if (busy || done) return;
    busy = true;
    loading = setTimeout(() => {
      label.textContent = 'Loading';
      label.style.fontSize = '14px';
    }, 120);
    try {
      await show();
      if (done) return;
      clearTimeout(loading);
      burst(x,y);
    } catch (error) { failure(error); }
  }
  button.addEventListener('click', e => e.detail ? enter(e.clientX,e.clientY) : enter(), {signal});
  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target === link) return;
    if (['Enter',' ','ArrowDown','PageDown'].includes(e.key)) {
      e.preventDefault();
      if (!e.repeat) enter();
    }
  }, {signal});
  overlay.addEventListener('wheel', e => {
    if (!e.ctrlKey && e.deltaY>0) enter();
  }, {signal,passive:true});
  let touchY;
  overlay.addEventListener('touchstart', e => { touchY = e.touches[0].clientY; }, {signal,passive:true});
  overlay.addEventListener('touchmove', e => {
    if (e.touches.length===1 && touchY-e.touches[0].clientY>24) enter();
  }, {signal,passive:true});
  addEventListener('hashchange',abort,{signal});
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => warm().catch(failure));
  });
  const api = {
    onDone(fn) { if (done) fn(); else listeners.add(fn); },
    get done() { return done; },
    abort,
  };
  window.__intro = api;
  return api;
}

// The intro's 2D layer over the 3D canvas: atom labels with thin leaders, the
// 104.5 degree bond angle, corner brackets, the nm ruler, the formula that the
// words turn into, and the H2 / O2 tags on the tubes. The director positions
// everything from 3D projections every frame; nothing here keeps its own clock.
const SVGNS = 'http://www.w3.org/2000/svg';
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function el(tag, cls, parent, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
}
function svg(tag, attrs, parent) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent?.appendChild(e);
  return e;
}

export function createHud(root) {
  root.textContent = '';
  const s = svg('svg', { class: 'ih-svg' }, root);
  const leaders = {};
  const dots = {};
  const labels = {};
  const mkLabel = (key, text, side) => {
    const L = el('div', `ih-label ih-${side}`, root);
    const chars = [];
    for (const ch of text.split(/(?=.)/u)) {
      if (ch === '₂') { const sub = el('sub', 'ih-ch', L, '2'); chars.push(sub); continue; }
      chars.push(el('span', 'ih-ch', L, ch === ' ' ? '&nbsp;' : ch));
    }
    labels[key] = { el: L, chars, side };
    leaders[key] = svg('path', { class: 'ih-leader' }, s);
    dots[key] = svg('circle', { class: 'ih-dot', r: 3 }, s);
  };
  mkLabel('hyd', 'Hydrogen', 'l');
  mkLabel('oxy', 'Oxygen', 'r');
  mkLabel('pairA', 'H₂', 'l');
  mkLabel('pairB', 'H₂', 'l');
  mkLabel('o2', 'O₂', 'r');
  mkLabel('focus', 'H₂', 'l');

  // bond angle
  const ang = {
    a: svg('line', { class: 'ih-dash' }, s), b: svg('line', { class: 'ih-dash' }, s),
    arc: svg('path', { class: 'ih-arc' }, s),
    c0: svg('circle', { class: 'ih-dot', r: 2.6 }, s), c1: svg('circle', { class: 'ih-dot', r: 2.6 }, s), c2: svg('circle', { class: 'ih-dot', r: 2.6 }, s),
    text: el('div', 'ih-angle', root, '104.5°'),
  };
  const bracketSets = [0, 1].map(() => [0, 1, 2, 3].map(() => svg('path', { class: 'ih-bracket' }, s)));

  // ruler
  const ruler = el('div', 'ih-ruler', root);
  el('span', 'ih-ruler-unit', ruler, 'nm');
  const ticks = el('div', 'ih-ruler-ticks', ruler);
  for (let i = 0; i < 25; i++) el('i', i % 5 === 0 ? 'big' : '', ticks);
  const mark = el('b', 'ih-ruler-mark', ticks);

  // formula
  const f = el('div', 'ih-formula', root);
  const TERMS = {
    c: '2', H: 'H', s: '<sub>2</sub>', O: 'O',
    arrow: '<svg class="ih-arrow" viewBox="0 0 64 32" aria-hidden="true"><path d="M3 16h56M46 5.5 59 16 46 26.5"/></svg>',
    p1: '2H<sub>2</sub>', plus: '+', p2: 'O<sub>2</sub>',
  };
  const terms = {};
  for (const k in TERMS) {
    const o = el('span', `ft ft-${k}`, f);
    const i = el('span', 'fi', o, TERMS[k]);
    terms[k] = { o, i, w: 0 };
  }
  function measure() {
    for (const k in terms) { const t = terms[k]; t.o.style.width = 'auto'; t.w = t.i.getBoundingClientRect().width; }
  }

  // tube tags
  const pills = {
    h2: el('div', 'ih-pill', root, '<b>H<sub>2</sub></b> Cathode'),
    o2: el('div', 'ih-pill', root, '<b>O<sub>2</sub></b> Anode'),
  };
  const pillLines = { h2: svg('path', { class: 'ih-leader' }, s), o2: svg('path', { class: 'ih-leader' }, s) };

  let W = innerWidth, H = innerHeight;
  function resize() {
    W = innerWidth; H = innerHeight;
    for (const k in labels) labels[k].w = 0;
    s.setAttribute('viewBox', `0 0 ${W} ${H}`);
    s.setAttribute('width', W); s.setAttribute('height', H);
    measure();
  }
  resize();

  const hide = (e) => { e.style.opacity = '0'; };
  function label(key, o) {
    const L = labels[key];
    if (!o || o.op <= 0.001) {
      hide(L.el); leaders[key].style.opacity = '0'; dots[key].style.opacity = '0';
      return;
    }
    let { x, y, dot, op, lead = 1, fall = null, keep = 0 } = o;
    // keep the whole name on screen (a left label's x is its right edge)
    if (!L.w) L.w = L.el.offsetWidth;
    x = L.side === 'l' ? Math.max(x, L.w + 12) : Math.min(x, W - L.w - 12);
    L.el.style.opacity = String(op);
    L.el.style.transform = `translate(${x}px, ${y}px) translate(${L.side === 'l' ? '-100%' : '0'}, -50%)`;
    // letters falling away (all but the first)
    L.chars.forEach((c, i) => {
      if (fall == null || (i < keep)) { c.style.transform = ''; c.style.opacity = ''; return; }
      const k = clamp01((fall - (i - keep) * 0.06) / 0.5);
      c.style.transform = `translateY(${k * k * 42}px) rotate(${(i % 2 ? 1 : -1) * k * 14}deg)`;
      c.style.opacity = String(1 - k);
    });
    // leader: a short level stroke from the label, then straight to the dot
    const sx = L.side === 'l' ? x + 10 : x - 10;
    const kx = L.side === 'l' ? sx + 26 : sx - 26;
    const len = Math.hypot(kx - sx, 0) + Math.hypot(dot.x - kx, dot.y - y);
    const p = leaders[key];
    p.setAttribute('d', `M${sx} ${y}H${kx}L${dot.x} ${dot.y}`);
    p.style.strokeDasharray = `${len}`;
    p.style.strokeDashoffset = `${len * (1 - clamp01(lead))}`;
    p.style.opacity = String(op * (lead > 0 ? 1 : 0));
    const d = dots[key];
    d.setAttribute('cx', dot.x); d.setAttribute('cy', dot.y);
    d.style.opacity = String(op * clamp01(lead * 3 - 2));
  }
  // the glyph of a label's first letter, for flying it into the formula
  function glyph(key, i = 0) { return labels[key].chars[i]; }

  function angle(o) {
    const all = [ang.a, ang.b, ang.arc, ang.c0, ang.c1, ang.c2];
    if (!o || o.k <= 0.001) { all.forEach(hide); hide(ang.text); return; }
    const { O, A, B, k } = o;
    const set = (ln, p, q) => {
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      ln.setAttribute('x1', p.x); ln.setAttribute('y1', p.y);
      ln.setAttribute('x2', p.x + (q.x - p.x) * clamp01(k * 1.6)); ln.setAttribute('y2', p.y + (q.y - p.y) * clamp01(k * 1.6));
      ln.style.opacity = String(Math.min(1, k * 2));
      return len;
    };
    const la = set(ang.a, O, A), lb = set(ang.b, O, B);
    const r = Math.min(la, lb) * 0.42;
    const a0 = Math.atan2(A.y - O.y, A.x - O.x), a1 = Math.atan2(B.y - O.y, B.x - O.x);
    const kk = clamp01(k * 1.6 - 0.5);
    const am = a1 + (a0 - a1) * kk;
    const p0 = { x: O.x + Math.cos(a1) * r, y: O.y + Math.sin(a1) * r }, p1 = { x: O.x + Math.cos(am) * r, y: O.y + Math.sin(am) * r };
    ang.arc.setAttribute('d', `M${p0.x} ${p0.y}A${r} ${r} 0 0 ${a0 > a1 ? 1 : 0} ${p1.x} ${p1.y}`);
    ang.arc.style.opacity = String(kk > 0 ? Math.min(1, k * 2) : 0);
    [[ang.c0, O], [ang.c1, A], [ang.c2, B]].forEach(([c, p]) => { c.setAttribute('cx', p.x); c.setAttribute('cy', p.y); c.style.opacity = String(Math.min(1, k * 2)); });
    const mid = (a0 + a1) / 2;
    ang.text.style.opacity = String(clamp01(k * 2 - 0.6));
    ang.text.style.transform = `translate(${O.x + Math.cos(mid) * r * 1.75}px, ${O.y + Math.sin(mid) * r * 1.75}px) translate(-50%, -50%)`;
  }

  function bracket(o, which = 0) {
    const brackets = bracketSets[which];
    if (!o || o.op <= 0.001) { brackets.forEach(hide); return; }
    const { x0, y0, x1, y1, op } = o;
    const c = Math.max(12, Math.min(26, (x1 - x0) * 0.08));
    const P = [
      `M${x0} ${y0 + c}V${y0}H${x0 + c}`, `M${x1 - c} ${y0}H${x1}V${y0 + c}`,
      `M${x1} ${y1 - c}V${y1}H${x1 - c}`, `M${x0 + c} ${y1}H${x0}V${y1 - c}`,
    ];
    brackets.forEach((b, i) => { b.setAttribute('d', P[i]); b.style.opacity = String(op); });
  }

  function setRuler(op, pos) {
    ruler.style.opacity = String(op);
    mark.style.top = `${clamp01(pos) * 100}%`;
  }

  // terms: { key: k (0..1 shown) }, glyph flight handled by the director
  function formula(o) {
    if (!o || o.op <= 0.001) { f.style.opacity = '0'; return; }
    f.style.opacity = String(o.op);
    f.style.filter = o.blur ? `blur(${o.blur}px)` : '';
    f.style.transform = `translate(-50%, 0) translateY(${o.dy || 0}px) scale(${o.scale || 1})`;
    for (const k in terms) {
      const t = terms[k], v = clamp01(o.terms[k] ?? 0), show = clamp01(o.show?.[k] ?? v);
      t.o.style.width = `${t.w * v}px`;
      t.i.style.opacity = String(show * show);
      t.i.style.transform = k === 'c' ? `translateX(${(1 - v) * -0.5}em)` : `translateY(${(1 - show) * 0.35}em)`;
    }
  }
  // where a formula term's glyph sits now (CSS px)
  function termRect(k) { return terms[k].i.getBoundingClientRect(); }

  function pill(key, o) {
    const p = pills[key], ln = pillLines[key];
    if (!o || o.op <= 0.001) { hide(p); hide(ln); return; }
    const { x, y, at, op, side } = o;
    p.style.opacity = String(op);
    p.style.transform = `translate(${x}px, ${y}px) translate(${side < 0 ? '-100%' : '0'}, -50%) scale(${0.92 + 0.08 * op})`;
    const sx = side < 0 ? x + 6 : x - 6;
    ln.setAttribute('d', `M${sx} ${y}L${at.x} ${at.y}`);
    ln.style.strokeDasharray = ''; ln.style.strokeDashoffset = '';
    ln.style.opacity = String(op * 0.8);
  }

  return { root, label, glyph, angle, bracket, setRuler, formula, termRect, pill, resize, measure, labels };
}

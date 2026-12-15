// The 60 s trial, like one of my real runs: the settings are fixed, gas collects
// at the top of both tubes (O2 at half the H2 volume), and at the end a card
// compares Faraday's law, the volume expected at my measured efficiency, and
// what I actually collected at that voltage.
import * as State from './state.js';
import { opFromState, measuredAt, testedRange, bracket, isOriginalSetup, startSodaG } from './physics.js';

const M = window.H2Model;
const RUN_S = 60;          // every one of my trials was 60 s
const REFILL_S = 0.7;      // tubes refill before a new run
const FAST = 5;            // "Speed ×5"
const $ = (s, r = document) => r.querySelector(s);

const fmtT = (s) => {
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${String(m).padStart(2, '0')}:${r.toFixed(1).padStart(4, '0')}`;
};
const f = (x, d) => (Number.isFinite(x) ? x.toFixed(d) : '–');

export function createTrial({ scene, ui, onPhase }) {
  const card = $('[data-trialcard]');
  const bar = $('[data-trial-bar]');
  const tEl = $('[data-trial-t]');
  const speedBtn = $('[data-trial-speed]');
  const stopBtn = $('[data-trial-stop]');
  const runBtn = $('[data-trial-run]');
  const runLabel = $('[data-trial-run-label]');
  const result = $('[data-result]');
  const labels = {
    h2: $('[data-tl="h2"]'), pred: $('[data-tl="pred"]'), o2: $('[data-tl="o2"]'),
  };

  let phase = 'idle';     // idle | refill | running | done
  let t = 0, speed = 1;
  let h2 = 0, o2 = 0;     // mL in the tubes now
  let refill = null;      // { h2, o2, t } at the start of a refill
  let op = null;          // operating point the run started with
  let showLabels = false;

  function setPhase(p) {
    phase = p;
    document.body.dataset.trial = p;
    if (onPhase) onPhase(p);
  }

  function start() {
    if (phase === 'running' || phase === 'refill') return;
    if (scene.busy && scene.busy()) { ui.toast('One moment, still pouring'); return; }
    hideResult();
    op = opFromState(State.get());
    State.lock('trial');
    speed = 1;
    speedBtn.setAttribute('aria-pressed', 'false');
    t = 0;
    refill = { h2, o2, t: 0 };
    setPhase(h2 > 0.001 || o2 > 0.001 ? 'refill' : 'running');
    card.hidden = false;
    requestAnimationFrame(() => card.classList.add('is-on'));
    $('[data-trial-state]').textContent = 'Trial running';
    runLabel.textContent = 'Stop trial';
    runBtn.classList.remove('btn-primary');
    runBtn.classList.add('btn-stop');
    scene.trial.showPredicted(op.vol60);
    scene.trial.focus();
    showLabels = true;
    labels.pred.querySelector('b').textContent = f(op.vol60, 2);
    $('[data-trial-op]').textContent = `${f(op.V, 2)} V · ${f(op.I, 3)} A`;
    ui.say(`Trial started at ${f(op.V, 2)} volts.`);
    tEl.textContent = fmtT(0);
    bar.style.transform = 'scaleX(0)';
  }

  function stop(finished) {
    if (phase !== 'running' && phase !== 'refill') return;
    State.lock(null);
    runLabel.textContent = 'Run 60 s trial';
    runBtn.classList.add('btn-primary');
    runBtn.classList.remove('btn-stop');
    card.classList.remove('is-on');
    setTimeout(() => { if (!card.classList.contains('is-on')) card.hidden = true; }, 300);
    if (finished) {
      setPhase('done');
      showResult();
    } else {
      setPhase('idle');
      scene.trial.release();
      ui.say('Trial stopped.');
    }
  }

  function tick(dt) {
    if (phase === 'refill') {
      refill.t += dt;
      const k = Math.min(1, refill.t / REFILL_S);
      h2 = refill.h2 * (1 - k);
      o2 = refill.o2 * (1 - k);
      scene.trial.setGas(h2, o2);
      if (k >= 1) { h2 = o2 = 0; setPhase('running'); }
    } else if (phase === 'running') {
      const step = Math.min(dt * speed, RUN_S - t);
      t += step;
      // H2 at my measured efficiency for this voltage; O2 is half by volume
      // (2 H2O -> 2 H2 + O2), and I assume the same efficiency for it.
      h2 += op.rateMlS * op.fe * step;
      o2 = h2 / 2;
      if (t >= RUN_S - 1e-6) {
        t = RUN_S;
        h2 = op.vol60Measured;
        o2 = h2 / 2;
      }
      scene.trial.setGas(h2, o2);
      tEl.textContent = fmtT(t);
      bar.style.transform = `scaleX(${t / RUN_S})`;
      if (t >= RUN_S) stop(true);
    }
    if (showLabels) placeLabels();
  }

  // HTML labels beside the tubes: the gas reading and the predicted line on the
  // left of the H2 tube (stacked so they never overlap), O2 on the right of its tube.
  function placeLabels() {
    const H = scene.trial.edges.h2(h2), P = scene.trial.edges.h2(op ? op.vol60 : 0), O = scene.trial.edges.o2(o2);
    labels.h2.querySelector('b').textContent = f(h2, 2);
    labels.o2.querySelector('b').textContent = f(o2, 2);
    const gap = 30;
    let yH = H.left.y, yP = P.left.y;
    if (Math.abs(yP - yH) < gap) {
      const mid = (yH + yP) / 2, s = yP >= yH ? 1 : -1;
      yH = mid - s * gap / 2;
      yP = mid + s * gap / 2;
    }
    put(labels.h2, H.left.x - 10, yH, 'left', H.left.front);
    put(labels.pred, P.left.x - 10, yP, 'left', P.left.front && phase !== 'refill');
    put(labels.o2, O.right.x + 10, O.right.y, 'right', O.right.front);
  }
  function put(el, x, y, side, ok) {
    el.hidden = !ok;
    if (!ok) return;
    const w = el.offsetWidth;
    let left = side === 'left' ? x - w : x;
    left = Math.max(8, Math.min(innerWidth - w - 8, left));
    el.style.transform = `translate(${Math.round(left)}px, ${Math.round(y)}px) translateY(-50%)`;
  }
  function hideLabels() {
    showLabels = false;
    Object.values(labels).forEach((el) => { el.hidden = true; });
  }

  /* ---------- result card ---------- */
  function showResult() {
    const V = op.V;
    const testedV = measuredAt(V);
    const same = isOriginalSetup(State.get());
    const tested = same ? testedV : null;     // only compare with my runs when the setup matches them
    const [lo, hi] = testedRange();
    const expected = op.vol60Measured, predicted = op.vol60;
    const fePct = f(op.fe * 100, 1);
    const feText = testedV ? `my measured ${fePct}%` : V >= lo && V <= hi ? `my interpolated ${fePct}%` : `an assumed ${fePct}%`;
    $('[data-result-title]').textContent = `${f(V, 2)} V for 60 s`;

    const max = Math.max(predicted, expected, tested ? tested.H + tested.Hsd : 0, 1e-6);
    const rows = [
      { label: 'Predicted by Faraday’s law (100%)', val: `${f(predicted, 2)}`, w: predicted / max, cls: 'is-pred' },
      { label: `Expected at ${feText} efficiency`, val: `${f(expected, 2)}`, w: expected / max, cls: 'is-exp' },
    ];
    if (tested) {
      rows.push({ label: `My ${tested.n} real runs at ${f(V, 1)} V (mean ± SD)`, val: `${f(tested.H, 2)} ± ${f(tested.Hsd, 2)}`, w: tested.H / max, sd: tested.Hsd / max, cls: 'is-real' });
    }
    const box = $('[data-result-rows]');
    box.textContent = '';
    for (const r of rows) {
      const row = document.createElement('div');
      row.className = `res-row ${r.cls}`;
      const top = document.createElement('div');
      top.className = 'res-top';
      const l = document.createElement('span');
      l.textContent = r.label;
      const v = document.createElement('b');
      v.textContent = r.val;
      const u = document.createElement('small');
      u.textContent = ' mL';
      v.append(u);
      top.append(l, v);
      const track = document.createElement('div');
      track.className = 'res-track';
      const fill = document.createElement('span');
      fill.className = 'res-fill';
      fill.style.width = `${Math.max(0, r.w) * 100}%`;
      track.append(fill);
      if (r.sd) {
        const err = document.createElement('span');
        err.className = 'res-err';
        err.style.left = `${(r.w - r.sd) * 100}%`;
        err.style.width = `${2 * r.sd * 100}%`;
        track.append(err);
      }
      row.append(top, track);
      box.append(row);
    }
    const o2Row = document.createElement('p');
    o2Row.className = 'res-o2';
    o2Row.innerHTML = `O<sub>2</sub> in the other tube: ${f(expected / 2, 2)} mL, half the hydrogen.`;
    box.append(o2Row);

    let note;
    if (op.I < 1e-4) {
      note = 'Below the ~3.1 V onset the cell passes almost no current, so almost no gas collects.';
    } else if (!same) {
      note = `You changed the setup, so there’s no real run to compare with. My runs used 500 mL, about ${f(startSodaG(), 1)} g of baking soda and 38 mm spacing; the current here (${f(op.I, 3)} A) is the model’s.`;
    } else if (tested) {
      const diff = Math.abs(op.I - tested.I) / tested.I * 100;
      note = `This run uses the model’s current, ${f(op.I, 3)} A. My real runs at ${f(V, 1)} V averaged ${f(tested.I, 3)} A (${f(diff, 0)}% apart), which is why the last two numbers differ a little.`;
    } else if (V >= lo && V <= hi) {
      const b = bracket(V);
      note = b
        ? `I didn’t test ${f(V, 2)} V, so the ${fePct}% efficiency is read off the straight line between my results at ${f(b[0], 1)} and ${f(b[1], 1)} V.`
        : `The ${fePct}% efficiency comes from my measured results.`;
    } else {
      note = `I only tested ${f(lo, 1)} to ${f(hi, 1)} V, so this uses ${f(M.MARGINAL_FE * 100, 0)}%, the efficiency from the slope of my volume-vs-current fit.`;
    }
    $('[data-result-note]').textContent = note;

    result.hidden = false;
    requestAnimationFrame(() => result.classList.add('is-on'));
    ui.say(`Trial finished. ${f(expected, 2)} millilitres of hydrogen collected; Faraday's law predicts ${f(predicted, 2)}.`);
  }
  function hideResult() {
    if (result.hidden) return;
    result.classList.remove('is-on');
    setTimeout(() => { if (!result.classList.contains('is-on')) result.hidden = true; }, 300);
  }
  function closeResult() {
    hideResult();
    hideLabels();
    scene.trial.showPredicted(null);
    scene.trial.release();
    setPhase('idle');
  }

  runBtn.addEventListener('click', () => (phase === 'running' || phase === 'refill' ? stop(false) : start()));
  stopBtn.addEventListener('click', () => stop(false));
  speedBtn.addEventListener('click', () => {
    speed = speed === 1 ? FAST : 1;
    speedBtn.setAttribute('aria-pressed', String(speed !== 1));
  });
  $('[data-result-again]').addEventListener('click', start);
  $('[data-result-close]').addEventListener('click', closeResult);

  scene.addTicker(tick);
  setPhase('idle');

  return {
    get phase() { return phase; },
    get t() { return t; },
    get gas() { return { h2, o2 }; },
    start, stop: () => stop(false), closeResult,
    set speed(x) { speed = x; },   // for checks from the console
  };
}

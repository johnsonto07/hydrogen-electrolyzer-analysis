// The 60 s trial, like one of my real runs: the settings are fixed, gas collects
// at the top of both tubes (O2 at half the H2 volume), and at the end a card
// compares Faraday's law, the volume expected at my measured efficiency, and
// what I actually collected at that voltage.
// In the improved setup a run is 3 min, the current is logged every second
// (it creeps up as the cell warms), and everything shown is a prediction.
import * as State from './state.js';
import {
  measuredAt, testedRange, bracket, isOriginalSetup, startSodaG, improvedOp, IMPROVED,
} from './physics.js';
// the operating point the supply delivers (its current limit and power switch included)
import { output } from './supply.js';

const M = window.H2Model;
const REFILL_S = 0.7;      // tubes refill before a new run
const CP = 4.18;           // J/(g K), heat capacity of the dilute solution (taken as water's)
const runSFor = (mode) => (mode === 'improved' ? IMPROVED.runS : 60);   // every one of my trials was 60 s
const $ = (s, r = document) => r.querySelector(s);

const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const fmtT = (s) => {
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${String(m).padStart(2, '0')}:${r.toFixed(1).padStart(4, '0')}`;
};
const f = (x, d) => (Number.isFinite(x) ? x.toFixed(d) : '–');

export function createTrial({ scene, ui, onPhase, onLog }) {
  const card = $('[data-trialcard]');
  const bar = $('[data-trial-bar]');
  const tEl = $('[data-trial-t]');
  const speedBtns = [...card.querySelectorAll('[data-speed]')];
  const finishBtn = $('[data-trial-finish]');
  const stopBtn = $('[data-trial-stop]');
  const runBtn = $('[data-trial-run]');
  const runLabel = $('[data-trial-run-label]');
  const result = $('[data-result]');
  const labels = {
    h2: $('[data-tl="h2"]'), pred: $('[data-tl="pred"]'), o2: $('[data-tl="o2"]'),
  };

  let phase = 'idle';     // idle | refill | running | done
  let t = 0, speed = 1;    // the chosen speed carries over to the next run
  let h2 = 0, o2 = 0;     // mL in the tubes now
  let refill = null;      // { h2, o2, t } at the start of a refill
  let op = null;          // operating point the run started with
  let showLabels = false;
  let RUN_S = 60, mode = 'mine';
  // improved runs: charge from the 1 s current log, solution temperature, when the tube filled
  let Q = 0, Tk = M.T_K, nextLog = 0, filledAt = null;
  const log = [];

  function setPhase(p) {
    phase = p;
    document.body.dataset.trial = p;
    if (onPhase) onPhase(p);
  }

  function start() {
    if (phase === 'running' || phase === 'refill') return;
    if (scene.busy && scene.busy()) { ui.toast('One moment, still pouring'); return; }
    if (State.get().off) { ui.toast('The supply is off. Turn it on with its green switch.'); return; }
    hideResult();
    mode = State.get().mode;
    RUN_S = runSFor(mode);
    op = output(State.get());
    State.lock('trial');
    $('[data-trial-total]').textContent = ` / ${fmtClock(RUN_S)}`;
    t = 0;
    Q = 0; Tk = M.T_K; nextLog = 0; filledAt = null; log.length = 0;
    refill = { h2, o2, t: 0 };
    setPhase(h2 > 0.001 || o2 > 0.001 ? 'refill' : 'running');
    card.hidden = false;
    requestAnimationFrame(() => card.classList.add('is-on'));
    $('[data-trial-state]').textContent = mode === 'improved' ? 'Predicted run' : 'Trial running';
    runLabel.textContent = 'Stop trial';
    runBtn.classList.remove('btn-primary');
    runBtn.classList.add('btn-stop');
    const faraday = predictedTotal();
    scene.trial.showPredicted(mode === 'improved' && faraday > IMPROVED.tubeMl ? null : faraday);
    scene.trial.focus();
    showLabels = true;
    labels.pred.querySelector('b').textContent = f(faraday, mode === 'improved' ? 1 : 2);
    $('[data-trial-op]').textContent = `${f(op.V, 2)} V · ${f(op.I, 3)} A`;
    ui.say(`Trial started at ${f(op.V, 2)} volts.`);
    tEl.textContent = fmtT(0);
    bar.style.transform = 'scaleX(0)';
  }

  function stop(finished) {
    if (phase !== 'running' && phase !== 'refill') return;
    // focus on a trial-card button (10x, Stop) would fall back to the page when
    // the card hides; send it to the result card or the Run button instead
    const hadFocus = card.contains(document.activeElement);
    State.lock(null);
    runLabel.textContent = idleLabel();
    runBtn.classList.add('btn-primary');
    runBtn.classList.remove('btn-stop');
    card.classList.remove('is-on');
    setTimeout(() => { if (!card.classList.contains('is-on')) card.hidden = true; }, 300);
    if (finished) {
      setPhase('done');
      showResult();
      if (hadFocus) $('[data-result-title]').focus({ preventScroll: true });
    } else {
      setPhase('idle');
      scene.trial.release();
      ui.say('Trial stopped.');
      if (hadFocus) runBtn.focus({ preventScroll: true });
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
      if (advance(Math.min(dt * speed, RUN_S - t)) && onLog) onLog(log, RUN_S);
      show();
      if (t >= RUN_S || filledAt != null) stop(true);
    }
    if (showLabels) placeLabels();
  }

  // Moves the run on by `step` seconds of trial time. Returns true when a new
  // 1 s current reading was logged (improved setup).
  function advance(step) {
    let logged = false;
    t += step;
    if (mode === 'improved') {
      // current at the solution's temperature; the heat above the thermoneutral
      // voltage warms 900 g of solution (no losses to the room: an upper bound).
      // A current limit holds the current at most at the limit as the cell warms
      // (the supply lowers its voltage; the heat is taken in proportion).
      const now = improvedOp(op.V, Tk);
      const I = Math.min(now.I, op.limitA ?? Infinity);
      Q += I * step;
      Tk += (now.I > 0 ? now.heatW * (I / now.I) : 0) * step / (IMPROVED.massG * CP);
      while (t >= nextLog - 1e-9 && nextLog <= RUN_S) {
        log.push(I);
        nextLog += 1;
        logged = true;
      }
      h2 = Math.max(0, M.faradayVolume(Q, 1) * op.fe - IMPROVED.fixedLossMl * (t / RUN_S));
      if (h2 >= IMPROVED.tubeMl) { h2 = IMPROVED.tubeMl; filledAt = t; }
    } else {
      // H2 at my measured efficiency for this voltage; O2 is half by volume
      // (2 H2O -> 2 H2 + O2), and I assume the same efficiency for it.
      h2 += op.rateMlS * op.fe * step;
      if (t >= RUN_S - 1e-6) h2 = op.vol60Measured;
    }
    if (t >= RUN_S - 1e-6) t = RUN_S;
    o2 = h2 / 2;
    return logged;
  }
  function show() {
    scene.trial.setGas(h2, o2);
    tEl.textContent = fmtT(t);
    bar.style.transform = `scaleX(${t / RUN_S})`;
  }

  // Finish now: the rest of the run is worked out at once, in 0.1 s steps
  // (the same physics as watching it), and the result card opens.
  function finishNow() {
    if (phase !== 'running' && phase !== 'refill') return;
    if (phase === 'refill') { h2 = o2 = 0; setPhase('running'); }
    let logged = false;
    while (t < RUN_S && filledAt == null) logged = advance(Math.min(0.1, RUN_S - t)) || logged;
    if (logged && onLog) onLog(log, RUN_S);
    show();
    stop(true);
  }

  function setSpeed(x) {
    speed = x;
    speedBtns.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === x)));
  }

  // HTML labels beside the tubes: the gas reading and the predicted line on the
  // left of the H2 tube (stacked so they never overlap), O2 on the right of its tube.
  function placeLabels() {
    const big = mode === 'improved', P0 = predictedTotal();
    const H = scene.trial.edges.h2(h2), P = scene.trial.edges.h2(Math.min(P0, big ? IMPROVED.tubeMl : P0)), O = scene.trial.edges.o2(o2);
    labels.h2.querySelector('b').textContent = f(h2, big ? 1 : 2);
    labels.o2.querySelector('b').textContent = f(o2, big ? 1 : 2);
    const gap = 30;
    let yH = H.left.y, yP = P.left.y;
    if (Math.abs(yP - yH) < gap) {
      const mid = (yH + yP) / 2, s = yP >= yH ? 1 : -1;
      yH = mid - s * gap / 2;
      yP = mid + s * gap / 2;
    }
    put(labels.h2, H.left.x - 10, yH, 'left', H.left.front);
    put(labels.pred, P.left.x - 10, yP, 'left', P.left.front && phase !== 'refill' && !(big && P0 > IMPROVED.tubeMl));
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
  function predictedTotal() {
    return mode === 'improved' ? op.volRun : op.vol60;
  }

  function addRows(rows) {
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
    return box;
  }

  function showImprovedResult() {
    const V = op.V, tEnd = t;
    const mine = output({ ...State.get(), mode: 'mine' });
    const faraday = M.faradayVolume(Q, 1);
    const mineVol = mine.vol60Measured * (tEnd / 60);
    $('[data-result-title]').textContent = `${f(V, 2)} V for ${fmtClock(tEnd)}, predicted`;
    const max = Math.max(faraday, h2, mineVol, 1e-6);
    const box = addRows([
      { label: `Faraday’s law, from the logged charge (${f(Q, 0)} C)`, val: f(faraday, 1), w: faraday / max, cls: 'is-pred' },
      { label: `Predicted to collect, at ${f(op.fe * 100, 0)}% efficiency`, val: f(h2, 1), w: h2 / max, cls: 'is-exp' },
      { label: `My setup, same voltage and time (model, my ${f(mine.fe * 100, 1)}%)`, val: f(mineVol, 2), w: mineVol / max, cls: 'is-mine' },
    ]);
    const o2Row = document.createElement('p');
    o2Row.className = 'res-o2';
    o2Row.innerHTML = `O<sub>2</sub> in the other tube: ${f(h2 / 2, 1)} mL.`;
    box.append(o2Row);
    const I0 = log.length ? log[0] : op.I, I1 = log.length ? log[log.length - 1] : op.I;
    let note = 'Predicted, not measured: I haven’t built this setup. ';
    if (op.I < 1e-3) note += 'Below about 3 V the cell passes almost no current, even in KOH.';
    else {
      note += `With 1 M KOH the cell passes ${f(op.I / mine.I, 0)} times my current at ${f(V, 2)} V. `;
      if (filledAt != null) note += `The 50 mL tube filled at ${fmtClock(filledAt)}, so the run stopped there. `;
      note += `The 1 s log shows the current rising from ${f(I0, 3)} to ${f(I1, 3)} A as the solution warmed about ${f(Tk - M.T_K, 1)} °C. One reading per run would miss that.`;
    }
    $('[data-result-note]').textContent = note;
    result.hidden = false;
    requestAnimationFrame(() => result.classList.add('is-on'));
    ui.say(`Predicted run finished. ${f(h2, 1)} milliliters of hydrogen; Faraday's law gives ${f(faraday, 1)}.`);
  }

  function showResult() {
    if (mode === 'improved') { showImprovedResult(); return; }
    const V = op.V;
    const testedV = measuredAt(V);
    // my runs were all at the full voltage setting (no current limit)
    const same = isOriginalSetup(State.get()) && !op.cc;
    const tested = same ? testedV : null;     // only compare with my runs when the setup matches them
    const [lo, hi] = testedRange();
    const expected = op.vol60Measured, predicted = op.vol60;
    const fePct = f(op.fe * 100, 1);
    const feText = !same ? `an assumed ${fePct}%` : testedV ? `my measured ${fePct}%` : V >= lo && V <= hi ? `my interpolated ${fePct}%` : `an assumed ${fePct}%`;
    $('[data-result-title]').textContent = `${f(V, 2)} V for 60 s`;

    const max = Math.max(predicted, expected, tested ? tested.H + tested.Hsd : 0, 1e-6);
    const rows = [
      { label: 'Predicted by Faraday’s law (100%)', val: `${f(predicted, 2)}`, w: predicted / max, cls: 'is-pred' },
      { label: `Expected at ${feText} efficiency`, val: `${f(expected, 2)}`, w: expected / max, cls: 'is-exp' },
    ];
    if (tested) {
      rows.push({ label: `My ${tested.n} real runs at ${f(V, 1)} V (mean ± SD)`, val: `${f(tested.H, 2)} ± ${f(tested.Hsd, 2)}`, w: tested.H / max, sd: tested.Hsd / max, cls: 'is-real' });
    }
    const box = addRows(rows);
    const o2Row = document.createElement('p');
    o2Row.className = 'res-o2';
    o2Row.innerHTML = `O<sub>2</sub> in the other tube: ${f(expected / 2, 2)} mL, half the hydrogen.`;
    box.append(o2Row);

    let note;
    if (op.I < 1e-4) {
      note = 'Below the ~3.1 V onset the cell passes almost no current, so almost no gas collects.';
    } else if (op.cc) {
      note = `The supply held the current at its ${f(op.limitA, 3)} A limit by lowering its voltage to ${f(V, 2)} V. My runs were all at the voltage set, so there’s no real run to compare with, and the ${fePct}% efficiency is assumed.`;
    } else if (!same) {
      note = `You changed the setup, so there’s no real run to compare with. My runs used 500 mL, about ${f(startSodaG(), 1)} g of baking soda and 38 mm spacing; the current here (${f(op.I, 3)} A) is the model’s, and the ${fePct}% efficiency is assumed.`;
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
    ui.say(`Trial finished. ${f(expected, 2)} milliliters of hydrogen collected; Faraday's law predicts ${f(predicted, 2)}.`);
  }
  function hideResult() {
    if (result.hidden) return;
    result.classList.remove('is-on');
    setTimeout(() => { if (!result.classList.contains('is-on')) result.hidden = true; }, 300);
  }
  function closeResult() {
    if (result.contains(document.activeElement)) runBtn.focus({ preventScroll: true });
    hideResult();
    hideLabels();
    scene.trial.showPredicted(null);
    scene.trial.release();
    setPhase('idle');
  }

  runBtn.addEventListener('click', () => (phase === 'running' || phase === 'refill' ? stop(false) : start()));
  stopBtn.addEventListener('click', () => stop(false));
  speedBtns.forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.speed))));
  finishBtn.addEventListener('click', finishNow);
  $('[data-result-again]').addEventListener('click', start);
  $('[data-result-close]').addEventListener('click', closeResult);

  scene.addTicker(tick);
  setPhase('idle');
  function idleLabel() { return State.get().mode === 'improved' ? 'Run 3 min trial' : 'Run 60 s trial'; }
  State.subscribe(() => {
    if (phase !== 'running' && phase !== 'refill') runLabel.textContent = idleLabel();
  });

  return {
    get phase() { return phase; },
    get t() { return t; },
    get gas() { return { h2, o2 }; },
    get log() { return log; },
    // the setup is about to change: close the card and empty the tubes in use
    clear() {
      if (phase === 'done') closeResult();
      h2 = o2 = 0;
      scene.trial.setGas(0, 0);
    },
    start, stop: () => stop(false), closeResult, finishNow,
    get speed() { return speed; },
    set speed(x) { setSpeed(x); },   // for checks from the console
  };
}

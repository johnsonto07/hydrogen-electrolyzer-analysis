// Voltage knobs on the power supply. Drag (up or right raises the voltage) or
// scroll over V-COARSE (0.5 V steps) and V-FINE (0.05 V steps). A press with no
// drag opens the knob's popup like any other part.
import * as State from '../state.js';

const STEP = { vCoarse: 0.5, vFine: 0.05 };
const PX_PER_STEP = { mouse: { vCoarse: 22, vFine: 8 }, touch: { vCoarse: 26, vFine: 11 } };
const WHEEL_PER_STEP = 40;                // pixels of wheel travel per step
const COARSE_SWEEP = (300 * Math.PI) / 180; // the coarse knob turns 300° over 0–6.5 V
const FINE_TURN_PER_STEP = 0.22;           // radians per 0.05 V; the fine knob turns many times

export function createSupplyControls({ canvas, controls, picker, supply, ui, onStep }) {
  const { knobs, display } = supply.userData.parts;
  const host = canvas.parentElement;       // capture here so the camera controls never see knob drags
  let drag = null;
  let wheelAcc = 0, wheelKnob = null, wheelTimer = 0;

  function knobUnder(e) {
    const id = picker.partAt(e.clientX, e.clientY);
    return id === 'knob_vCoarse' ? 'vCoarse' : id === 'knob_vFine' ? 'vFine' : null;
  }

  function step(knob, n) {
    if (!n) return false;
    const V = State.get().V;
    const changed = State.set({ V: V + n * STEP[knob] }, 'knob');
    if (changed && onStep) onStep(knob);
    return changed;
  }

  function showValue(knob, x, y) {
    const s = State.get();
    ui.showTip(knob === 'vCoarse' ? 'V-COARSE' : 'V-FINE', `${s.V.toFixed(2)} V`, x, y);
  }

  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const knob = knobUnder(e);
    if (!knob) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const kind = e.pointerType === 'mouse' ? 'mouse' : 'touch';
    drag = { knob, id: e.pointerId, x0: e.clientX, y0: e.clientY, acc: 0, last: e.clientX - e.clientY, px: PX_PER_STEP[kind][knob], moved: 0, steps: 0 };
    picker.hold(`knob_${knob}`);
    controls.dispatchEvent({ type: 'start' });   // pauses the auto-orbit like a camera drag
  }, { capture: true });

  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const pos = e.clientX - e.clientY;      // right and up both raise the voltage
    drag.acc += pos - drag.last;
    drag.last = pos;
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0));
    const n = Math.trunc(drag.acc / drag.px);
    if (n) {
      drag.acc -= n * drag.px;
      if (step(drag.knob, n)) drag.steps += 1;
    }
    if (drag.moved > 4) showValue(drag.knob, e.clientX, e.clientY);
  });

  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    picker.hold(null);
    ui.hideTooltip();
    controls.dispatchEvent({ type: 'end' });
    if (d.moved <= 7 && d.steps === 0 && e.type === 'pointerup') {
      picker.select(`knob_${d.knob}`);
      ui.openPopup(`knob_${d.knob}`, e.clientX, e.clientY);
    }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  host.addEventListener('wheel', (e) => {
    const knob = knobUnder(e);
    if (!knob) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (knob !== wheelKnob) { wheelAcc = 0; wheelKnob = knob; }
    const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    let n;
    if (Math.abs(dy) >= 50) {                // a mouse-wheel notch: one step each
      n = -Math.sign(dy);
      wheelAcc = 0;
    } else {                                 // trackpad: small deltas add up
      wheelAcc -= dy;                        // wheel up raises the voltage
      n = Math.trunc(wheelAcc / WHEEL_PER_STEP);
      wheelAcc -= n * WHEEL_PER_STEP;
    }
    if (n) step(knob, n);
    if (!wheelTimer) controls.dispatchEvent({ type: 'start' });
    picker.hold(`knob_${knob}`);
    showValue(knob, e.clientX, e.clientY);
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => {
      wheelTimer = 0;
      picker.hold(null); ui.hideTooltip(); wheelAcc = 0;
      controls.dispatchEvent({ type: 'end' });
    }, 700);
  }, { capture: true, passive: false });

  // --- knob angles follow the voltage, from any source (knob, slider, reset) ---
  const angle = { vCoarse: 0, vFine: 0 };
  function targets(V) {
    return {
      vCoarse: -(V / State.V_MAX - 0.5) * COARSE_SWEEP,   // clockwise raises; pointer up at mid-range
      vFine: -(V / STEP.vFine) * FINE_TURN_PER_STEP,
    };
  }
  const t0 = targets(State.get().V);
  for (const k in angle) { angle[k] = t0[k]; knobs[k].rotation.z = angle[k]; }

  return {
    update(dt) {
      const t = targets(State.get().V);
      const a = 1 - Math.exp(-dt * 16);
      for (const k in angle) {
        angle[k] += (t[k] - angle[k]) * a;
        knobs[k].rotation.z = angle[k];
      }
    },
    showReading(V, I) {
      const W = V * I;
      display.draw([V.toFixed(2).padStart(5, '0'), I.toFixed(3), W < 10 ? W.toFixed(3) : W.toFixed(2)]);
    },
    get dragging() { return !!drag; },
  };
}

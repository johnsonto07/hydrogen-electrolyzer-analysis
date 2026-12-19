// The bench supply in front of the model. The voltage dials set a voltage and
// the current-limit dials a ceiling on the current. In constant-voltage mode
// (C.V) the cell gets the set voltage. If the cell would draw more than the
// limit, the supply lowers its output until the current equals the limit
// (constant current, C.C). With the power off it delivers nothing.
// The cell itself is the project's model (physics.js opFromState); this file
// only finds the voltage the supply delivers. That works because the model's
// current rises with voltage.
import { opFromState } from './physics.js';
import { limitMax } from './lab/dials.js';

export { limitMax };

// { ...operating point at the delivered voltage, setV, limitA, cc, off }
export function output(s) {
  const setV = s.off ? 0 : s.V;
  const limitA = Math.max(0, Math.min(limitMax, s.limitA ?? limitMax));
  const cv = opFromState({ ...s, V: setV });
  if (cv.I <= limitA) return { ...cv, setV: s.V, limitA, cc: false, off: !!s.off };
  let lo = 0, hi = setV;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (opFromState({ ...s, V: mid }).I <= limitA) lo = mid; else hi = mid;
  }
  return { ...opFromState({ ...s, V: lo }), setV: s.V, limitA, cc: true, off: false };
}

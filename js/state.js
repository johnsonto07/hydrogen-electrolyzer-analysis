// The experiment's settings, shared by the 3D scene and the page UI.
// Anything that changes a setting calls set(); anything that shows it subscribes.

export const V_MAX = 6.5;   // my highest tested voltage; the knobs stop here
export const V_MIN = 0;

const state = {
  V: 5.5,            // supply voltage, volts (5.5 V had the highest measured efficiency)
  levelMl: 500,      // liquid in the main beaker, mL (pouring arrives in stage 5)
};

const listeners = new Set();

export function get() { return state; }

export function set(patch, source = '') {
  let changed = false;
  for (const k in patch) {
    let v = patch[k];
    if (k === 'V') v = Math.round(Math.min(V_MAX, Math.max(V_MIN, v)) * 100) / 100;
    if (state[k] !== v) { state[k] = v; changed = true; }
  }
  if (changed) listeners.forEach((fn) => fn(state, source));
  return changed;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

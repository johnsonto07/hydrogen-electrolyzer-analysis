// The experiment's settings, shared by the 3D scene and the page UI.
// Anything that changes a setting calls set(); anything that shows it subscribes.
// While a trial runs the settings are locked, like in the real runs: set() then
// refuses changes and tells the `blocked` listeners, so the UI can say why.

export const V_MAX = 6.5;   // my highest tested voltage; the knobs stop here
export const V_MIN = 0;

const state = {
  V: 5.5,            // supply voltage, volts (5.5 V had the highest measured efficiency)
  levelMl: 500,      // liquid in the main beaker, mL
  sodaG: null,       // baking soda added in total, g (set from the model fit at start)
  spacingMm: 38,     // rod spacing, centre to centre, mm
  spilledMl: 0,      // water that went over the rim onto the table, mL
  mode: 'mine',      // 'mine' (my real setup) or 'improved' (the setup my error analysis proposes)
  limitA: 10,        // the supply's current limit, A (its 10 A maximum: constant voltage, as in my runs)
  off: false,        // the supply's power switch
};

const listeners = new Set();
const blockedListeners = new Set();
let lockedBy = null;

export function get() { return state; }

export function set(patch, source = '') {
  if (lockedBy && source !== lockedBy) {
    blockedListeners.forEach((fn) => fn(patch, source, lockedBy));
    return false;
  }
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

// lock('trial') / lock(null). Only the locking source can change settings meanwhile.
export function lock(by) { lockedBy = by || null; }
export function locked() { return lockedBy; }
export function onBlocked(fn) {
  blockedListeners.add(fn);
  return () => blockedListeners.delete(fn);
}

import { clamp } from './util.js';

// The supply's rating: 0–30 V and 0–10 A (my bench supply). The voltage dials
// stop at 6.5 V, my highest tested voltage (state.js V_MAX).
export const limitMax = 10;
export const vMax = 6.5;
// Rod spacing the bench allows, mm: closer and the tubes touch, wider and the
// tube or the red clip reaches the glass (checked in tools/lab clearance).
export const SPACING_MM = [24, 48];

export const dialNames = ['coarse', 'fine', 'ampCoarse', 'ampFine'];
// Drag sensitivity per pixel, up or right raising the setting.
const STEP = { coarse: 0.034, fine: 0.002, ampCoarse: 0.052, ampFine: 0.0005 };
export function turnDial(id, start, pixels) {
  const amps = id.startsWith('amp');
  return clamp(start + pixels * STEP[id], 0, amps ? limitMax : vMax);
}
// One mouse-wheel notch over a dial
export const NOTCH = { coarse: 0.5, fine: 0.05, ampCoarse: 0.5, ampFine: 0.01 };

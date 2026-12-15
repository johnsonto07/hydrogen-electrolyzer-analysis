// Water in a cylinder tilted by angle th (radians, about one horizontal axis):
// how high the flat surface sits for a given volume, and how much the cylinder
// can hold before it reaches the lowest point of the rim. Used for the pour, so
// the beaker tips further as it empties, the way you pour by hand.
//
// Cylinder: inner radius r, base at axial height y0, rim at y1 (cm, local frame).
// Heights below are measured from the cylinder's origin, in world up.

const SLICES = 48;

// area of the part of a disc (radius r) on the side u < d of a chord
function segmentBelow(r, d) {
  if (d >= r) return Math.PI * r * r;
  if (d <= -r) return 0;
  const above = r * r * Math.acos(d / r) - d * Math.sqrt(r * r - d * d);
  return Math.PI * r * r - above;
}

// volume (cm³ = mL) under a flat surface at height w
export function volumeBelow(w, th, r, y0, y1) {
  const c = Math.cos(th), s = Math.sin(th);
  const dy = (y1 - y0) / SLICES;
  let v = 0;
  for (let i = 0; i < SLICES; i++) {
    const y = y0 + (i + 0.5) * dy;
    const h = y * c;                     // height of this slice's centre
    let a;
    if (Math.abs(s) < 1e-6) a = h < w ? Math.PI * r * r : 0;
    else a = segmentBelow(r, (w - h) / s);
    v += a * dy;
  }
  return v;
}

// surface height for a volume at tilt th
export function surfaceFor(ml, th, r, y0, y1) {
  const c = Math.cos(th), s = Math.abs(Math.sin(th));
  let lo = Math.min(y0 * c, y1 * c) - r * s - 0.01;
  let hi = Math.max(y0 * c, y1 * c) + r * s + 0.01;
  for (let k = 0; k < 32; k++) {
    const mid = (lo + hi) / 2;
    if (volumeBelow(mid, th, r, y0, y1) < ml) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// height of the lowest point of the rim (where water leaves)
export function lipHeight(th, r, y1) {
  return y1 * Math.cos(th) - r * Math.abs(Math.sin(th));
}

// tilt at which the cylinder holds exactly `ml` up to its lip
export function makeTiltForVolume(r, y0, y1) {
  const N = 121, maxTh = (125 * Math.PI) / 180;
  const ths = [], caps = [];
  for (let i = 0; i < N; i++) {
    const th = (maxTh * i) / (N - 1);
    ths.push(th);
    caps.push(volumeBelow(lipHeight(th, r, y1), th, r, y0, y1));
  }
  return (ml) => {
    if (ml >= caps[0]) return 0;
    for (let i = 1; i < N; i++) {
      if (caps[i] <= ml) {
        const k = (caps[i - 1] - ml) / (caps[i - 1] - caps[i]);
        return ths[i - 1] + k * (ths[i] - ths[i - 1]);
      }
    }
    return maxTh;
  };
}

// Thin layer over model.js (window.H2Model). No new physics here: current, gas
// rate and energy all come from H2Model.solve. This file only adds my measured
// Faradaic efficiency, interpolated from the trials, for the "expected" numbers.

const M = window.H2Model;

let feTable = null; // [{ V, fe }] mean measured efficiency per tested voltage, sorted

// trials: [{ V, I, H }] from data/electrolysis_data.csv (60 s runs)
export function setTrials(trials) {
  const byV = new Map();
  for (const t of trials) {
    if (!byV.has(t.V)) byV.set(t.V, []);
    byV.get(t.V).push(t);
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const sd = (a) => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) : 0; };
  feTable = [...byV.entries()]
    .map(([V, list]) => {
      // efficiency of each run = measured H2 / Faraday's law at that run's current
      const fes = list.map((t) => t.H / M.faradayVolume(t.I, 60));
      const H = list.map((t) => t.H), I = list.map((t) => t.I);
      return { V, fe: mean(fes), n: list.length, H: mean(H), Hsd: sd(H), I: mean(I) };
    })
    .sort((a, b) => a.V - b.V);
}

export function testedRange() {
  return feTable ? [feTable[0].V, feTable[feTable.length - 1].V] : [4.0, 6.5];
}

// Mean measured efficiency at V, linearly interpolated between tested voltages.
// Outside the tested range (4.0–6.5 V) there are no measurements, so it falls
// back to the ~90% marginal efficiency from the volume-vs-current fit.
export function measuredFE(V) {
  if (!feTable || feTable.length < 2) return M.MARGINAL_FE;
  const lo = feTable[0], hi = feTable[feTable.length - 1];
  if (V < lo.V - 1e-9 || V > hi.V + 1e-9) return M.MARGINAL_FE;
  for (let i = 0; i < feTable.length - 1; i++) {
    const a = feTable[i], b = feTable[i + 1];
    if (V <= b.V + 1e-9) return a.fe + (b.fe - a.fe) * ((V - a.V) / (b.V - a.V));
  }
  return hi.fe;
}

// Measured means at exactly this voltage, if I tested it (for the trial result card):
// { V, fe, n, H (mL), Hsd, I (A) }.
export function measuredAt(V) {
  return feTable ? feTable.find((r) => Math.abs(r.V - V) < 1e-6) || null : null;
}

// Everything the readout and scene need at one voltage.
export function operatingPoint(V, extra = {}) {
  const r = M.solve({ V, ...extra });
  const fe = measuredFE(V);
  return {
    ...r,
    fe,
    W: r.V * r.I,
    ratePerMin: r.rateMlS * 60,      // mL H2/min at 100% FE
    vol60: M.faradayVolume(r.I, 60), // mL H2 in 60 s at 100% FE
    vol60Measured: M.faradayVolume(r.I, 60) * fe,
  };
}

// The two tested voltages on either side of V (for "interpolated between" notes).
export function bracket(V) {
  if (!feTable) return null;
  for (let i = 0; i < feTable.length - 1; i++) {
    if (V > feTable[i].V && V < feTable[i + 1].V) return [feTable[i].V, feTable[i + 1].V];
  }
  return null;
}

/* ---------- the cell's setup: liquid level, baking soda, rod spacing ---------- */
// These turn the scene's settings into the model's inputs (concentration,
// wetted rod area, spacing). The geometry matches the 3D scene (scene/apparatus.js).

export const SODA_M = 84.01;          // g/mol, NaHCO3 (IUPAC standard atomic weights)
// Solubility of NaHCO3 in water at 20 °C: about 9.6 g per 100 g of water
// (CRC Handbook of Chemistry and Physics, "Aqueous Solubility of Inorganic Compounds").
export const SODA_SAT_G_PER_L = 96;
export const START_ML = 500;          // my runs: 500 mL in a 1000 mL beaker
export const START_SPACING_MM = 38;   // centre to centre at the rod bottoms
export const SPACING_RANGE = [18, 60]; // mm; closer and the tubes touch, wider and they hit the glass
// Inside cross-section of the main beaker: 10.44 cm across, like a standard
// 1000 mL beaker, so every 85.6 mL raises the level 1 cm.
export const BEAKER_AREA_CM2 = Math.PI * 5.22 * 5.22;
export const RIM_ML = 1138;           // the level reaches the rim here; more spills over
const ROD_TILT = 0.17;                // rad from vertical, as in the scene
const START_LEN_MM = 50;              // immersed rod length at 500 mL (model default, my estimate)
const MAX_LEN_MM = 79;                // the whole rod is under once the level passes its top
const ROD_D = 6;                      // mm

// grams of baking soda that give the model's fitted concentration in 500 mL
export function startSodaG() { return M.fitted.cEff * (START_ML / 1000) * SODA_M; }

// Rod length under the surface, mm. Raising the level by h wets h / cos(tilt) more rod.
export function immersedMm(levelMl) {
  const dhCm = (levelMl - START_ML) / BEAKER_AREA_CM2;
  return Math.min(MAX_LEN_MM, Math.max(3, START_LEN_MM + dhCm * 10 / Math.cos(ROD_TILT)));
}
export function areaMm2(levelMl) {
  const L = immersedMm(levelMl);
  return Math.PI * ROD_D * L + Math.PI * ROD_D * ROD_D / 4;
}
// Dissolved and undissolved baking soda, and the concentration of what dissolved.
export function soda(s) {
  const L = s.levelMl / 1000;
  const g = s.sodaG ?? startSodaG();
  const dissolved = Math.min(g, SODA_SAT_G_PER_L * L);
  return { g, dissolved, undissolved: g - dissolved, c: dissolved / SODA_M / L };
}
// true while the setup is the one I measured (so my real runs compare directly)
export function isOriginalSetup(s) {
  return Math.abs(s.levelMl - START_ML) < 0.5
    && Math.abs((s.sodaG ?? startSodaG()) - startSodaG()) < 1e-6
    && Math.abs((s.spacingMm ?? START_SPACING_MM) - START_SPACING_MM) < 0.01;
}

// The operating point for the current settings: model current at this voltage
// for the level, concentration and spacing in the beaker. In the improved
// setup it is the prediction for that setup instead.
export function opFromState(s) {
  if (s.mode === 'improved') return improvedOp(s.V);
  return operatingPoint(s.V, {
    c: soda(s).c,
    areaMm2: areaMm2(s.levelMl),
    spacingMm: s.spacingMm ?? START_SPACING_MM,
  });
}

/* ---------- the improved setup (predicted, never built) ---------- */
// What my error analysis proposes: 1 M KOH instead of baking soda, rods held
// at a fixed spacing, a funnel over each rod, and 3 min runs with the current
// logged every second. The model is the same; only its inputs change:
// - conductivity of 1 M KOH from Gilliam et al. (2007), see model.js kohConductivity
// - the same graphite rods (same j0) with 50 mm of each bare, so the same area
// - 46 mm spacing, set by the holder so the two funnels fit side by side
// - efficiency: the 90% slope of my volume-vs-current fit (the funnels catch the
//   gas that escaped above 5.5 V), minus the fixed 0.073 mL lost in every run
export const IMPROVED = {
  kohM: 1.0,
  spacingMm: 46,
  areaMm2: M.defaults.areaMm2,
  runS: 180,
  tubeMl: 50,
  levelMl: 900,
  fixedLossMl: 0.073,       // intercept of my volume-vs-current fit, mL per run
  massG: 900,               // the solution, for how fast it warms
};
const E_TN = 1.48;          // thermoneutral voltage, V: above it the cell gives off heat

// T in K: the trial passes a rising temperature as the cell warms
export function improvedOp(V, T = M.T_K) {
  const kappa = M.kohConductivity(IMPROVED.kohM, T);
  const r = M.solve({ V, kappa, spacingMm: IMPROVED.spacingMm, areaMm2: IMPROVED.areaMm2, tS: IMPROVED.runS });
  const fe = M.MARGINAL_FE;
  const volRun = M.faradayVolume(r.I, IMPROVED.runS);
  return {
    ...r,
    improved: true,
    fe,
    W: r.V * r.I,
    ratePerMin: r.rateMlS * 60,
    vol60: M.faradayVolume(r.I, 60),
    vol60Measured: M.faradayVolume(r.I, 60) * fe,
    volRun,                                                   // mL in 3 min at 100%
    volRunExpected: Math.max(0, volRun * fe - IMPROVED.fixedLossMl),
    heatW: r.I > 0 ? r.I * Math.max(0, V - E_TN) : 0,         // W into the solution
  };
}

// The voltage the improved cell needs to pass current I (for "same current, less energy").
export function improvedVoltageFor(I) {
  if (!(I > 0)) return null;
  let lo = 1.0, hi = 12;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (improvedOp(mid).I > I) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

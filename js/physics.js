// Thin layer over model.js (window.H2Model). No new physics here: current, gas
// rate and energy all come from H2Model.solve. This file only adds my measured
// Faradaic efficiency, interpolated from the trials, for the "expected" numbers.

const M = window.H2Model;

let feTable = null; // [{ V, fe }] mean measured efficiency per tested voltage, sorted

// trials: [{ V, I, H }] from data/electrolysis_data.csv (60 s runs)
export function setTrials(trials) {
  const byV = new Map();
  for (const t of trials) {
    const predicted = M.faradayVolume(t.I, 60);          // mL at 100% Faradaic efficiency
    if (!byV.has(t.V)) byV.set(t.V, []);
    byV.get(t.V).push(t.H / predicted);
  }
  feTable = [...byV.entries()]
    .map(([V, list]) => ({ V, fe: list.reduce((a, b) => a + b, 0) / list.length, n: list.length }))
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

// Measured mean at exactly this voltage, if I tested it (for the trial result card).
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

// Statistics for the Findings tab, computed from the raw trials CSV.
// Same math as analysis.py: Faraday prediction per trial, mean ± sample SD per
// voltage, and ordinary least-squares fits with standard errors.

const M = window.H2Model;

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => {                       // sample standard deviation (n − 1)
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};

// y = slope·x + intercept, with standard errors and R²
export function linearFit(x, y) {
  const n = x.length, mx = mean(x), my = mean(y);
  let sxx = 0, sxy = 0, sst = 0;
  for (let i = 0; i < n; i++) {
    sxx += (x[i] - mx) ** 2;
    sxy += (x[i] - mx) * (y[i] - my);
    sst += (y[i] - my) ** 2;
  }
  const slope = sxy / sxx, intercept = my - slope * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (y[i] - (slope * x[i] + intercept)) ** 2;
  const s = Math.sqrt(sse / (n - 2));     // residual standard error
  return {
    slope, intercept, r2: 1 - sse / sst,
    seSlope: s / Math.sqrt(sxx),
    seIntercept: s * Math.sqrt(1 / n + mx * mx / sxx),
  };
}

export function analyze(trials) {
  const rows = trials.map((t) => {
    const predicted = M.faradayVolume(t.I, 60);   // mL at 100% Faradaic efficiency
    return { ...t, predicted, fe: t.H / predicted };
  });

  const byV = new Map();
  for (const r of rows) {
    if (!byV.has(r.V)) byV.set(r.V, []);
    byV.get(r.V).push(r);
  }
  const groups = [...byV.entries()].sort((a, b) => a[0] - b[0]).map(([V, g]) => {
    const pick = (k) => g.map((r) => r[k]);
    return {
      V, n: g.length,
      I: mean(pick('I')), Isd: sd(pick('I')),
      H: mean(pick('H')), Hsd: sd(pick('H')),
      P: mean(pick('predicted')), Psd: sd(pick('predicted')),
      fe: mean(pick('fe')), feSd: sd(pick('fe')),
      spread: (Math.max(...pick('I')) - Math.min(...pick('I'))) / mean(pick('I')),
    };
  });

  const volFit = linearFit(rows.map((r) => r.I), rows.map((r) => r.H));
  const ivFit = linearFit(rows.map((r) => r.V), rows.map((r) => r.I));
  const faradayPerAmp = M.faradayVolume(1, 60);   // mL per A over a 60 s run
  const peak = groups.reduce((a, b) => (b.fe > a.fe ? b : a));

  return {
    rows, groups, volFit, ivFit, faradayPerAmp, peak,
    onsetV: -ivFit.intercept / ivFit.slope,
    marginalFE: volFit.slope / faradayPerAmp,
  };
}

// Loads the raw trials CSV (the same file offered as a download).
export function parseCsv(text) {
  const lines = text.replace(/^﻿/, '').trim().split(/\r?\n/);
  const head = lines[0].split(',').map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const v = line.split(','), r = {};
    head.forEach((h, i) => { r[h] = (v[i] ?? '').trim(); });
    return r;
  });
}

let cache = null;
export function loadTrials() {
  if (!cache) {
    cache = fetch('data/electrolysis_data.csv')
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); })
      .then((t) => parseCsv(t).map((r) => ({
        n: +r['Trial'], V: parseFloat(r['Voltage (V)']), I: parseFloat(r['Current (A)']),
        H: parseFloat(r['Hydrogen Volume (mL)']), notes: r['Notes'],
      })).filter((t) => Number.isFinite(t.V) && Number.isFinite(t.I) && Number.isFinite(t.H)));
  }
  return cache;
}

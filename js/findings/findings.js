// Findings tab: fills the tables and the model numbers from the data, and draws
// the charts with Plotly (loaded only the first time the tab opens).
import { loadTrials } from '../data.js';
import { analyze } from './stats.js';

const M = window.H2Model;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Chart colors. Checked with the dataviz palette validator on the card surface
// (#1c1528, dark mode): lightness band, chroma floor, colorblind separation and
// contrast all pass. Violet = what I measured; apricot = fits and the model.
const C = {
  measured: '#9c7fd7',
  fit: '#d4864e',
  ref: '#a89cbb',        // reference lines (Faraday's law, 1.23 V): secondary text color
  context: '#6f6482',    // individual trials behind the means
  surface: '#1d1629',    // marker rings, so overlapping points stay readable
  grid: 'rgba(185, 163, 214, 0.09)',
  axis: 'rgba(185, 163, 214, 0.22)',
  text: '#a89cbb',
  ink: '#ece6f5',
};

let started = null;

export function initFindings() {
  if (!started) started = run();
  return started;
}

async function run() {
  let s;
  try {
    const trials = await loadTrials();
    if (!M.fitted.fitted) M.fit(trials);
    s = analyze(trials);
  } catch (err) {
    console.warn('Findings data did not load.', err);
    $$('[data-table] tbody').forEach((tb) => { tb.innerHTML = '<tr><td colspan="7" class="muted">The data file did not load. Use the download links below.</td></tr>'; });
    return;
  }
  fillTables(s);
  fillModel(s);
  try {
    await Promise.all([loadPlotly(), document.fonts ? document.fonts.ready : null]);
    drawCharts(s);
  } catch (err) {
    console.warn('Charts did not load.', err);
    $$('[data-chart]').forEach((el) => {
      el.classList.add('chart-failed');
      el.textContent = 'The chart library did not load. The tables in Data have the same numbers.';
    });
  }
}

function loadPlotly() {
  if (window.Plotly) return Promise.resolve(window.Plotly);
  return new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = 'vendor/plotly/plotly-basic.min.js';
    sc.async = true;
    sc.onload = () => (window.Plotly ? resolve(window.Plotly) : reject(new Error('Plotly missing')));
    sc.onerror = () => reject(new Error('Plotly failed to load'));
    document.head.appendChild(sc);
  });
}

/* ---------------- tables ---------------- */
const f = (x, d) => x.toFixed(d);
const pm = (m, s, d) => `${f(m, d)} ± ${f(s, d)}`;

function cell(tr, text, cls) {
  const td = document.createElement('td');
  td.textContent = text;          // notes come from the CSV: text only, never HTML
  if (cls) td.className = cls;
  tr.appendChild(td);
}

function fillTables(s) {
  const sum = $('[data-table="summary"] tbody');
  sum.textContent = '';
  for (const g of s.groups) {
    const tr = document.createElement('tr');
    if (g === s.peak) tr.className = 'is-peak';
    cell(tr, f(g.V, 1));
    cell(tr, pm(g.I, g.Isd, 3));
    cell(tr, pm(g.H, g.Hsd, 3));
    cell(tr, pm(g.P, g.Psd, 3));
    cell(tr, pm(g.fe * 100, g.feSd * 100, 1));
    sum.appendChild(tr);
  }
  const all = $('[data-table="trials"] tbody');
  all.textContent = '';
  for (const r of s.rows) {
    const tr = document.createElement('tr');
    cell(tr, String(r.n));
    cell(tr, f(r.V, 1));
    cell(tr, f(r.I, 3));
    cell(tr, f(r.H, 2));
    cell(tr, f(r.predicted, 3));
    cell(tr, f(r.fe * 100, 1));
    cell(tr, r.notes || '', 'note-cell');
    all.appendChild(tr);
  }
}

/* ---------------- model numbers ---------------- */
function setF(k, t) { $$(`[data-f="${k}"]`).forEach((el) => { el.textContent = t; }); }

function fillModel(s) {
  setF('cEff', f(M.fitted.cEff, 3));
  let worst = 0;
  for (const g of s.groups) worst = Math.max(worst, Math.abs(M.solve({ V: g.V }).I - g.I) / g.I);
  setF('modelDev', f(worst * 100, 1));

  const r = M.solve({ V: 5.5 });
  setF('I55', f(r.I, 3));
  const parts = { rev: r.Erev, act: r.activation, ohm: r.ohmic };
  for (const k in parts) {
    const el = $(`[data-b="${k}"]`);
    if (el) el.textContent = `${f(parts[k], 2)} V`;
    const bar = $(`[data-bw="${k}"]`);
    if (bar) bar.style.width = `${(parts[k] / r.V) * 100}%`;
  }
}

/* ---------------- charts ---------------- */
function axis(title, extra = {}) {
  return {
    title: { text: title, font: { size: 12.5, color: '#cfc5dd' }, standoff: 10 },
    gridcolor: C.grid, gridwidth: 1, zeroline: false,
    linecolor: C.axis, linewidth: 1, showline: true, ticks: '',
    tickfont: { family: 'IBM Plex Mono, ui-monospace, monospace', size: 11, color: C.text },
    fixedrange: true, automargin: true,
    ...extra,
  };
}

function layout(el, x, y, extra = {}) {
  const narrow = el.clientWidth < 520;
  return {
    paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: 'Rubik, system-ui, sans-serif', size: 12, color: C.text },
    margin: narrow ? { l: 46, r: 10, t: 12, b: 42 } : { l: 58, r: 18, t: 14, b: 48 },
    xaxis: x, yaxis: y,
    showlegend: false,
    hovermode: 'closest', hoverdistance: 24,
    dragmode: false,
    hoverlabel: {
      bgcolor: '#241c33', bordercolor: 'rgba(185, 163, 214, 0.35)',
      font: { family: 'Rubik, system-ui, sans-serif', size: 12.5, color: C.ink }, align: 'left',
    },
    ...extra,
  };
}

const CONFIG = { displayModeBar: false, responsive: true, scrollZoom: false, doubleClick: false };
const point = (color, size = 12) => ({ color, size, line: { color: C.surface, width: 2 } });
const note = (text, x, y, extra = {}) => ({
  text, x, y, showarrow: false, font: { size: 11.5, color: C.text }, ...extra,
});

function drawCharts(s) {
  const P = window.Plotly;
  const draw = (key, traces, lay) => {
    const el = $(`[data-chart="${key}"]`);
    if (!el) return;
    P.newPlot(el, traces, lay(el), CONFIG);
  };

  // 1. H2 volume vs current
  const far = s.faradayPerAmp, vf = s.volFit;
  draw('volume', [
    { x: [0, 0.235], y: [0, far * 0.235], mode: 'lines', line: { color: C.ref, width: 1.5, dash: '6px,4px' }, hoverinfo: 'skip' },
    { x: [0.045, 0.228], y: [0.045, 0.228].map((i) => vf.slope * i + vf.intercept), mode: 'lines', line: { color: C.fit, width: 2 }, hoverinfo: 'skip' },
    {
      x: s.rows.map((r) => r.I), y: s.rows.map((r) => r.H), mode: 'markers', marker: point(C.measured),
      customdata: s.rows.map((r) => [r.n, r.V, r.fe * 100, r.predicted]),
      hovertemplate: '<b>Trial %{customdata[0]}</b> · %{customdata[1]:.1f} V<br>%{x:.3f} A → %{y:.2f} mL H<sub>2</sub><br>%{customdata[2]:.1f}% of the %{customdata[3]:.2f} mL predicted<extra></extra>',
    },
  ], (el) => layout(el,
    axis('Current (A)', { range: [0.03, 0.235], dtick: 0.05, tickformat: '.2f' }),
    axis('H<sub>2</sub> collected (mL)', { range: [0, 1.8], dtick: 0.4, tickformat: '.1f' }),
    { annotations: [note(`Faraday’s law, ${f(far, 2)} mL/A`, 0.232, far * 0.232, { xanchor: 'right', yanchor: 'bottom', yshift: 6 })] },
  ));

  // 2. efficiency vs voltage: trials behind, mean ± SD in front
  const offs = [-0.07, 0, 0.07];
  const seen = new Map();
  const trialX = s.rows.map((r) => { const k = seen.get(r.V) || 0; seen.set(r.V, k + 1); return r.V + offs[k % 3]; });
  const peak = s.peak;
  draw('efficiency', [
    {
      x: trialX, y: s.rows.map((r) => r.fe * 100), mode: 'markers', marker: point(C.context, 9),
      customdata: s.rows.map((r) => [r.n, r.V]),
      hovertemplate: 'Trial %{customdata[0]} · %{customdata[1]:.1f} V<br><b>%{y:.1f}%</b><extra></extra>',
    },
    {
      x: s.groups.map((g) => g.V), y: s.groups.map((g) => g.fe * 100), mode: 'lines+markers',
      line: { color: C.measured, width: 2 }, marker: point(C.measured, 13),
      error_y: { type: 'data', array: s.groups.map((g) => g.feSd * 100), color: C.measured, thickness: 1.5, width: 5 },
      customdata: s.groups.map((g) => g.feSd * 100),
      hovertemplate: '<b>%{y:.1f} ± %{customdata:.1f}%</b><br>%{x:.1f} V, mean of 3 trials<extra></extra>',
    },
  ], (el) => layout(el,
    axis('Cell voltage (V)', { range: [3.7, 6.8], dtick: 0.5, tickformat: '.1f' }),
    axis('Faradaic efficiency', { range: [55, 95], dtick: 10, ticksuffix: '%' }),
    {
      shapes: [{ type: 'rect', xref: 'x', yref: 'paper', x0: 5.75, x1: 6.8, y0: 0, y1: 1, fillcolor: 'rgba(185, 163, 214, 0.06)', line: { width: 0 }, layer: 'below' }],
      annotations: [
        note('bubbles escaped<br>the tubes', 6.27, 0, { yref: 'paper', yanchor: 'bottom', yshift: 8 }),
        note(`<b>${f(peak.fe * 100, 1)}%</b> at ${f(peak.V, 1)} V`, peak.V, peak.fe * 100 + peak.feSd * 100, { yanchor: 'bottom', yshift: 10, font: { size: 12, color: C.ink } }),
      ],
    },
  ));

  // 3. current vs voltage, fit extended to zero current
  const iv = s.ivFit, on = s.onsetV;
  const yAt = (v) => iv.slope * v + iv.intercept;
  draw('current', [
    { x: [on, 4.0], y: [0, yAt(4.0)], mode: 'lines', line: { color: C.fit, width: 2, dash: '6px,4px' }, hoverinfo: 'skip' },
    { x: [4.0, 6.5], y: [yAt(4.0), yAt(6.5)], mode: 'lines', line: { color: C.fit, width: 2 }, hoverinfo: 'skip' },
    {
      x: [on], y: [0], mode: 'markers', marker: { color: C.surface, size: 10, line: { color: C.fit, width: 2 } },
      hovertemplate: `<b>${f(on, 2)} V</b><br>apparent onset (fit reaches 0 A)<extra></extra>`, cliponaxis: false,
    },
    {
      x: s.rows.map((r) => r.V), y: s.rows.map((r) => r.I), mode: 'markers', marker: point(C.measured),
      customdata: s.rows.map((r) => r.n),
      hovertemplate: '<b>%{y:.3f} A</b> at %{x:.1f} V<br>Trial %{customdata}<extra></extra>',
    },
  ], (el) => layout(el,
    axis('Cell voltage (V)', { range: [0.8, 7], dtick: 1, tickformat: '.1f' }),
    axis('Current (A)', { range: [0, 0.24], dtick: 0.05, tickformat: '.2f' }),
    {
      shapes: [{ type: 'line', xref: 'x', yref: 'paper', x0: 1.23, x1: 1.23, y0: 0, y1: 1, line: { color: C.ref, width: 1.5, dash: '6px,4px' } }],
      annotations: [
        note('1.23 V<br>thermodynamic<br>minimum', 1.23, 1, { yref: 'paper', xanchor: 'left', yanchor: 'top', xshift: 6, align: 'left' }),
        note(`onset ≈ ${f(on, 1)} V`, on, 0, { xanchor: 'right', yanchor: 'bottom', xshift: -4, yshift: 8 }),
      ],
    },
  ));

  // 4. model curve against measured means
  const vs = [], is = [];
  for (let v = 0; v <= 7.0001; v += 0.05) { vs.push(+v.toFixed(2)); is.push(M.solve({ V: v }).I); }
  draw('model', [
    {
      x: vs, y: is, mode: 'lines', line: { color: C.fit, width: 2 },
      hovertemplate: 'Model: <b>%{y:.3f} A</b> at %{x:.2f} V<extra></extra>',
    },
    {
      x: s.groups.map((g) => g.V), y: s.groups.map((g) => g.I), mode: 'markers', marker: point(C.measured, 12),
      error_y: { type: 'data', array: s.groups.map((g) => g.Isd), color: C.measured, thickness: 1.5, width: 5 },
      customdata: s.groups.map((g) => [g.Isd, M.solve({ V: g.V }).I]),
      hovertemplate: 'Measured: <b>%{y:.3f} ± %{customdata[0]:.3f} A</b> at %{x:.1f} V<br>Model: %{customdata[1]:.3f} A<extra></extra>',
    },
  ], (el) => layout(el,
    axis('Cell voltage (V)', { range: [0, 7], dtick: 1, tickformat: '.0f' }),
    axis('Current (A)', { range: [0, 0.24], dtick: 0.05, tickformat: '.2f' }),
  ));
}

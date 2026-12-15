// Findings tab: fills the tables and the model numbers from the data, and draws
// the charts with Plotly (loaded only the first time the tab opens).
import { loadTrials } from '../data.js';
import { analyze } from './stats.js';

const M = window.H2Model;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Chart colors, as in the approved mockup. Lavender is what I measured and
// what I fit to it; apricot marks the reference lines (Faraday's law, 1.23 V).
const C = {
  accent: '#C4B5FD',     // trials, fits, the model
  ref: '#E9C08A',        // reference lines
  mean: '#ECE8F1',       // means ± SD
  trial: '#9A91AA',      // single trials behind the means
  join: '#6E6580',       // thin line joining the means
  band: '#241E2E',       // where bubbles escaped
  bg: '#1A1622',         // marker rings, so overlapping points stay readable
  axis: '#5D546C',
  grid: '#2B2536',
  tick: '#A79FB6',
  title: '#CFC8DA',
  ink: '#ECE8F1',
};
const SANS = '"IBM Plex Sans", system-ui, sans-serif';

let started = null;

export function initFindings() {
  if (!started) started = run();
  return started;
}

// A link straight to a section (#findings/data) scrolls before the table rows and
// fonts are in, and both change the page's height. Once they are in, line the
// heading up again, unless the reader has already started to scroll.
function holdAnchor() {
  let moved = false;
  const stop = () => { moved = true; };
  const kinds = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  kinds.forEach((t) => addEventListener(t, stop, { passive: true }));
  return () => {
    kinds.forEach((t) => removeEventListener(t, stop));
    const sec = location.hash.split('/')[1];
    const el = sec && document.getElementById(sec === 'methods' ? 'setup' : sec);
    if (!moved && el && document.body.dataset.view === 'findings') el.scrollIntoView({ block: 'start' });
  };
}

async function run() {
  const settle = holdAnchor();
  const fontsIn = document.fonts ? document.fonts.ready : Promise.resolve();
  let s;
  try {
    const trials = await loadTrials();
    if (!M.fitted.fitted) M.fit(trials);
    s = analyze(trials);
  } catch (err) {
    console.warn('Findings data did not load.', err);
    $$('[data-table] tbody').forEach((tb) => { tb.innerHTML = '<tr><td colspan="7" class="f-mut">The data file did not load. Use the download links below.</td></tr>'; });
    chartsFailed('The data file did not load. Use the download links below.');
    fontsIn.then(settle);
    return;
  }
  fillTables(s);
  fillMain(s);
  fillModel(s);
  fontsIn.then(settle);
  try {
    await Promise.all([loadPlotly(), fontsIn]);
    drawCharts(s);
  } catch (err) {
    console.warn('Charts did not load.', err);
    chartsFailed('The chart library did not load. The tables in Data have the same numbers.');
  }
}

function chartsFailed(text) {
  $$('[data-chart]').forEach((el) => {
    el.classList.add('is-failed');
    el.textContent = text;
  });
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

// text only, never HTML: the notes come straight from the CSV
function cell(tr, text, cls, tag = 'td') {
  const c = document.createElement(tag);
  c.textContent = text;
  if (tag === 'th') c.scope = 'row';
  if (cls) c.className = cls;
  tr.appendChild(c);
}

function fillTables(s) {
  // Table 5: averages by voltage
  const sum = $('[data-table="summary"] tbody');
  sum.textContent = '';
  for (const g of s.groups) {
    const tr = document.createElement('tr');
    if (g === s.peak) tr.className = 'is-peak';
    cell(tr, `${f(g.V, 1)} V`, null, 'th');
    cell(tr, pm(g.I, g.Isd, 3), 'num');
    cell(tr, pm(g.H, g.Hsd, 3), 'num');
    cell(tr, pm(g.P, g.Psd, 3), 'num');
    cell(tr, pm(g.fe * 100, g.feSd * 100, 1), 'num');
    sum.appendChild(tr);
  }
  // Table 7: all trials, with the notes as written
  const all = $('[data-table="trials"] tbody');
  all.textContent = '';
  for (const r of s.rows) {
    const tr = document.createElement('tr');
    cell(tr, String(r.n), null, 'th');
    cell(tr, f(r.V, 1), 'num');
    cell(tr, f(r.I, 3), 'num');
    cell(tr, f(r.H, 2), 'num');
    cell(tr, f(r.predicted, 3), 'num');
    cell(tr, f(r.fe * 100, 1), 'num');
    cell(tr, r.notes || '', 'f-notes f-mut');
    all.appendChild(tr);
  }
}

/* ---------------- numbers in the text ---------------- */
function setF(k, t) { $$(`[data-f="${k}"]`).forEach((el) => { el.textContent = t; }); }

// Table 1: the main results
function fillMain(s) {
  setF('peakFe', pm(s.peak.fe * 100, s.peak.feSd * 100, 1));
  setF('peakV', f(s.peak.V, 1));
  setF('peakN', String(s.peak.n));
  setF('volSlope', f(s.volFit.slope, 2));
  setF('faraday', f(s.faradayPerAmp, 2));
  setF('volR2', f(s.volFit.r2, 3));
  setF('nTrials', String(s.rows.length));
  setF('onset', f(s.onsetV, 1));
}

// the model paragraph and Figure 6
function fillModel(s) {
  setF('cEff', f(M.fitted.cEff, 3));
  let worst = 0;
  for (const g of s.groups) worst = Math.max(worst, Math.abs(M.solve({ V: g.V }).I - g.I) / g.I);
  setF('modelDev', f(worst * 100, 1));

  const r = M.solve({ V: 5.5 });
  setF('I55', f(r.I, 3));
  const parts = { rev: r.Erev, act: r.activation, ohm: r.ohmic };
  for (const k in parts) {
    const share = parts[k] / r.V;
    $$(`[data-b="${k}"]`).forEach((el) => { el.textContent = `${f(parts[k], 2)} V`; });
    $$(`[data-bp="${k}"]`).forEach((el) => { el.textContent = `${Math.round(share * 100)}%`; });
    $$(`[data-bw="${k}"]`).forEach((el) => { el.style.width = `${share * 100}%`; });
  }
}

/* ---------------- charts ---------------- */
// The mockup's charts are SVGs drawn at 640 × 372 and stretched to the column,
// so their text, margins and marks grow with it. These scale the same way
// (k = chart width / 640), with a floor so the text stays readable on a phone.
const scaleFor = (el) => Math.min(1.2, Math.max(0.92, el.clientWidth / 640));
// Below this width a legend inside the plot covers the data, so it moves above it.
const isNarrow = (el) => el.clientWidth < 520;
const r1 = (x) => Math.round(x * 10) / 10;

// Left and bottom axis lines, light horizontal gridlines, ticks outside.
function xAxis(k, title, extra = {}) {
  return {
    title: { text: title, font: { family: SANS, size: r1(15 * k), color: C.title }, standoff: r1(15 * k) },
    showline: true, linecolor: C.axis, linewidth: r1(1.2 * k), mirror: false,
    showgrid: false, zeroline: false,
    ticks: 'outside', ticklen: r1(6 * k), tickwidth: r1(1.2 * k), tickcolor: C.axis,
    tickfont: { family: SANS, size: r1(13 * k), color: C.tick },
    fixedrange: true, automargin: true,
    ...extra,
  };
}
function yAxis(k, title, extra = {}) {
  // no tick marks on y, as in the mockup: a clear tick just spaces the labels off the line
  return xAxis(k, title, {
    showgrid: true, gridcolor: C.grid, gridwidth: 1,
    tickcolor: 'rgba(0,0,0,0)', ticklen: r1(7 * k),
    ...extra,
  });
}

function layout(k, narrow, x, y, extra = {}) {
  const { legend, ...rest } = extra;
  const base = {
    bgcolor: 'rgba(0,0,0,0)', borderwidth: 0, itemwidth: 30,
    font: { family: SANS, size: r1(13.5 * k), color: C.title },
    traceorder: 'grouped', tracegroupgap: r1(2 * k),
    itemclick: false, itemdoubleclick: false,
  };
  return {
    paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: SANS, size: r1(13 * k), color: C.tick },
    margin: { l: r1(70 * k), r: r1(18 * k), t: r1(16 * k), b: r1(62 * k) },
    xaxis: x, yaxis: y,
    showlegend: true,
    // inside the plot at top left, one row per trace; on a phone, in rows above the plot
    legend: narrow
      ? { ...base, orientation: 'h', x: 0, y: 1.02, xanchor: 'left', yanchor: 'bottom', traceorder: 'normal' }
      : { ...base, x: 0.03, y: 0.97, xanchor: 'left', yanchor: 'top', ...legend },
    hovermode: 'closest', hoverdistance: 24,
    dragmode: false,
    hoverlabel: {
      bgcolor: '#221D2C', bordercolor: '#4A4259',
      font: { family: SANS, size: 13.5, color: C.ink }, align: 'left',
    },
    ...rest,
  };
}

const CONFIG = { displayModeBar: false, responsive: false, scrollZoom: false, doubleClick: false };
const dot = (k) => ({ color: C.accent, size: r1(10 * k), line: { color: C.bg, width: r1(1.5 * k) } });
const square = (k) => ({ symbol: 'square', color: C.mean, size: r1(9 * k), line: { color: C.bg, width: r1(1 * k) } });
const sdBars = (k, arr) => ({ type: 'data', array: arr, color: C.mean, thickness: r1(1.3 * k), width: r1(5 * k) });
const dash = (k, a, b) => `${r1(a * k)}px,${r1(b * k)}px`;
const note = (k, text, x, y, extra = {}) => ({
  text, x, y, showarrow: false, font: { family: SANS, size: r1(13 * k), color: C.tick }, ...extra,
});
// own legend row each; rank sets the legend order, which can differ from the drawing order
const named = (name, rank, t) => ({ name, legendgroup: name, legendrank: rank, ...t });

// Redraw at the new scale when a chart's width changes enough (window resized,
// phone turned, or the tab shown again); otherwise just fit it to its box.
const charts = [];
const ro = typeof ResizeObserver === 'function' ? new ResizeObserver((entries) => {
  for (const e of entries) {
    const c = charts.find((x) => x.el === e.target);
    if (!c || !c.el.clientWidth) continue;
    clearTimeout(c.t);
    c.t = setTimeout(() => {
      const k = scaleFor(c.el), narrow = isNarrow(c.el);
      if (Math.abs(k - c.k) >= 0.02 || narrow !== c.narrow) {
        c.k = k; c.narrow = narrow;
        const [traces, lay] = c.build(k, narrow);
        window.Plotly.react(c.el, traces, lay, CONFIG);
      } else {
        window.Plotly.Plots.resize(c.el);
      }
    }, 120);
  }
}) : null;

function drawCharts(s) {
  const P = window.Plotly;
  const draw = (key, build) => {
    const el = $(`[data-chart="${key}"]`);
    if (!el) return;
    const k = scaleFor(el), narrow = isNarrow(el);
    const [traces, lay] = build(k, narrow);
    P.newPlot(el, traces, lay, CONFIG);
    charts.push({ el, build, k, narrow, t: 0 });
    if (ro) ro.observe(el);
  };

  // Figure 2: H2 volume against current, with the fit and Faraday's law
  const far = s.faradayPerAmp, vf = s.volFit;
  const span = [0.045, 0.225];
  draw('volume', (k, narrow) => [[
    named(`Faraday’s law: ${f(far, 2)} mL/A`, 3, {
      x: span, y: span.map((i) => far * i),
      mode: 'lines', line: { color: C.ref, width: r1(1.8 * k), dash: dash(k, 6, 4) }, hoverinfo: 'skip',
    }),
    named(`Fit: ${f(vf.slope, 2)} mL/A`, 2, {
      x: span, y: span.map((i) => vf.slope * i + vf.intercept),
      mode: 'lines', line: { color: C.accent, width: r1(2.2 * k) }, hoverinfo: 'skip',
    }),
    named(`Trials (${s.rows.length})`, 1, {
      x: s.rows.map((r) => r.I), y: s.rows.map((r) => r.H), mode: 'markers', marker: dot(k),
      customdata: s.rows.map((r) => [r.n, r.V, r.fe * 100, r.predicted]),
      hovertemplate: '<b>Trial %{customdata[0]}</b> · %{customdata[1]:.1f} V<br>%{x:.3f} A → %{y:.2f} mL H<sub>2</sub><br>%{customdata[2]:.1f}% of the %{customdata[3]:.2f} mL predicted<extra></extra>',
    }),
  ], layout(k, narrow,
    xAxis(k, 'Current (A)', { range: [0.04, 0.23], tick0: 0, dtick: 0.05, tickformat: '.2f' }),
    yAxis(k, 'H<sub>2</sub> collected (mL)', { range: [0, 1.7], tick0: 0, dtick: 0.4, tickformat: '.1f' }),
  )]);

  // Figure 3: efficiency against voltage. Single trials sit 0.07 V apart just
  // left of their mean, as in the mockup, so the mean square hides none of them.
  const offs = [-0.23, -0.16, -0.09];
  const seen = new Map();
  const trialX = s.rows.map((r) => { const i = seen.get(r.V) || 0; seen.set(r.V, i + 1); return r.V + offs[i % 3]; });
  const peak = s.peak;
  const Vs = s.groups.map((g) => g.V), fe = s.groups.map((g) => g.fe * 100);
  draw('efficiency', (k, narrow) => [[
    { x: Vs, y: fe, mode: 'lines', line: { color: C.join, width: r1(1.2 * k) }, hoverinfo: 'skip', showlegend: false },
    named('Single trial', 1, {
      x: trialX, y: s.rows.map((r) => r.fe * 100), mode: 'markers',
      marker: { symbol: 'circle-open', color: C.trial, size: r1(8 * k), line: { width: r1(1.4 * k) } },
      customdata: s.rows.map((r) => [r.n, r.V]),
      hovertemplate: 'Trial %{customdata[0]} · %{customdata[1]:.1f} V<br><b>%{y:.1f}%</b><extra></extra>',
    }),
    named(`Mean ± SD of ${peak.n}`, 2, {
      x: Vs, y: fe, mode: 'markers', marker: square(k),
      error_y: sdBars(k, s.groups.map((g) => g.feSd * 100)),
      customdata: s.groups.map((g) => g.feSd * 100),
      hovertemplate: '<b>%{y:.1f} ± %{customdata:.1f}%</b><br>%{x:.1f} V, mean of 3 trials<extra></extra>',
    }),
  ], layout(k, narrow,
    xAxis(k, 'Cell voltage (V)', { range: [3.75, 6.75], tick0: 4, dtick: 0.5, tickformat: '.1f' }),
    yAxis(k, 'Faradaic efficiency (%)', { range: [60, 92], tick0: 60, dtick: 5 }),
    {
      legend: { x: 0.27, y: 0.29 },   // bottom middle, under the rising means
      shapes: [{ type: 'rect', xref: 'x', yref: 'paper', x0: 5.75, x1: 6.75, y0: 0, y1: 1, fillcolor: C.band, line: { width: 0 }, layer: 'below' }],
      annotations: [
        note(k, '<i>bubbles escaped<br>the tube</i>', 6.25, 0, { yref: 'paper', yanchor: 'bottom', yshift: r1(10 * k) }),
        note(k, `${f(peak.fe * 100, 1)}%`, peak.V, (peak.fe + peak.feSd) * 100, { yanchor: 'bottom', yshift: r1(6 * k), font: { family: SANS, size: r1(13.5 * k), color: C.ink } }),
      ],
    },
  )]);

  // Figure 4: current against voltage, the fit extended down to zero current
  const iv = s.ivFit, on = s.onsetV;
  const yAt = (v) => iv.slope * v + iv.intercept;
  draw('current', (k, narrow) => [[
    named('Fit extended to zero current', 3, {
      x: [on, 4.0], y: [0, yAt(4.0)],
      mode: 'lines', line: { color: C.accent, width: r1(1.8 * k), dash: dash(k, 6, 4) }, hoverinfo: 'skip',
    }),
    named(`Fit: ${f(iv.slope, 3)} A/V`, 2, {
      x: [4.0, 6.5], y: [yAt(4.0), yAt(6.5)],
      mode: 'lines', line: { color: C.accent, width: r1(2.2 * k) }, hoverinfo: 'skip',
    }),
    {
      x: [on], y: [0], mode: 'markers', showlegend: false, cliponaxis: false,
      marker: { symbol: 'diamond', color: C.bg, size: r1(13 * k), line: { color: C.ink, width: r1(1.4 * k) } },
      hovertemplate: `<b>${f(on, 2)} V</b><br>apparent onset (fit reaches 0 A)<extra></extra>`,
    },
    named('Trials', 1, {
      x: s.rows.map((r) => r.V), y: s.rows.map((r) => r.I), mode: 'markers', marker: dot(k),
      customdata: s.rows.map((r) => r.n),
      hovertemplate: '<b>%{y:.3f} A</b> at %{x:.1f} V<br>Trial %{customdata}<extra></extra>',
    }),
  ], layout(k, narrow,
    xAxis(k, 'Cell voltage (V)', { range: [0, 7], tick0: 0, dtick: 1, tickformat: 'd' }),
    yAxis(k, 'Current (A)', { range: [0, 0.23], tick0: 0, dtick: 0.05, tickformat: '.2f' }),
    {
      shapes: [{ type: 'line', xref: 'x', yref: 'y', x0: 1.23, x1: 1.23, y0: 0, y1: 0.12, line: { color: C.ref, width: r1(1.4 * k), dash: dash(k, 2, 4) } }],
      annotations: [
        note(k, '1.23 V minimum', 1.23, 0.12, { xanchor: 'left', yanchor: 'top', xshift: r1(6 * k), yshift: r1(2 * k), font: { family: SANS, size: r1(13 * k), color: C.ref } }),
        // on a phone the one-line label would run across the 1.23 V line, so it wraps
        note(k, `onset${narrow ? '<br>' : ' '}≈ ${f(on, 1)} V`, on, 0, { xanchor: 'right', yanchor: 'bottom', align: 'right', xshift: r1(-8 * k), yshift: r1(10 * k), font: { family: SANS, size: r1(13 * k), color: C.ink } }),
      ],
    },
  )]);

  // Figure 5: the model curve against the measured means
  const vs = [], is = [];
  for (let v = 0; v <= 7.0001; v += 0.05) { vs.push(+v.toFixed(2)); is.push(M.solve({ V: v }).I); }
  draw('model', (k, narrow) => [[
    named('Model', 1, {
      x: vs, y: is, mode: 'lines', line: { color: C.accent, width: r1(2.4 * k) },
      hovertemplate: 'Model: <b>%{y:.3f} A</b> at %{x:.2f} V<extra></extra>',
    }),
    named('Measured, mean ± SD', 2, {
      x: Vs, y: s.groups.map((g) => g.I), mode: 'markers', marker: square(k),
      error_y: sdBars(k, s.groups.map((g) => g.Isd)),
      customdata: s.groups.map((g) => [g.Isd, M.solve({ V: g.V }).I]),
      hovertemplate: 'Measured: <b>%{y:.3f} ± %{customdata[0]:.3f} A</b> at %{x:.1f} V<br>Model: %{customdata[1]:.3f} A<extra></extra>',
    }),
  ], layout(k, narrow,
    xAxis(k, 'Cell voltage (V)', { range: [0, 7], tick0: 0, dtick: 1, tickformat: 'd' }),
    yAxis(k, 'Current (A)', { range: [0, 0.23], tick0: 0, dtick: 0.05, tickformat: '.2f' }),
  )]);
}

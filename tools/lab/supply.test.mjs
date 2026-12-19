// The supply, dials and pour timing, checked in Node against the site's own
// model: model.js fitted to data/electrolysis_data.csv, as app.js does at boot.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
globalThis.window = { H2Model: require('../../js/model.js') };
const { parseCsv } = await import('../../js/data.js');
const P = await import('../../js/physics.js');
const { output, limitMax } = await import('../../js/supply.js');
const { turnDial, NOTCH, SPACING_MM, vMax } = await import('../../js/lab/dials.js');
const { POUR_MS, transfer } = await import('../../js/lab/timing.js');

const csv = await readFile(new URL('../../data/electrolysis_data.csv', import.meta.url), 'utf8');
const trials = parseCsv(csv).map((r) => ({
  n: +r['Trial'], V: parseFloat(r['Voltage (V)']), I: parseFloat(r['Current (A)']),
  H: parseFloat(r['Hydrogen Volume (mL)']), notes: r['Notes'],
})).filter((t) => Number.isFinite(t.V) && Number.isFinite(t.I) && Number.isFinite(t.H));
window.H2Model.fit(trials);
P.setTrials(trials);

const base = { V: 5.5, levelMl: 500, sodaG: P.startSodaG(), spacingMm: 38, spilledMl: 0, mode: 'mine', limitA: limitMax, off: false };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);
let n = 0;
const ok = (what) => { n++; console.log('ok', what); };

// C.V: the full 10 A limit gives the model's own operating point
const cv = output(base);
const op = P.opFromState(base);
assert.equal(cv.cc, false);
assert.equal(cv.V, op.V);
assert.equal(cv.I, op.I);
near(cv.I, 0.139, 0.0015, 'current at 5.5 V');
ok(`C.V at 5.50 V: ${cv.I.toFixed(3)} A, same as opFromState`);

// a limit just above the draw changes nothing
assert.equal(output({ ...base, limitA: cv.I + 0.001 }).cc, false);
ok('a limit above the draw stays C.V');

// C.C: the delivered voltage drops until the current equals the limit
for (const limitA of [0.1, 0.05, 0.01]) {
  const r = output({ ...base, limitA });
  assert.equal(r.cc, true);
  near(r.I, limitA, 1e-6, `C.C current at ${limitA} A`);
  assert.ok(r.V < base.V, 'C.C lowers the voltage');
  assert.equal(r.setV, base.V, 'the setting is kept apart from the output');
  ok(`C.C at ${limitA} A: ${r.V.toFixed(3)} V delivered, ${base.V} V set`);
}
// the delivered voltage rises with the limit
const vs = [0.02, 0.05, 0.08, 0.12].map((limitA) => output({ ...base, limitA }).V);
assert.deepEqual([...vs].sort((a, b) => a - b), vs);
ok('delivered voltage rises with the limit');

// power off delivers nothing, whatever the dials say
const off = output({ ...base, off: true });
assert.equal(off.V, 0);
assert.equal(off.I, 0);
assert.equal(off.off, true);
assert.equal(off.cc, false);
ok('power off: 0 V, 0 A');

// the improved setup goes through the same supply
const better = output({ ...base, mode: 'improved' });
near(better.I, 2.332, 0.01, 'improved current at 5.5 V');
const betterCC = output({ ...base, mode: 'improved', limitA: 1 });
assert.equal(betterCC.cc, true);
near(betterCC.I, 1, 1e-6, 'improved C.C');
ok(`improved: ${better.I.toFixed(3)} A in C.V, 1 A in C.C at ${betterCC.V.toFixed(3)} V`);

// dials: a drag moves by the kit's steps and stops at the ends
assert.equal(turnDial('coarse', 5.5, -20), 4.82);
assert.equal(turnDial('fine', 5.5, 30), 5.56);
assert.equal(turnDial('coarse', 6.4, 500), vMax);
assert.equal(turnDial('coarse', 0.2, -500), 0);
assert.equal(turnDial('ampCoarse', 10, 500), limitMax);
assert.ok(turnDial('ampFine', 0.1, -40) < 0.1);
assert.ok(NOTCH.coarse > NOTCH.fine && NOTCH.ampCoarse > NOTCH.ampFine);
assert.deepEqual(SPACING_MM, [24, 48]);
ok('dial steps and ends');

// pour: 5.35 s, the level follows startMl + 100 * transfer(progress), adding 100 mL once
assert.equal(POUR_MS, 5350);
assert.equal(transfer(0), 0);
assert.equal(transfer(1), 1);
let last = 0;
for (let i = 0; i <= 200; i++) {
  const t = transfer(i / 200);
  assert.ok(t >= last - 1e-12, 'transfer never runs backwards');
  last = t;
}
assert.equal(500 + Math.round(100 * transfer(1)), 600);
ok('pour timing and transfer curve');

console.log(`${n} checks passed`);

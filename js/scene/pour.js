// Pouring water from the small beaker into the cell. Click to pour 100 mL;
// press and hold to keep pouring. The beaker lifts over the main beaker and
// tips just far enough for water to reach its lip, tipping further as it
// empties. The level rises by the poured volume over the beaker's cross-section
// (State.levelMl); past the rim, water runs down the outside and pools on the table.
import * as THREE from 'three';
import * as State from '../state.js';
import { RIM_ML } from '../physics.js';
import { GEO, levelY } from './apparatus.js';
import { liquid, liquidSurface, COLORS } from './materials.js';
import { cableGeometry } from './shapes.js';

const CLICK_ML = 100;
const RATE = 90;                 // mL/s while pouring
const SMALL_FULL = 150;          // the small beaker starts with 150 mL
const LIFT_S = 0.85, RETURN_S = 0.8, REFILL_S = 1.4;
const G = 980;                   // cm/s², for the falling stream
const LIP_AT = new THREE.Vector3(3.4, 15.4, 2.7);   // over the cell, clear of the tubes and leads
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

export function createPour({ canvas, controls, picker, small, scene, ui, st, onBusy }) {
  const P = small.userData.parts;
  const host = canvas.parentElement;
  const rest = { pos: small.position.clone(), th: 0 };
  P.setMl(SMALL_FULL);

  // origin of the small beaker that puts its lip at LIP_AT when tipped by th
  function poseFor(th) {
    const x = P.lip.x * Math.cos(th) - P.lip.y * Math.sin(th);
    const y = P.lip.x * Math.sin(th) + P.lip.y * Math.cos(th);
    return new THREE.Vector3(LIP_AT.x - x, LIP_AT.y - y, LIP_AT.z);
  }
  function setPose(pos, th) {
    small.position.copy(pos);
    small.rotation.set(0, 0, th);
    P.updateWater();
    // the contact shadow stays on the table and fades as the beaker lifts
    P.shadow.visible = pos.y < 3;
  }

  /* ---------- the falling stream and its ripple ---------- */
  const streamGeo = new THREE.CylinderGeometry(0.15, 0.2, 1, 14, 1, true);
  streamGeo.translate(0, -0.5, 0);           // top at 0, hangs down 1
  const stream = new THREE.Mesh(streamGeo, liquid({ color: COLORS.water, min: 0.28, max: 0.62, emissive: 0x3a2e58 }));
  stream.renderOrder = 9;
  stream.visible = false;
  stream.userData.noPick = true;
  scene.add(stream);
  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.55, 40), liquidSurface(0xe7def6, 0.35));
  ripple.rotation.x = -Math.PI / 2;
  ripple.renderOrder = 4;
  ripple.visible = false;
  ripple.userData.noPick = true;
  scene.add(ripple);
  let head = null, tail = null, vHead = 0, vTail = 0, flowing = false;

  /* ---------- overflow: a trickle down the outside, a puddle on the table ---------- */
  const outDir = new THREE.Vector3(LIP_AT.x, 0, LIP_AT.z).normalize();
  const R = GEO.beaker.rOut, H = GEO.beaker.h;
  const at = (r, y) => new THREE.Vector3(outDir.x * r, y, outDir.z * r);
  const spillLine = cableGeometry([at(R - 0.4, H - 0.05), at(R + 0.05, H + 0.12), at(R + 0.25, H - 0.6), at(R + 0.22, 6), at(R + 0.3, 1.2), at(R + 1.0, 0.06)], 0.1, 80);
  const spill = new THREE.Mesh(spillLine.geometry, liquid({ color: COLORS.water, min: 0.3, max: 0.65 }));
  spill.renderOrder = 9;
  spill.visible = false;
  spill.userData.noPick = true;
  scene.add(spill);
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 48), liquidSurface(0xb7a8dd, 0.42));
  puddle.rotation.x = -Math.PI / 2;
  puddle.renderOrder = 1;
  puddle.visible = false;
  puddle.userData.noPick = true;
  scene.add(puddle);
  let spillGlow = 0, puddleR = 0;
  function puddleTarget(ml) { return ml > 0 ? Math.min(9, 1.4 + 0.55 * Math.sqrt(ml)) : 0; }

  /* ---------- state machine ---------- */
  let wasFlowing = false;
  let phase = 'rest';       // rest | lift | pour | return | refill
  let t = 0, from = null, want = 0, holding = false, pressT = 0, pouredNow = 0, refillFrom = 0;
  const busy = () => phase !== 'rest';

  function begin(amount, hold) {
    if (State.locked()) { ui.toast('Settings stay fixed while a trial runs'); return false; }
    if (State.get().mode === 'improved') { ui.toast('The improved setup is fixed. Switch to “My setup” to change things.'); return false; }
    if (phase === 'pour') { want += amount; holding = hold; return true; }
    if (phase !== 'rest') return false;
    if (P.ml < 1) return false;
    want = amount; holding = hold; pouredNow = 0;
    from = { pos: small.position.clone(), th: small.rotation.z };
    phase = 'lift'; t = 0;
    if (onBusy) onBusy(true);
    return true;
  }
  function release() {
    if (!holding) return;
    holding = false;
    // a quick click still pours the full 100 mL; a long hold stops where it is
    if (phase === 'lift' || phase === 'pour') want = Math.max(pouredNow, CLICK_ML);
  }

  function addToCell(dml) {
    const s = State.get();
    let level = s.levelMl + dml, spilled = s.spilledMl;
    if (level > RIM_ML) { spilled += level - RIM_ML; level = RIM_ML; spillGlow = 1; }
    if (spilled > s.spilledMl && s.spilledMl === 0) ui.toast('The beaker overflowed. “Reset setup” cleans up.', 3600);
    State.set({ levelMl: level, spilledMl: spilled }, 'pour');
  }

  const lipW = new THREE.Vector3();
  function tick(dt) {
    t += dt;
    if (phase === 'lift') {
      const thEnd = Math.max(0, P.tiltFor(P.ml) - 0.06);
      const to = poseFor(thEnd);
      const k = Math.min(1, t / LIFT_S), e = ease(k);
      const pos = from.pos.clone().lerp(to, e);
      pos.y += Math.sin(Math.PI * k) * 2.2;      // a little arc over the rim
      setPose(pos, from.th + (thEnd - from.th) * ease(Math.max(0, (k - 0.35) / 0.65)));
      if (k >= 1) { phase = 'pour'; t = 0; }
    } else if (phase === 'pour') {
      const left = holding ? Infinity : want - pouredNow;
      const dml = Math.min(RATE * dt, P.ml, Math.max(0, left));
      if (dml > 0) {
        P.setMl(P.ml - dml);
        pouredNow += dml;
        addToCell(dml);
      }
      const th = P.tiltFor(P.ml) + 0.05;
      setPose(poseFor(th), th);
      flowing = dml > 0;
      if ((!holding && pouredNow >= want - 1e-6) || P.ml < 0.5) {
        flowing = false;
        from = { pos: small.position.clone(), th: small.rotation.z };
        phase = 'return'; t = 0;
      }
    } else if (phase === 'return') {
      const k = Math.min(1, t / RETURN_S), e = ease(k);
      const pos = from.pos.clone().lerp(rest.pos, e);
      pos.y += Math.sin(Math.PI * k) * 1.6;
      setPose(pos, from.th * (1 - ease(Math.min(1, k / 0.6))));
      if (k >= 1) {
        setPose(rest.pos, 0);
        if (P.ml < 1) { phase = 'refill'; t = 0; refillFrom = P.ml; ui.toast('Refilling the water beaker'); }
        else { phase = 'rest'; if (onBusy) onBusy(false); }
        st.renderer.shadowMap.needsUpdate = true;
      }
    } else if (phase === 'refill') {
      const k = Math.min(1, t / REFILL_S);
      P.setMl(refillFrom + (SMALL_FULL - refillFrom) * ease(k));
      if (k >= 1) { phase = 'rest'; if (onBusy) onBusy(false); }
    }

    if (flowing !== wasFlowing) { wasFlowing = flowing; if (ui.pouring) ui.pouring(flowing); }

    // stream: the head falls from the lip when pouring starts, the tail when it stops
    const surfaceY = levelY(State.get().levelMl);
    small.localToWorld(lipW.copy(P.lip));
    if (flowing) {
      if (head === null) { head = lipW.y; vHead = 0; }
      tail = null;
    } else if (head !== null && tail === null) { tail = lipW.y; vTail = 0; }
    if (head !== null) {
      vHead += G * dt * 0.35;                    // slowed a bit so the eye can follow it
      head = Math.max(surfaceY, head - vHead * dt);
      let top = lipW.y;
      if (tail !== null) {
        vTail += G * dt * 0.35;
        tail -= vTail * dt;
        top = tail;
      }
      if (top <= surfaceY + 0.02) { head = tail = null; stream.visible = false; ripple.visible = false; }
      else {
        stream.visible = true;
        stream.position.set(lipW.x + 0.12, top, lipW.z);
        stream.scale.set(1, Math.max(0.01, top - head), 1);
        const landed = head <= surfaceY + 0.01;
        ripple.visible = landed;
        if (landed) {
          ripple.position.set(lipW.x + 0.12, surfaceY + 0.02, lipW.z);
          const s = 1 + 0.25 * Math.sin(performance.now() / 90);
          ripple.scale.set(s, s, 1);
        }
      }
    }

    // overflow trickle fades after the pour stops; the puddle eases to its size
    spillGlow = Math.max(0, spillGlow - dt * 0.8);
    spill.visible = spillGlow > 0.02;
    const pr = puddleTarget(State.get().spilledMl);
    puddleR += (pr - puddleR) * Math.min(1, dt * 1.5);
    puddle.visible = puddleR > 0.05;
    if (puddle.visible) {
      const c = at(R + 0.6 + puddleR * 0.55, 0.035);
      puddle.position.copy(c);
      puddle.scale.set(puddleR, puddleR * 0.82, 1);
    }
  }

  /* ---------- input: click to pour 100 mL, hold to keep pouring ---------- */
  let pressId = null;
  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (picker.partAt(e.clientX, e.clientY) !== 'waterBeaker') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    pressId = e.pointerId;
    pressT = performance.now();
    canvas.setPointerCapture(e.pointerId);
    ui.hideTooltip();
    // a short press pours 100 mL; holding keeps it going
    begin(Infinity, true);
  }, { capture: true });
  const up = (e) => {
    if (e.pointerId !== pressId) return;
    pressId = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    release();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  return {
    tick,
    busy,
    pour(ml = CLICK_ML) { return begin(ml, false); },
    get smallMl() { return P.ml; },
    get phase() { return phase; },
    reset() {
      if (phase !== 'rest') return;
      P.setMl(SMALL_FULL);
    },
  };
}

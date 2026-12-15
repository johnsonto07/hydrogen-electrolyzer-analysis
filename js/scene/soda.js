// Adding baking soda: click the bag and the scoop carries 1 g over the cell and
// tips it in. The powder sinks and dissolves. Past saturation (about 96 g per
// liter at 20 °C) it stops dissolving and settles in a small heap on the bottom.
import * as THREE from 'three';
import * as State from '../state.js';
import { soda } from '../physics.js';
import { GEO, levelY } from './apparatus.js';
import { matte } from './materials.js';

const GRAMS_PER_CLICK = 1;
const OVER = new THREE.Vector3(-0.6, 16.2, 3.1);    // above the cell, away from tubes and leads
const LIFT_S = 0.8, TIP_S = 0.45, HOLD_S = 0.35, BACK_S = 0.8;
const N = 36;                                        // powder grains per scoop
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

export function createSoda({ canvas, picker, bag, scene, ui, st, onBusy }) {
  const host = canvas.parentElement;
  const scoop = bag.userData.parts.scoop;
  const mound = scoop.children[1];
  const home = { pos: scoop.position.clone(), quat: scoop.quaternion.clone() };

  // grains
  const grains = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), matte(0xf6f2fb, { roughness: 1, emissive: 0x2c2440 }), N);
  grains.count = 0;
  grains.frustumCulled = false;
  grains.renderOrder = 8;
  grains.userData.noPick = true;
  scene.add(grains);
  let list = [];

  // undissolved heap on the beaker floor
  const heap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), matte(0xf1ecf8, { roughness: 1, emissive: 0x231c33 }));
  heap.position.set(-0.9, GEO.beaker.floor, 2.9);
  heap.scale.setScalar(0.001);
  heap.renderOrder = 3;
  heap.userData.noPick = true;
  scene.add(heap);
  let heapR = 0;

  let phase = 'rest', t = 0, from = null, pending = 0;
  const worldPos = new THREE.Vector3(), worldQuat = new THREE.Quaternion();
  const tipQuat = new THREE.Quaternion();

  function add() {
    if (State.locked()) { ui.toast('Settings stay fixed while a trial runs'); return false; }
    if (State.get().mode === 'improved') { ui.toast('The improved setup uses 1 M KOH, not baking soda. Switch to “My setup” to add some.'); return false; }
    if (phase !== 'rest') { pending += 1; return true; }
    scene.attach(scoop);               // animate in world space
    from = { pos: scoop.position.clone(), quat: scoop.quaternion.clone() };
    // tipped: bowl turned over around the handle
    tipQuat.copy(from.quat).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 2.2));
    phase = 'lift'; t = 0;
    if (onBusy) onBusy(true);
    return true;
  }

  function dropGrains() {
    if (ui.sfx) ui.sfx('sprinkle');
    scoop.updateMatrixWorld(true);
    mound.getWorldPosition(worldPos);
    for (let i = 0; i < N; i++) {
      list.push({
        p: worldPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.9)),
        v: new THREE.Vector3((Math.random() - 0.5) * 6, -Math.random() * 10, (Math.random() - 0.5) * 6),
        r: 0.06 + Math.random() * 0.07,
        wet: false, life: 0, dis: 1.0 + Math.random() * 0.9,
      });
    }
  }

  function commit() {
    const before = soda(State.get());
    State.set({ sodaG: before.g + GRAMS_PER_CLICK }, 'soda');
    const after = soda(State.get());
    if (after.undissolved > before.undissolved + 1e-6) {
      ui.toast('It won’t dissolve: the solution is saturated (about 96 g per liter at 20 °C)', 3800);
    }
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), scl = new THREE.Vector3();
  function tick(dt) {
    t += dt;
    if (phase === 'lift') {
      const k = Math.min(1, t / LIFT_S), e = ease(k);
      scoop.position.lerpVectors(from.pos, OVER, e);
      scoop.position.y += Math.sin(Math.PI * k) * 2;
      if (k >= 1) { phase = 'tip'; t = 0; }
    } else if (phase === 'tip') {
      const k = Math.min(1, t / TIP_S);
      scoop.quaternion.slerpQuaternions(from.quat, tipQuat, ease(k));
      if (k > 0.55 && mound.visible) { dropGrains(); mound.visible = false; }
      if (k >= 1) { phase = 'hold'; t = 0; }
    } else if (phase === 'hold') {
      if (t >= HOLD_S) { phase = 'back'; t = 0; from.tpos = scoop.position.clone(); commit(); }
    } else if (phase === 'back') {
      const k = Math.min(1, t / BACK_S), e = ease(k);
      bag.updateMatrixWorld(true);
      const target = home.pos.clone().applyMatrix4(bag.matrixWorld);
      bag.getWorldQuaternion(worldQuat);
      const targetQ = worldQuat.clone().multiply(home.quat);
      scoop.position.lerpVectors(from.tpos, target, e);
      scoop.position.y += Math.sin(Math.PI * k) * 1.5;
      scoop.quaternion.slerpQuaternions(tipQuat, targetQ, Math.min(1, e * 1.4));
      if (k > 0.5) mound.visible = true;
      if (k >= 1) {
        bag.attach(scoop);
        scoop.position.copy(home.pos);
        scoop.quaternion.copy(home.quat);
        phase = 'rest';
        st.renderer.shadowMap.needsUpdate = true;
        if (pending > 0) { pending -= 1; add(); } else if (onBusy) onBusy(false);
      }
    }

    // grains: fall, slow down in the liquid, then dissolve (or settle if saturated)
    const s = State.get();
    const surf = levelY(s.levelMl);
    const saturated = soda(s).undissolved > 0.01;
    let n = 0;
    for (const g of list) {
      g.life += dt;
      if (!g.wet) {
        g.v.y -= 980 * dt * 0.25;
        g.p.addScaledVector(g.v, dt);
        if (g.p.y <= surf) { g.wet = true; g.v.multiplyScalar(0.08); g.v.y = -1.6; g.life = 0; }
      } else {
        g.p.addScaledVector(g.v, dt);
        g.v.x *= 0.98; g.v.z *= 0.98;
        if (g.p.y < GEO.beaker.floor + g.r) { g.p.y = GEO.beaker.floor + g.r; g.v.set(0, 0, 0); }
        if (!saturated) g.r *= Math.exp(-dt * 1.6);
        else if (g.life > 1.6) g.r *= Math.exp(-dt * 3);   // swallowed by the heap
      }
      if (g.r < 0.012) continue;
      list[n++] = g;
    }
    list.length = n;
    for (let i = 0; i < n; i++) {
      const g = list[i];
      m4.compose(g.p, q, scl.setScalar(g.r));
      grains.setMatrixAt(i, m4);
    }
    grains.count = n;
    grains.instanceMatrix.needsUpdate = true;

    // heap size follows the undissolved grams
    const want = soda(s).undissolved > 0.01 ? 0.45 * Math.cbrt(soda(s).undissolved) : 0;
    heapR += (want - heapR) * Math.min(1, dt * 2);
    heap.visible = heapR > 0.02;
    heap.scale.set(heapR * 1.3, heapR * 0.55, heapR * 1.3);
  }

  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (picker.partAt(e.clientX, e.clientY) !== 'bag') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    ui.hideTooltip();
    add();
  }, { capture: true });

  return { tick, add, busy: () => phase !== 'rest' };
}

// The 3D half of the first-visit intro (js/intro.js runs the clock and the 2D
// half). Under the flash, ball-and-stick molecules appear where the formula's
// terms were, fly into the scene (water to the beaker, H2 to the cathode tube,
// O2 to the anode tube), and the parts of the setup pop in after them.
// update(T) is a pure function of the intro clock, so the intro can be paused
// or jumped to any moment.
import * as THREE from 'three';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;
function easeOutBack(t, s = 1.70158) { const c = s + 1; return 1 + c * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); }
// 0 → 1 with a small overshoot, `dur` seconds from `t0`
const popAt = (T, t0, dur = 0.4, s = 1.6) => (T <= t0 ? 0 : T >= t0 + dur ? 1 : easeOutBack((T - t0) / dur, s));

// seconds on the intro clock
export const AT = {
  flash: 4.5, flashGone: 4.8, settle: 5.1, flyEnd: 6.05, table: 5.2, tableIn: 0.5,
  beaker: 5.75, fill: 5.95, fillEnd: 6.45, rods: 6.0, supply: 6.35, wires: 6.47, small: 6.55, bag: 6.62,
};

// --- molecules: chunky spheres, soft matte, O lavender fading to purple ---
const R_O = 1, R_H = 0.62, R_STICK = 0.2;
function gradientSphere(r, top, bottom) {
  const geo = new THREE.SphereGeometry(r, 32, 20);
  const a = new THREE.Color(top), b = new THREE.Color(bottom), c = new THREE.Color();
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    c.copy(b).lerp(a, clamp01(0.5 + 0.5 * pos.getY(i) / r));
    c.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
const GEOM = {
  O: gradientSphere(R_O, 0xcdbcef, 0x7a5c9e),
  H: gradientSphere(R_H, 0xffffff, 0xd9d1e8),
  stick: new THREE.CylinderGeometry(R_STICK, R_STICK, 1, 14),
};
function mats() {
  const base = { roughness: 0.62, metalness: 0, transparent: true, vertexColors: true };
  return [
    new THREE.MeshStandardMaterial({ ...base, color: 0xffffff, emissive: 0x2e2148, emissiveIntensity: 0.55 }),
    new THREE.MeshStandardMaterial({ ...base, color: 0xffffff, emissive: 0x3d3550, emissiveIntensity: 0.45 }),
    new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, transparent: true, color: 0xd9cfea, emissive: 0x2b2238, emissiveIntensity: 0.4 }),
  ];
}
function molecule(kind) {
  const g = new THREE.Group();
  const [mO, mH, mS] = mats();
  mO.color.set(kind === 'o2' ? 0xc4b2e0 : 0xeae2f7);       // tints the lavender-to-purple gradient
  const atoms = [];
  if (kind === 'water') {
    const a = THREE.MathUtils.degToRad(104.5 / 2), d = 1.28;
    atoms.push(['O', 0, 0.25], ['H', -Math.sin(a) * d, 0.25 - Math.cos(a) * d], ['H', Math.sin(a) * d, 0.25 - Math.cos(a) * d]);
  } else if (kind === 'h2') {
    atoms.push(['H', -0.74, 0], ['H', 0.74, 0]);
  } else {
    atoms.push(['O', -0.98, 0], ['O', 0.98, 0]);
  }
  const at = atoms.map(([el, x, y]) => {
    const m = new THREE.Mesh(el === 'O' ? GEOM.O : GEOM.H, el === 'O' ? mO : mH);
    m.position.set(x, y, 0);
    if (kind === 'o2') m.scale.setScalar(0.86);
    g.add(m);
    return m;
  });
  // sticks from the first atom (or between the pair)
  const pairs = kind === 'water' ? [[0, 1], [0, 2]] : [[0, 1]];
  for (const [i, j] of pairs) {
    const a = at[i].position, b = at[j].position;
    const s = new THREE.Mesh(GEOM.stick, mS);
    s.position.copy(a).add(b).multiplyScalar(0.5);
    s.scale.y = a.distanceTo(b);
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    g.add(s);
  }
  g.userData.mats = [mO, mH, mS];
  g.traverse((o) => { o.userData.noPick = true; if (o.isMesh) o.renderOrder = 60; });
  return g;
}

// the 7 extra molecules, placed like the approved mockup (fractions of the viewport)
const SCATTER = [
  ['water', 0.19, 0.33], ['h2', 0.67, 0.24], ['water', 0.82, 0.36], ['o2', 0.86, 0.53],
  ['water', 0.81, 0.68], ['water', 0.44, 0.78], ['water', 0.23, 0.68],
];

function rand(a, b) { return a + Math.random() * (b - a); }

export function createIntroBuild({ st, scene, canvas, parts, reflector, levelMl, tubeTop }) {
  const { camera, controls, renderer } = st;
  const { supply, beaker, cathode, anode, small, bag, leads, table } = parts;

  // where the molecules end up, read before anything is shrunk
  scene.updateMatrixWorld(true);
  const target = {
    water: () => beaker.position.clone().add(new THREE.Vector3(rand(-2.6, 2.6), rand(3.5, 7), rand(-1.6, 1.6))),
    h2: () => tubeTop(cathode).add(new THREE.Vector3(rand(-0.3, 0.3), rand(-0.8, 0.4), 0)),
    o2: () => tubeTop(anode).add(new THREE.Vector3(rand(-0.3, 0.3), rand(-0.8, 0.4), 0)),
  };

  // parts that pop in, with their resting scales
  const pops = [
    [beaker, AT.beaker, 0.4], [cathode, AT.rods, 0.36], [anode, AT.rods + 0.04, 0.36],
    [supply, AT.supply, 0.32], [small, AT.small, 0.3], [bag, AT.bag, 0.3],
  ].map(([obj, t0, dur]) => ({ obj, t0, dur, s0: obj.scale.clone() }));

  // a full-screen flash behind the molecules, so they show through it as it fades
  const flashCanvas = document.createElement('canvas');
  flashCanvas.width = flashCanvas.height = 512;            // fixed: a texture keeps its first size
  const flashTex = new THREE.CanvasTexture(flashCanvas);
  flashTex.colorSpace = THREE.SRGBColorSpace;
  const flash = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false })
  );
  flash.renderOrder = 50;
  flash.userData.noPick = true;
  flash.frustumCulled = false;
  flash.visible = false;
  scene.add(flash);

  const mols = [];
  const group = new THREE.Group();
  scene.add(group);

  // the table fades in; remember its materials as they are
  const tableMats = [];
  table.traverse((o) => { if (o.isMesh && o !== reflector) tableMats.push({ m: o.material, op: o.material.opacity, tr: o.material.transparent }); });

  // Compile every shader now, while the greeting plays, so nothing stalls when the
  // parts pop in: one frame with everything shown plus a sample molecule and the
  // flash, then one more with the table in its fading (transparent) state.
  const sample = molecule('water');
  sample.position.copy(controls.target);
  scene.add(sample);
  Object.assign(flash, { visible: true });
  flash.position.copy(controls.target);
  flash.material.opacity = 0.01;
  st.composer.render(0);
  tableMats.forEach(({ m }) => { m.transparent = true; m.needsUpdate = true; });
  st.composer.render(0);
  scene.remove(sample);
  sample.userData.mats.forEach((m) => m.dispose());

  // camera parked at home, no orbit, no input until the intro is over
  st.placeHome();
  controls.enabled = false;
  st.holdOrbit('intro', true);

  // a screen point (CSS px) to a world point `dist` in front of the camera
  const tmp = new THREE.Vector3();
  function screenToWorld(x, y, dist) {
    const r = canvas.getBoundingClientRect();
    tmp.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1, 0.5).unproject(camera);
    return camera.position.clone().add(tmp.sub(camera.position).normalize().multiplyScalar(dist));
  }
  const worldPerPx = (dist) => (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / canvas.getBoundingClientRect().height;

  // Called just before the flash with the centers of the formula's terms (CSS px),
  // the arrow's center and the formula's font size.
  function spawn({ terms, arrow, fontPx }) {
    const D = camera.position.distanceTo(controls.target) * 0.55;
    const unit = 0.21 * fontPx * worldPerPx(D);       // one molecule unit, in world units
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const add = (kind, x, y, dist, delay, ox = 0, oy = 0) => {
      const m = molecule(kind);
      const p = screenToWorld(x, y, dist).add(right.clone().multiplyScalar(ox * unit)).add(up.clone().multiplyScalar(oy * unit));
      m.scale.setScalar(0);
      m.quaternion.copy(camera.quaternion);
      group.add(m);
      const fly = rand(0, 0.1);
      mols.push({
        m, kind, from: p, to: target[kind](), size: unit * (dist / D), delay,
        spin: new THREE.Vector3(rand(-0.5, 0.5), rand(-0.6, 0.6), rand(-0.35, 0.35)),
        tilt: new THREE.Euler(rand(-0.25, 0.25), rand(-0.35, 0.35), rand(-0.2, 0.2)),
        t0: AT.settle + fly, dur: Math.min(0.85, AT.flyEnd - AT.settle - fly) - rand(0, 0.08),
        landed: false,
      });
    };
    const [w, , h, , o] = terms;
    add('water', w.x, w.y, D, 0, -1.2, 0.08);
    add('water', w.x, w.y, D * 1.04, 0, 1.15, -0.06);
    add('h2', h.x, h.y, D, 0, -1.5, 0);
    add('h2', h.x, h.y, D, 0, 1.5, 0);
    add('o2', o.x, o.y, D, 0);
    const W = innerWidth, H = innerHeight;
    SCATTER.forEach(([kind, fx, fy]) => add(kind, fx * W, fy * H, D * rand(0.85, 1.12), 0));

    // the flash: a radial gradient centered on the arrow, on a plane behind the molecules
    const FD = D * 1.6;
    const fh = 2 * FD * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const size = Math.hypot(fh * camera.aspect, fh) * 2.6;
    flash.position.copy(screenToWorld(arrow.x, arrow.y, FD));
    flash.quaternion.copy(camera.quaternion);
    flash.scale.set(size, size, 1);
    const g = flashCanvas.getContext('2d');
    // the gradient reaches its edge color about 0.62 screen diagonals from the arrow
    const halfPlanePx = (size / 2) / worldPerPx(FD);
    const k = Math.min(1, (Math.hypot(innerWidth, innerHeight) * 0.62) / halfPlanePx);
    const grd = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    grd.addColorStop(0, '#d9d6df');
    grd.addColorStop(0.22 * k, '#b6aec6');
    grd.addColorStop(0.5 * k, '#9283ad');
    grd.addColorStop(0.8 * k, '#6c5a8c');
    grd.addColorStop(k, '#523f72');
    grd.addColorStop(1, '#3e2f58');
    g.fillStyle = grd;
    g.fillRect(0, 0, 512, 512);
    flashTex.needsUpdate = true;
  }

  const drawLead = (mesh, frac) => {
    const idx = mesh.geometry.index;
    const per = 12 * 6;                       // indices per tube segment (12 radial)
    if (frac >= 1) mesh.geometry.setDrawRange(0, Infinity);
    else mesh.geometry.setDrawRange(0, Math.round((idx.count / per) * clamp01(frac)) * per);
    mesh.visible = frac > 0.002;
  };

  let lastT = -1;
  const landedSound = { at: -1 };
  function update(T, onSound) {
    const prev = lastT;
    lastT = T;

    // flash
    if (T >= AT.flash && T < AT.flashGone + 0.05) {
      flash.visible = true;
      const u = clamp01((T - AT.flash) / (AT.flashGone - 0.05 - AT.flash));
      flash.material.opacity = Math.pow(1 - u, 2);
    } else flash.visible = false;

    // molecules: pop in oversized, settle, wobble, fly in, shrink and fade as they land
    for (const o of mols) {
      const tIn = AT.flash + o.delay;
      let s;
      if (T < tIn) s = 0;
      else {
        const u = (T - tIn) / 0.32;
        s = u >= 1 ? 1 : 1.12 - 0.12 * easeOut(clamp01(u));
      }
      const f = clamp01((T - o.t0) / o.dur);
      const e = (1 - Math.cos(Math.PI * f)) / 2;           // ease-in-out (sine)
      o.m.position.lerpVectors(o.from, o.to, e);
      o.m.position.y += Math.sin(Math.PI * e) * 2.2;      // a slight arc on the way in
      o.m.position.y += Math.sin((T - AT.flash) * 2.2 + o.delay * 40) * o.size * 0.1 * (1 - e);   // a gentle bob while waiting
      const shrink = 1 - 0.78 * easeIn(clamp01((f - 0.35) / 0.65));
      const fade = 1 - clamp01((f - 0.72) / 0.28);
      o.m.scale.setScalar(Math.max(1e-4, o.size * s * shrink));
      o.m.visible = s > 0 && fade > 0;
      o.m.userData.mats.forEach((m) => { m.opacity = fade; });
      const age = Math.max(0, T - AT.flash);
      o.m.quaternion.copy(camera.quaternion);
      o.m.rotateX(o.tilt.x + o.spin.x * age);
      o.m.rotateY(o.tilt.y + o.spin.y * age);
      o.m.rotateZ(o.tilt.z + o.spin.z * age);
      if (f >= 1 && !o.landed) {
        o.landed = true;
        if (prev >= 0 && T - landedSound.at > 0.09) { landedSound.at = T; onSound?.('pop', rand(1.1, 1.5)); }
      }
      if (f < 1) o.landed = false;
    }

    // table and shadows
    const tk = clamp01((T - AT.table) / AT.tableIn);
    table.visible = tk > 0;
    tableMats.forEach(({ m, op }) => { m.opacity = op * easeOut(tk); });
    if (reflector) reflector.visible = tk >= 1;

    // parts
    for (const p of pops) {
      const k = popAt(T, p.t0, p.dur);
      p.obj.visible = k > 0;
      p.obj.scale.copy(p.s0).multiplyScalar(Math.max(1e-4, k));
      if (prev >= 0 && prev < p.t0 && T >= p.t0) onSound?.('pop', p.obj === beaker ? 0.8 : rand(0.9, 1.2));
    }
    const fk = clamp01((T - AT.fill) / (AT.fillEnd - AT.fill));
    beaker.userData.parts.setLevel(Math.max(4, levelMl() * easeInOut(fk)));
    const wk = easeInOut(clamp01((T - AT.wires) / 0.42));
    drawLead(leads.black, wk);
    drawLead(leads.red, wk);
    if (prev >= 0 && prev < AT.wires && T >= AT.wires) onSound?.('pop', 0.7);

    renderer.shadowMap.needsUpdate = true;
  }

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    for (const o of mols) { o.m.userData.mats.forEach((m) => m.dispose()); }
    scene.remove(group, flash);
    flash.material.dispose();
    flash.geometry.dispose();
    flashTex.dispose();
    table.visible = true;
    tableMats.forEach(({ m, op, tr }) => { m.opacity = op; m.transparent = tr; m.needsUpdate = true; });
    if (reflector) reflector.visible = true;
    for (const p of pops) { p.obj.visible = true; p.obj.scale.copy(p.s0); }
    beaker.userData.parts.setLevel(levelMl());
    drawLead(leads.black, 1);
    drawLead(leads.red, 1);
    controls.enabled = true;
    st.holdOrbit('intro', false);
    renderer.shadowMap.needsUpdate = true;
  }

  update(0);
  return { spawn, update, finish };
}

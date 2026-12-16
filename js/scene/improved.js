// The "Improved setup" my error analysis proposes, built next to my real one:
// - a holder across the rim keeps both rods vertical at a fixed 46 mm
// - each rod is sleeved above its bottom 50 mm, so the wetted area stays fixed
// - a wide funnel over each rod feeds a 50 mL graduated tube, so no gas escapes
// - the clips grip the rod tops above the stoppers, out of the liquid
// - 900 mL of 1 M KOH, enough to cover the funnels
// The scene switches between the two with a short animation (setMode).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COLORS, matte, glass, liquid, liquidSurface } from './materials.js';
import { vesselGeometry, bandGeometry, roundedCylinder } from './shapes.js';
import { graduationTexture } from './textures.js';
import { GEO, DECAL_LAYER, buildClip, buildLead, dashTexture, gasPocket } from './apparatus.js';

// local frame of each electrode: origin at the rod tip, +y up (cm)
export const IG = {
  spacingCm: 4.6,
  z: 0.3,
  tipY: 1.0,                                 // rod tip, world height
  activeCm: 5.0,                             // bare graphite below the sleeve (50 mm, like my runs)
  funnel: { mouthU: 5.3, mouthR: 2.05, neckU: 7.0, wall: 0.1 },
  tube: { rOut: 1.5, wall: 0.13, topU: 16.6 },
  rodTopU: 18.7,
  levelMl: 900,
  holderY: GEO.beaker.h + 0.38,
};
const TUBE_IN = IG.tube.rOut - IG.tube.wall;

const tag = (o, part) => { o.userData.part = part; return o; };
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeIn = (x) => x * x * x;
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutBack = (x) => { const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

function buildImprovedElectrode({ side, clipColor, clipYaw }) {
  const T = IG.tube, Fn = IG.funnel;
  const frame = new THREE.Group();
  frame.position.set(side * IG.spacingCm / 2, IG.tipY, IG.z);
  const id = (base) => (side < 0 ? `i${base}H2` : `i${base}O2`);

  // rod: bare at the bottom, a soft plum sleeve above, through the stopper
  const rodMat = matte(COLORS.graphite, { roughness: 0.9 });
  const rod = tag(new THREE.Mesh(new THREE.CapsuleGeometry(GEO.rod.r, IG.rodTopU - 2 * GEO.rod.r, 8, 24), rodMat), side < 0 ? 'iCathode' : 'iAnode');
  rod.position.y = IG.rodTopU / 2;
  rod.castShadow = true;
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(GEO.rod.r + 0.07, GEO.rod.r + 0.07, T.topU - IG.activeCm + 0.2, 24, 1, true), matte(0x3b3050, { roughness: 0.7 }));
  sleeve.position.y = (IG.activeCm + T.topU + 0.2) / 2;
  rod.add(sleeve);
  sleeve.position.y -= rod.position.y;
  frame.add(rod);

  // funnel (glass, wide end down) and the graduated tube above it
  const tubeGroup = tag(new THREE.Group(), id('Tube'));
  const w = Fn.wall;
  const prof = [
    new THREE.Vector2(Fn.mouthR - w, Fn.mouthU + 0.02),
    new THREE.Vector2(Fn.mouthR + 0.02, Fn.mouthU),
    new THREE.Vector2(T.rOut, Fn.neckU + 0.05),
    new THREE.Vector2(T.rOut, Fn.neckU + 0.35),
    new THREE.Vector2(TUBE_IN, Fn.neckU + 0.35),
    new THREE.Vector2(TUBE_IN, Fn.neckU + 0.1),
    new THREE.Vector2(Fn.mouthR - w, Fn.mouthU + 0.02),
  ];
  const funnel = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), glass({ min: 0.05, max: 0.7, power: 2.0 }));
  funnel.renderOrder = 6;
  funnel.layers.set(DECAL_LAYER);
  tubeGroup.add(funnel);
  const len = T.topU - Fn.neckU;
  const tube = new THREE.Mesh(
    vesselGeometry({ rOut: T.rOut, h: len, wall: T.wall, floor: T.wall, cOut: 0.25, cIn: 0.18, lip: 1.2, segs: 48 }),
    glass({ min: 0.04, max: 0.7, power: 2.0 })
  );
  tube.rotation.x = Math.PI;
  tube.position.y = T.topU;
  tube.renderOrder = 6;
  tube.layers.set(DECAL_LAYER);
  tubeGroup.add(tube);
  // rubber stopper on top, the rod passing through it
  const stopper = new THREE.Mesh(roundedCylinder(T.rOut + 0.08, 0.95, 0.22, 36, 0.92), matte(0x3a2f4a, { roughness: 0.8 }));
  stopper.position.y = T.topU - 0.12;
  stopper.castShadow = true;
  tubeGroup.add(stopper);

  // graduations: 0 at the top, a mark every 5 mL, numbers every 10 mL
  const innerTop = T.topU - T.wall;
  const mlPerCm = Math.PI * TUBE_IN * TUBE_IN;
  const zeroY = innerTop - 0.3;
  const gy0 = Fn.neckU + 0.4, gy1 = zeroY + 0.15;
  const marks = [];
  for (let ml = 0; ml <= 50; ml += 5) {
    const y = zeroY - ml / mlPerCm;
    marks.push({ v: (y - gy0) / (gy1 - gy0), len: ml % 10 === 0 ? 1 : 0.5, label: ml % 10 === 0 ? String(ml) : '' });
  }
  const grad = new THREE.Mesh(
    bandGeometry(T.rOut + 0.006, gy0, gy1, 1.6, 0),
    new THREE.MeshBasicMaterial({ map: graduationTexture(marks, { w: 192, h: 1024, font: 34, x0: 0.06, color: 'rgba(236,230,245,0.85)' }), transparent: true, depthWrite: false })
  );
  grad.renderOrder = 7;
  grad.layers.set(DECAL_LAYER);
  tubeGroup.add(grad);

  // liquid held up in the tube; gas collects under the stopper
  const rL = TUBE_IN - 0.02;
  const colGeo = new THREE.CylinderGeometry(rL, rL, 1, 40, 1, true);
  colGeo.translate(0, 0.5, 0);
  const column = new THREE.Mesh(colGeo, liquid({ min: 0.18, max: 0.5 }));
  column.renderOrder = 4;
  const colTop = new THREE.Mesh(new THREE.CircleGeometry(rL, 40), liquidSurface(0xd9cdea, 0.5));
  colTop.rotation.x = -Math.PI / 2;
  colTop.renderOrder = 5;
  tubeGroup.add(column, colTop);
  const colBottom = Fn.neckU + 0.1, colFull = innerTop - 0.2;
  const gas = gasPocket(rL - 0.01, colFull);
  tubeGroup.add(gas.group);
  let liquidTop = colFull;
  function setGas(cm) {
    const top = Math.max(colBottom + 0.1, colFull - cm);
    column.position.y = colBottom;
    column.scale.y = top - colBottom;
    colTop.position.y = top;
    gas.set(top);
    liquidTop = top;
  }
  setGas(0);
  const gasTopY = (ml) => zeroY - Math.max(0, ml) / mlPerCm;
  const setGasMl = (ml) => { ml = Math.max(0, ml); setGas(ml / mlPerCm + 0.1 * Math.min(1, ml / 0.5)); };

  const ghost = new THREE.Mesh(
    new THREE.CylinderGeometry(T.rOut + 0.05, T.rOut + 0.05, 0.09, 56, 1, true),
    new THREE.MeshBasicMaterial({ map: dashTexture(), transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide })
  );
  ghost.renderOrder = 9;
  ghost.layers.set(DECAL_LAYER);
  ghost.visible = false;
  tubeGroup.add(ghost);
  const showGhost = (ml) => { ghost.visible = ml != null; if (ml != null) ghost.position.y = gasTopY(Math.min(ml, 52)); };
  frame.add(tubeGroup);

  // clip on the rod top, above everything wet
  const { clip, tail } = buildClip(clipColor, 'iClips');
  clip.position.y = IG.rodTopU - 0.75;
  clip.rotation.y = clipYaw;
  frame.add(clip);

  // where bubbles may go: up the bare rod, into the funnel, up the tube
  const wallR = (y) => {
    if (y < Fn.mouthU) return 9;
    if (y < Fn.neckU) return (Fn.mouthR - w) + (TUBE_IN - (Fn.mouthR - w)) * ((y - Fn.mouthU) / (Fn.neckU - Fn.mouthU));
    return TUBE_IN;
  };

  frame.userData.parts = {
    rod, tubeGroup, clip, tail, side, setGas, setGasMl, gasTopY, showGhost, mlPerCm,
    liquidTop: () => liquidTop,
    tubeROut: T.rOut, topU: T.topU, capacityMl: 50,
    bub: { spawnTop: IG.activeCm - 0.15, wallR, escape: false },
  };
  return frame;
}

function buildHolder() {
  const g = tag(new THREE.Group(), 'holder');
  const plastic = matte(0xcbbbe4, { roughness: 0.55 });
  const accent = matte(0x8d6db3, { roughness: 0.5 });
  const zBar = IG.z - IG.tube.rOut - 0.75;
  const R = GEO.beaker.rOut;
  const half = Math.sqrt(R * R - zBar * zBar) + 0.75;
  const bar = new THREE.Mesh(new RoundedBoxGeometry(half * 2, 0.75, 1.05, 4, 0.3), plastic);
  bar.position.set(0, 0, zBar);
  g.add(bar);
  // hooks over the rim at both ends
  for (const s of [-1, 1]) {
    const hook = new THREE.Mesh(new RoundedBoxGeometry(0.5, 1.5, 1.05, 3, 0.22), plastic);
    hook.position.set(s * (half - 0.25), -0.55, zBar);
    g.add(hook);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), accent);
    knob.position.set(s * (half - 0.9), 0.4, zBar + 0.1);
    g.add(knob);
  }
  // a ring around each tube, on a short arm from the bar
  for (const s of [-1, 1]) {
    const x = s * IG.spacingCm / 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(IG.tube.rOut + 0.2, 0.2, 14, 48), plastic);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, 0, IG.z);
    g.add(ring);
    const armLen = IG.z - (IG.tube.rOut + 0.3) - zBar;
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.45, armLen + 0.4, 2, 0.15), plastic);
    arm.position.set(x, 0, zBar + armLen / 2);
    g.add(arm);
  }
  g.position.y = IG.holderY;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// improved leads: up beside the beaker to the clips on the rod tops
function buildLeads(posts, cathode, anode) {
  const postTip = (p) => p.localToWorld(v(0, 1.3, 0));
  const tailOf = (e) => e.userData.parts.tail.getWorldPosition(new THREE.Vector3());
  const n = postTip(posts.neg), cT = tailOf(cathode);
  const black = buildLead([
    n, n.clone().add(v(0.2, -0.4, 1.6)), v(n.x + 0.8, 0.24, n.z + 4.2),
    v(-9.6, 0.24, 6.0), v(-8.0, 1.5, 3.6), v(-7.6, 9.0, 1.8), v(-7.3, 16.5, 0.9),
    cT.clone().add(v(-1.2, 0.6, 0.2)), cT,
  ], COLORS.wireBlack, 'iLeads');
  const p = postTip(posts.pos), aT = tailOf(anode);
  const red = buildLead([
    p, p.clone().add(v(0.3, -0.4, 1.6)), v(p.x + 0.9, 0.24, p.z + 3.4),
    v(-8.2, 0.24, 2.2), v(-8.0, 0.24, -2.6), v(-6.0, 6.0, -5.6), v(-3.0, 15.5, -6.2),
    v(1.6, 19.6, -4.6), aT.clone().add(v(0.1, 0.4, -0.8)), aT,
  ], COLORS.wireRed, 'iLeads');
  return { black, red };
}

export function createImprovedSetup({ scene, beaker, supply, mine }) {
  const rig = new THREE.Group();          // holder + electrodes, dropped in together
  const cathode = buildImprovedElectrode({ side: -1, clipColor: 0x232029, clipYaw: Math.PI - 0.15 });
  const anode = buildImprovedElectrode({ side: 1, clipColor: 0xb0544f, clipYaw: Math.PI / 2 + 0.2 });
  rig.add(buildHolder(), cathode, anode);
  scene.add(rig);
  scene.updateMatrixWorld(true);
  const leads = buildLeads(supply.userData.parts.posts, cathode, anode);
  scene.add(leads.black, leads.red);

  const mineFrames = [mine.cathode, mine.anode];
  const mineLeads = [mine.black, mine.red];
  const newLeads = [leads.black, leads.red];
  const base = mineFrames.map((f) => f.position.y);

  let k = 0, target = 0;                    // 0 = my setup, 1 = improved
  const DUR = 2.2;
  const draw = (mesh, frac) => {
    const idx = mesh.geometry.index;
    const per = 12 * 6;                     // indices per tube segment (12 radial)
    mesh.geometry.setDrawRange(0, Math.round((idx.count / per) * clamp01(frac)) * per);
    mesh.visible = frac > 0.002;
  };
  function apply() {
    // my rods and leads leave first
    const u = clamp01(k / 0.38), e = easeIn(u);
    mineFrames.forEach((f, i) => {
      f.position.y = base[i] + e * 9;
      f.scale.setScalar(Math.max(0.001, 1 - e));
      f.visible = u < 1;
    });
    mineLeads.forEach((m) => draw(m, 1 - easeInOut(u)));
    // the holder rig drops in
    const w = clamp01((k - 0.32) / 0.45);
    rig.visible = w > 0;
    rig.position.y = (1 - easeOutBack(w)) * 14;
    rig.scale.setScalar(0.85 + 0.15 * Math.min(1, w * 1.4));
    // then its leads run out from the posts
    const g = clamp01((k - 0.68) / 0.32);
    newLeads.forEach((m) => draw(m, easeInOut(g)));
  }
  apply();

  return {
    cathode, anode, rig, leads,
    get k() { return k; },
    get mode() { return target ? 'improved' : 'mine'; },
    get moving() { return k !== target; },
    // liquid volume the beaker shows, mL, between my 500 mL and the 900 mL of KOH
    levelFor(myMl) { const lv = clamp01((k - 0.2) / 0.4); return myMl + (IG.levelMl - myMl) * easeInOut(lv); },
    setMode(mode, instant = false) {
      target = mode === 'improved' ? 1 : 0;
      if (instant) { k = target; apply(); }
    },
    tick(dt) {
      if (k === target) return false;
      k = target > k ? Math.min(target, k + dt / DUR) : Math.max(target, k - dt / DUR);
      apply();
      return true;
    },
  };
}

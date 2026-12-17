// Runs the intro on the site's own renderer (the stage from scene/stage.js),
// before and while the lab is built. Everything after "Dive in" is a function
// of one clock T (seconds), so the sequence can be paused or jumped to any
// moment (window.__intro.seek). The shot, in order:
//   reef (waits for Dive in) -> glide and dive -> haze -> specks -> a field of
//   water molecules -> one H2O, labelled -> the words become H2O -> a second
//   molecule, 2H2O -> charge and one strike -> 2H2 + O2 -> into one H2 pair ->
//   out through a gas bubble -> the bubble rising in the H2 tube -> the lab.
// The last part flies the lab's own camera and ends exactly on the normal
// view, so control passes over with no jump.
import * as THREE from 'three';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStage } from '../scene/stage.js';
import { createReef } from './reef.js';
import { createMolecules, createBubble, WATER, R_O, R_H, H2_SEP, O2_SEP, jagged } from './molecules.js';
import { createHud } from './hud.js';
import { PostShader, BlurShader } from './post.js';
import { clamp01, lerp, smooth, smoother, easeInOut, easeIn, span, rng } from './gl.js';

// timeline (seconds after Dive in); every beat can be tuned here
export const TL = {
  glide: [0.25, 1.9], dive: [1.1, 4.3], haze: [1.9, 3.7], void: [2.3, 3.5], specks: [2.5, 3.5], field: [2.7, 3.7], arrive: [2.2, 5.5],
  labels: [5.6, 6.05], angle: [6.0, 7.0], retract: [6.9, 7.2], fall: 7.0, fly: [7.2, 7.95], sub2: [7.55, 8.0],
  orbit: [8.0, 10.2], coef: [9.2, 9.75],
  charge: [10.1, 11.2], strike: 11.2, regroup: [11.35, 12.7], arrow: [11.45, 11.9], prod1: [12.0, 12.45], plus: [12.3, 12.6], prod2: [12.35, 12.75],
  prodLabels: [12.55, 12.9], hold: 13.9,
  recede: [14.0, 14.55], brackets: [14.15, 15.1], isolate: [14.3, 14.9], push: [14.5, 15.35], swap: 15.35,
  pull: [15.35, 16.4], toLab: [16.0, 16.65], focus: [16.7, 17.8], pairsOut: [17.0, 17.9],
  pills: [18.1, 19.6], widen: [16.4, 20.5], offset: [18.6, 20.5], merge: [19.9, 20.2], ui: 19.8, end: 20.5,
};

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const BUBBLE_R = 0.16;     // cm, the rising H2 bubble in the lab
const FOV = 32;            // the lab camera's; the molecule shots use the same

export async function createDirector({ stage = null, canvas, hudEl, quality = 'high', onCue = () => {} }) {
  const low = quality === 'low';
  const st = stage || createStage(canvas);
  const { renderer, composer } = st;
  const prNormal = renderer.getPixelRatio();
  const prIntro = Math.min(window.devicePixelRatio || 1, low ? 1 : 1.5);

  /* ---------- worlds ---------- */
  const reef = createReef({ quality });
  const reefCam = new THREE.PerspectiveCamera(46, 1, 0.1, 900);
  const mol = createMolecules({ quality });
  const molCam = new THREE.PerspectiveCamera(FOV, 1, 0.02, 400);
  const bub = createBubble({ pairs: low ? 26 : 38 });
  const hud = createHud(hudEl);

  /* ---------- passes ---------- */
  const labPasses = composer.passes;
  const pReef = new RenderPass(reef.scene, reefCam);
  const pMol = new RenderPass(mol.scene, molCam); pMol.clear = false; pMol.clearDepth = true;
  let pLab = null;
  const blurs = [];
  for (let i = 0; i < 6; i++) blurs.push(new ShaderPass(BlurShader));
  const pBub = new RenderPass(bub.scene, st.camera); pBub.clear = false; pBub.clearDepth = true;
  const pPost = new ShaderPass(PostShader);
  const pOut = new OutputPass();
  const P = pPost.uniforms;
  function introPasses() { return [pReef, pMol, ...(pLab ? [pLab] : []), ...blurs, pBub, pPost, pOut]; }
  let started = false;

  /* ---------- state ---------- */
  let lab = null, labReady = false, labBubbles = [];
  let clock = 0, T = -1, paused = false, done = false, raf = 0, last = performance.now();
  let W = 1, H = 1, aspect = 1;
  const pointer = { x: 0.5, y: 0.5, active: false, p: V(), r: 2.6, k: 30 };
  const par = new THREE.Vector2(), parTarget = new THREE.Vector2();
  let parAtDive = new THREE.Vector2();
  const ripples = [];
  const taps = [];
  const fired = new Set();
  const CUES = [
    ['dive', 0], ['whoosh', 1.15], ['arrive', 5.2], ['labels', 5.6], ['formula', 7.9], ['second', 8.3], ['coef', 9.25],
    ['charge', 10.1], ['strike', 11.2], ['regroup', 11.5], ['equation', 12.4], ['push', 14.6], ['bubbles', 15.35],
    ['lab', 16.6], ['pills', 18.1], ['ui', TL.ui], ['end', TL.end],
  ];

  /* ---------- sizing ---------- */
  function resize() {
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    aspect = W / H;
    st.resize();
    for (const c of [reefCam, molCam]) { c.aspect = aspect; c.updateProjectionMatrix(); }
    reefCam.fov = aspect < 0.8 ? 66 : aspect < 1.2 ? 56 : 46;
    reefCam.updateProjectionMatrix();
    mol.setAspect(aspect);
    if (tall !== aspect < 0.8) { tall = aspect < 0.8; products(); }
    bub.bg.material.uniforms.uAspect.value = aspect;
    P.uAspect.value = aspect;
    const px = renderer.getPixelRatio() * H / 900;
    reef.setPixelScale(px);
    hud.resize();
    home = null;
  }
  // distance that fits a half-width and half-height (world units) in the molecule shots
  const tanV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const fit = (hw, hh) => Math.max(hh / tanV, hw / (tanV * aspect));

  /* ---------- the reef camera ---------- */
  const tmp = V(), tmp2 = V();
  function reefPose(t) {
    const tall = aspect < 0.8;
    const pos = tall ? V(1.6, 2.7, 17.5) : V(0, 2.6, 16);
    const look = tall ? V(2.6, 6.2, 0) : V(0.8, 5.2, 0);
    const pr = t < 0 ? par : parAtDive.clone().multiplyScalar(1 - span(t, 0, 1.2));
    pos.x += pr.x * 0.75; pos.y -= pr.y * 0.38;
    look.x += pr.x * 0.25; look.y -= pr.y * 0.15;
    // a slow breathing drift
    pos.x += Math.sin(clock * 0.21) * 0.18; pos.y += Math.sin(clock * 0.17) * 0.12;
    if (t >= 0) {
      const g = span(t, TL.glide[0], TL.glide[1], easeInOut);
      pos.x += 4.2 * g; pos.y += 1.5 * g; look.x += 5.6 * g; look.y += 1.6 * g;
      const u = (t - TL.dive[0]) / (TL.dive[1] - TL.dive[0]);
      const f = u <= 0 ? 0 : u < 1 ? easeIn(u) : 1 + (u - 1) * 3;
      pos.z -= 95 * f; look.z -= 95 * f;
      pos.y += 3.2 * f; look.y += 3.2 * f;
    }
    reefCam.position.copy(pos);
    reefCam.lookAt(look);
  }

  /* ---------- the molecules ---------- */
  const atoms = mol.hero;
  // Wide screens set the two molecules side by side; tall ones (phones) stack
  // them, so the shot stays close enough to read.
  let tall = false;
  const d1 = () => fit(2.75, 2.15);
  const d2 = () => (tall ? fit(2.35, 3.75) : fit(4.7, 2.7));
  const dPair = () => fit(H2_SEP / 2 + R_H * 0.86, R_H * 0.9);   // the pair a little wider than the frame
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  // water molecule transforms
  function m1(t) {
    const k = span(t, 8.3, 9.9, easeInOut);
    const p = tall ? V(0, 2.2 * k + 0.05 * Math.sin(t * 1.1), 0) : V(-2.45 * k, 0.05 * Math.sin(t * 1.1), 0);
    const ry = 0.55 * (1 - span(t, 4.6, 6.0)) + 0.18 * span(t, 6.9, 7.8) - 0.18 * span(t, 8.3, 9.9);
    const rz = tall ? 0 : (Math.PI / 2) * k;
    return { p, q: new THREE.Quaternion().setFromEuler(e.set(0.06 * Math.sin(t * 0.7), ry, rz, 'YXZ')) };
  }
  function m2(t) {
    const u = span(t, 8.0, 9.9, easeInOut);
    const p = tall
      ? V(lerp(0.9, 0, u) + 1.4 * Math.sin(Math.PI * u), lerp(1.0, -2.2, u) + 0.05 * Math.sin(t * 1.05 + 2), lerp(-10, 0, u))
      : V(lerp(0.9, 2.45, u) + 1.6 * Math.sin(Math.PI * u), lerp(1.0, 0, u) + 0.05 * Math.sin(t * 1.05 + 2), lerp(-10, 0, u));
    const ry = 0.7 * (1 - u) + 0.05 * Math.sin(t * 0.6);
    return { p, q: new THREE.Quaternion().setFromEuler(e.set(0.05 * Math.sin(t * 0.8 + 1), ry, tall ? Math.PI : -Math.PI / 2, 'YXZ')) };
  }
  const local = (m, v) => v.clone().sub(WATER.O).add(V(0, 0.25, 0)).applyQuaternion(m.q).add(m.p);
  const bound = (t) => {
    const a = m1(t), b = m2(t);
    return {
      O1: local(a, WATER.O), H1a: local(a, WATER.H2), H1b: local(a, WATER.H1),
      O2: local(b, WATER.O), H2a: local(b, WATER.H1), H2b: local(b, WATER.H2),
    };
  };
  // the products: two H2 pairs on the left (on top when tall), O2 on the right (below)
  let PROD = null, B0 = null;
  function products() {
    const UPc = tall ? V(-0.55, 2.7, 0.3) : V(-2.35, 1.3, 0.3), UPax = V(1, 0.08, 0).normalize();
    const LPc = tall ? V(0.7, 1.0, 0.5) : V(-2.1, -1.32, 0.5), LPax = V(1, -0.1, 0).normalize();
    const Oa = tall ? V(-0.75, -1.7, -0.2) : V(1.3, 0.35, -0.2);
    const Ob = Oa.clone().add(V(Math.cos(-0.3), Math.sin(-0.3), 0).multiplyScalar(O2_SEP));
    PROD = {
      H1a: UPc.clone().addScaledVector(UPax, H2_SEP / 2), H1b: UPc.clone().addScaledVector(UPax, -H2_SEP / 2),
      H2a: LPc.clone().addScaledVector(LPax, H2_SEP / 2), H2b: LPc.clone().addScaledVector(LPax, -H2_SEP / 2),
      O1: Oa, O2: Ob, pair: UPc,     // pair: the upper H2 pair; the camera pushes in until it fills the frame
    };
    B0 = bound(TL.regroup[0]);
  }
  products();
  const MOVE = {
    H1a: [11.38, 12.3, V(0, 0.4, 0.6)], H1b: [11.42, 12.45, V(0, 0.9, 0.9)],
    H2a: [11.4, 12.4, V(0, -0.3, 1.3)], H2b: [11.45, 12.5, V(0, -0.8, 0.8)],
    O1: [11.5, 12.65, V(0, -0.4, -1.9)], O2: [11.55, 12.55, V(0, 0.2, -0.5)],
  };
  function atomPos(k, t) {
    if (t < TL.regroup[0]) return bound(t)[k];
    const [a, b, arc] = MOVE[k];
    const u = span(t, a, b, easeInOut);
    const p = B0[k].clone().lerp(PROD[k], u).addScaledVector(arc, Math.sin(Math.PI * u));
    p.y += 0.04 * Math.sin(t * 1.2 + k.length) * u;
    return p;
  }
  function placeMolecules(t) {
    const iso = span(t, TL.isolate[0], TL.isolate[1]);
    for (const k of Object.keys(atoms)) {
      const m = atoms[k];
      m.position.copy(atomPos(k, t));
      const keep = k === 'H1a' || k === 'H1b';
      // the second molecule waits in depth, unseen, until the orbit brings it out
      const late = k === 'O2' || k === 'H2a' || k === 'H2b' ? span(t, 7.9, 8.8) : 1;
      m.material.uniforms.uOpacity.value = (keep ? 1 : 1 - iso) * late;
      m.visible = (keep || iso < 0.999) && late > 0.001;
      m.material.uniforms.uTime.value = clock;
    }
  }
  function molPose(t) {
    const tgt = V(0, -0.05, 0), pos = V();
    if (t < 5.5) {
      const u = clamp01((t - TL.arrive[0]) / (TL.arrive[1] - TL.arrive[0])), k = 1 - Math.pow(1 - u, 3.4);
      pos.set(0.9 * (1 - k), 0.12 + 0.35 * (1 - k), lerp(175, d1(), k));
      molCam.position.copy(pos); molCam.lookAt(tgt);
      return;
    }
    const th = 0.55 * span(t, 8.0, 9.3, easeInOut) - 0.3 * span(t, 9.3, 10.2, easeInOut) + 0.025 * Math.sin(t * 0.4);
    let d = lerp(d1(), d2(), span(t, 8.2, 10.1, easeInOut));
    d *= 1 - 0.05 * span(t, 10.1, 13.9);
    tgt.set(0.3 * span(t, 11.5, 12.7), lerp(-0.05, tall ? -0.55 : 0, span(t, 8, 10)), 0);
    tgt.lerp(PROD.pair, span(t, 14.2, 15.0, easeInOut));
    const pw = smoother(span(t, TL.push[0], TL.push[1]));
    d = Math.exp(lerp(Math.log(d), Math.log(dPair()), pw));
    pos.set(Math.sin(th), 0.03 + 0.02 * Math.sin(t * 0.3), Math.cos(th)).normalize().multiplyScalar(d).add(tgt);
    // the strike shakes the camera, briefly
    const sh = t > TL.strike && t < TL.strike + 0.45 ? (1 - (t - TL.strike) / 0.45) * 0.05 * d / 10 : 0;
    if (sh) { const r = rng(Math.floor(t * 60)); pos.x += (r() - 0.5) * sh; pos.y += (r() - 0.5) * sh; }
    molCam.position.copy(pos); molCam.lookAt(tgt);
  }

  // the charge and the strike
  const view = V();
  function lightning(t) {
    const { bolt, glow, flare } = mol;
    view.copy(molCam.position).sub(V(0, 0, 0)).normalize();
    const center = V(0, 0.02, 0.25);
    const chargeK = span(t, TL.charge[0], TL.charge[1], easeIn);
    const sAge = t - TL.strike;
    const strikeK = sAge >= 0 ? Math.max(0, 1 - sAge / 0.35) : 0;
    const flick = 0.75 + 0.25 * Math.sin(t * 53) * Math.sin(t * 31.7);
    const on = t >= TL.charge[0] && t < TL.strike + 0.7;
    glow.visible = flare.visible = on;
    mol.setCharge(on ? Math.max(chargeK * 0.5 * flick, strikeK) : 0);
    bolt.begin();
    if (on) {
      glow.position.copy(center); flare.position.copy(center);
      const g = Math.max(chargeK * 0.65 * flick, strikeK);
      glow.material.opacity = g;
      glow.scale.setScalar(1.6 + chargeK * 1.6 + strikeK * 4.5);
      flare.material.opacity = strikeK * 0.9 + chargeK * 0.15;
      flare.scale.set(3 + strikeK * 9, 0.18 + strikeK * 0.2, 1);
      const r = rng(Math.floor(t * 24) + 7);
      const hs = [atoms.H1a, atoms.H1b, atoms.H2a, atoms.H2b].map((m) => m.position);
      // small arcs while the charge builds
      if (t < TL.strike) {
        const n = 1 + Math.floor(chargeK * 4);
        for (let i = 0; i < n; i++) {
          const h = hs[Math.floor(r() * 4)];
          const end = h.clone().add(center.clone().sub(h).normalize().multiplyScalar(R_H * 0.9));
          const pts = jagged(center.clone(), end, view, 0.28, 4, r);
          bolt.strip(pts, 0.035 + chargeK * 0.03, (j) => chargeK * flick * (0.4 + 0.6 * (1 - j / pts.length)), view);
        }
      } else if (sAge < 0.42) {
        const fade = 1 - clamp01((sAge - 0.18) / 0.24);
        // one bolt down from above, with a couple of branches
        const top = V(0.9, 9, -1.2);
        const main = jagged(top, center.clone(), view, 0.16, 6, r);
        main.forEach((p, i) => { p.w = 0.55 + 0.45 * (i / main.length); });
        bolt.strip(main, 0.09, () => fade, view);
        for (let b = 0; b < 3; b++) {
          const from = main[Math.floor(main.length * (0.3 + r() * 0.5))];
          const to = from.clone().add(V((r() - 0.5) * 3, -1 - r() * 1.5, 0));
          const br = jagged(from, to, view, 0.3, 4, r);
          bolt.strip(br, 0.04, (j) => fade * 0.8 * (1 - j / br.length), view);
        }
        // arcs from the centre into every hydrogen
        for (const h of hs) {
          const end = h.clone().add(center.clone().sub(h).normalize().multiplyScalar(R_H * 0.6));
          const pts = jagged(center.clone(), end, view, 0.22, 5, r);
          bolt.strip(pts, 0.05, (j) => fade * (0.6 + 0.4 * (1 - j / pts.length)), view);
          const sub = jagged(pts[Math.floor(pts.length / 2)], end.clone().add(V((r() - 0.5) * 1.2, (r() - 0.5) * 1.2, 0)), view, 0.3, 3, r);
          bolt.strip(sub, 0.025, () => fade * 0.6, view);
        }
      }
    }
    bolt.end();
  }

  /* ---------- the bubble and the lab ---------- */
  let home = null;
  const homeView = () => (home ||= st.homeView());
  let off = { x: 0, y: 0 };
  function homeAngles(h) {
    const s = new THREE.Spherical().setFromVector3(h.position.clone().sub(h.target));
    return { d: s.radius, polar: s.phi, az: s.theta };
  }
  // bubble centre (lab coords): rising up the cathode's tube above the rod
  function bubbleAt(t, out = V()) {
    const u = clamp01((t - TL.swap) / (20.1 - TL.swap));
    const y = 8.85 + 2.2 * Math.pow(u, 1.6);
    out.set(0.05 * Math.sin(t * 1.3), y, 0.04 * Math.cos(t * 1.1));
    return lab.parts.cathode.localToWorld(out);
  }
  // the swap: the molecule camera's pose around the pearl, carried into the bubble
  let swap = null;
  function makeSwap() {
    // the molecule shot at the swap moment
    const t = TL.swap;
    placeMolecules(t); molPose(t);
    const rel = molCam.position.clone().sub(PROD.pair);
    const axis = PROD.H1a.clone().sub(PROD.H1b).normalize();
    const s = (BUBBLE_R * bub.A) / R_H;            // molecule units -> lab cm
    // The hero pair sits near the bubble's wall on the camera's side, so the
    // camera starts just outside the bubble and the wall's curved edge comes
    // in from the sides as it pulls back.
    const relU = rel.length() * s / BUBBLE_R;      // in bubble radii
    const c = rel.clone().normalize().multiplyScalar(Math.max(0.5, Math.min(0.8, 1.06 - relU)));
    bub.heroPair.c.copy(c);
    bub.heroPair.axis.copy(axis);
    swap = { rel: rel.multiplyScalar(s), pairU: c.clone(), q: molCam.quaternion.clone() };
  }
  const front = V(0, 0.06, 1).normalize();
  function labPose(t) {
    const cam = st.camera;
    const B = bubbleAt(t);
    const h = homeView(), ha = homeAngles(h);
    const pearl = swap.pairU.clone().multiplyScalar(BUBBLE_R).add(B);
    let Q, dist, dir;
    if (t < TL.pull[1]) {
      const k = smoother(span(t, TL.pull[0], 16.2));
      Q = pearl.lerp(B, k);
      dir = swap.rel.clone().normalize().lerp(front, smoother(span(t, TL.pull[0], 16.3))).normalize();
      dist = Math.exp(lerp(Math.log(swap.rel.length()), Math.log(3.0 * BUBBLE_R), smoother(span(t, TL.pull[0], TL.pull[1]))));
    } else {
      const w = smoother(span(t, TL.widen[0], TL.widen[1]));
      Q = B.clone().lerp(h.target, smoother(span(t, 17.6, TL.widen[1])));
      dist = Math.exp(lerp(Math.log(3.0 * BUBBLE_R), Math.log(ha.d), w));
      const a = smoother(span(t, 17.2, TL.widen[1]));
      const fs = new THREE.Spherical().setFromVector3(front);
      dir = V().setFromSphericalCoords(1, lerp(fs.phi, ha.polar, a), lerp(fs.theta, ha.az, a));
    }
    cam.position.copy(Q).addScaledVector(dir, dist);
    cam.up.set(0, 1, 0);
    if (t < TL.pull[0] + 0.0001) cam.quaternion.copy(swap.q); else cam.lookAt(Q);
    // near plane follows the distance, so the close-ups don't clip
    cam.near = THREE.MathUtils.clamp(dist * 0.12, 0.0006, 1);
    cam.far = 400;
    // the view offset that centres the scene beside the cards eases in at the end
    const ko = smoother(span(t, TL.offset[0], TL.offset[1]));
    if (ko > 0) cam.setViewOffset(W, H, off.x * ko, off.y * ko, W, H); else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // the bubble in lab units
    bub.group.position.copy(B);
    bub.group.scale.setScalar(BUBBLE_R * (1 - span(t, TL.merge[0], TL.merge[1], easeIn)));
    bub.group.visible = t < TL.merge[1];
    return { B, dist };
  }
  function readOffset() {
    const cam = st.camera;
    st.resize();
    off = cam.view && cam.view.enabled ? { x: cam.view.offsetX, y: cam.view.offsetY } : { x: 0, y: 0 };
  }

  /* ---------- projection helpers for the HUD ---------- */
  const proj = (v, cam) => { tmp.copy(v).project(cam); return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H }; };
  const right = V(), up = V();
  function screenRadius(c, r, cam) {
    right.setFromMatrixColumn(cam.matrixWorld, 0);
    const a = proj(c, cam), b = proj(tmp2.copy(c).addScaledVector(right, r), cam);
    return Math.hypot(b.x - a.x, b.y - a.y);
  }
  function bbox(list, cam, pad) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [c, r] of list) {
      const p = proj(c, cam), s = screenRadius(c, r, cam);
      x0 = Math.min(x0, p.x - s); x1 = Math.max(x1, p.x + s); y0 = Math.min(y0, p.y - s); y1 = Math.max(y1, p.y + s);
    }
    return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  }
  const grow = (b, k) => { const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; return { x0: cx + (b.x0 - cx) * k, x1: cx + (b.x1 - cx) * k, y0: cy + (b.y0 - cy) * k, y1: cy + (b.y1 - cy) * k }; };
  const cx = (x, w = 160) => Math.min(W - 14, Math.max(14, x));
  // a point on an atom's visible surface, offset toward the camera's right/up
  function onAtom(c, r, fx, fy) {
    right.setFromMatrixColumn(molCam.matrixWorld, 0); up.setFromMatrixColumn(molCam.matrixWorld, 1);
    return proj(tmp2.copy(c).addScaledVector(right, r * fx).addScaledVector(up, r * fy), molCam);
  }

  function updateHud(t) {
    const molOn = t >= 5.3 && t < TL.swap;
    const lx = Math.min(170, W * 0.11);
    // atom names
    if (molOn && t < 8.0) {
      const op = span(t, TL.labels[0], TL.labels[1]);
      const lead = span(t, TL.labels[0] + 0.05, TL.labels[1] + 0.1) * (1 - span(t, TL.retract[0], TL.retract[1]));
      const fall = t >= TL.fall ? (t - TL.fall) / 0.5 : null;
      const gone = t >= TL.fly[1] ? 0 : 1;
      const dO = onAtom(atoms.O1.position, R_O, 0.38, 0.3), dH = onAtom(atoms.H1b.position, R_H, -0.05, 0.12);
      hud.label('oxy', { x: cx(dO.x + lx * 1.05), y: dO.y - Math.min(52, H * 0.06), dot: dO, op: op * gone, lead, fall, keep: 1 });
      hud.label('hyd', { x: cx(dH.x - lx), y: dH.y - Math.min(30, H * 0.035), dot: dH, op: op * gone, lead, fall, keep: 1 });
      flyGlyph('hyd', 'H', t); flyGlyph('oxy', 'O', t);
    } else { hud.label('oxy', null); hud.label('hyd', null); }
    // bond angle on the face-on view
    if (molOn && t < 7.1) {
      const k = span(t, TL.angle[0], TL.angle[0] + 0.5) * (1 - span(t, TL.angle[1] - 0.25, TL.angle[1]));
      hud.angle({ O: proj(atoms.O1.position, molCam), A: proj(atoms.H1b.position, molCam), B: proj(atoms.H1a.position, molCam), k });
    } else hud.angle(null);
    // brackets: around the first molecule, later around the H2 pair the camera dives into
    if (molOn && t < 8.1) {
      const b = bbox([[atoms.O1.position, R_O], [atoms.H1a.position, R_H], [atoms.H1b.position, R_H]], molCam, Math.min(34, W * 0.03));
      hud.bracket({ ...grow(b, 1 + 0.3 * (1 - span(t, 5.55, 6.2))), op: span(t, 5.55, 5.9) * (1 - span(t, 7.7, 8.05)) });
      hud.bracket(null, 1);
    } else if (molOn && t >= 9.2 && t < 10.35) {
      // one bracket per molecule once both are in view
      const pad = Math.min(30, W * 0.026), op = span(t, 9.3, 9.75) * (1 - span(t, 10.0, 10.3));
      const g = 1 + 0.25 * (1 - span(t, 9.3, 9.8));
      hud.bracket({ ...grow(bbox([[atoms.O1.position, R_O], [atoms.H1a.position, R_H], [atoms.H1b.position, R_H]], molCam, pad), g), op });
      hud.bracket({ ...grow(bbox([[atoms.O2.position, R_O], [atoms.H2a.position, R_H], [atoms.H2b.position, R_H]], molCam, pad), g), op }, 1);
    } else if (molOn && t >= TL.brackets[0]) {
      hud.bracket(null, 1);
      const b = bbox([[atoms.H1a.position, R_H], [atoms.H1b.position, R_H]], molCam, Math.min(28, W * 0.025));
      hud.bracket({ ...grow(b, 1 + 0.6 * (1 - span(t, TL.brackets[0], 14.7))), op: span(t, TL.brackets[0], 14.4) * (1 - span(t, 14.85, TL.brackets[1])) });
    } else { hud.bracket(null); hud.bracket(null, 1); }
    // product labels
    if (molOn && t >= TL.prodLabels[0]) {
      const op = span(t, TL.prodLabels[0], TL.prodLabels[1]) * (1 - span(t, TL.recede[0], 14.4));
      // each name sits just outside its atom, its leader ending on the atom
      const gap = Math.min(64, W * 0.045);
      const beside = (m, r, side, fx, fy, dy = 0) => {
        const c = proj(m.position, molCam), rp = screenRadius(m.position, r, molCam);
        return { x: cx(c.x + side * (rp + gap)), y: c.y + dy * rp, dot: onAtom(m.position, r, fx, fy) };
      };
      hud.label('pairA', { ...beside(atoms.H1b, R_H, -1, -0.15, 0.05), op, lead: op });
      hud.label('pairB', { ...beside(atoms.H2b, R_H, -1, -0.15, 0.05), op, lead: op });
      hud.label('o2', { ...beside(atoms.O2, R_O, 1, 0.3, 0.05, -0.15), op, lead: op });
      const fo = span(t, 14.2, 14.5) * (1 - span(t, 14.8, 15.05));
      hud.label('focus', fo > 0 ? { ...beside(atoms.H1b, R_H, -1, -0.2, 0.05), op: fo, lead: fo } : null);
    } else { hud.label('pairA', null); hud.label('pairB', null); hud.label('o2', null); hud.label('focus', null); }
    // nm ruler
    hud.setRuler(molOn ? span(t, 5.4, 5.9) * (1 - span(t, 13.9, 14.3)) : 0, 0.5 + 0.42 * Math.sin(clock * 0.6) * Math.cos(clock * 0.23));
    // formula
    if (t >= 7.15 && t < 14.6) {
      const rec = span(t, TL.recede[0], TL.recede[1]);
      const k = (a) => span(t, a[0], a[1]);
      const sh = t >= TL.fly[1] ? 1 : 0;
      hud.formula({
        op: 1 - rec, blur: rec * 6, scale: 1 - rec * 0.06, dy: rec * 10,
        terms: { c: k(TL.coef), H: 1, s: k(TL.sub2), O: 1, arrow: k(TL.arrow), p1: k(TL.prod1), plus: k(TL.plus), p2: k(TL.prod2) },
        show: { H: sh, O: sh },
      });
    } else hud.formula(null);
  }
  // the kept first letter of a label flies to its place in the formula
  function flyGlyph(key, term, t) {
    const g = hud.glyph(key, 0);
    const k = span(t, TL.fly[0], TL.fly[1], easeInOut);
    g.style.transform = '';
    if (k <= 0 || t >= TL.fly[1]) { g.style.opacity = ''; return; }
    const a = g.getBoundingClientRect(), b = hud.termRect(term);
    const sc = lerp(1, b.height / Math.max(1, a.height), k);
    g.style.transformOrigin = '0 0';
    g.style.transform = `translate(${(b.left - a.left) * k}px, ${(b.top - a.top) * k}px) scale(${sc})`;
    g.style.opacity = '1';
  }

  function updatePills(t) {
    if (!lab || t < TL.pills[0] || t > TL.pills[1]) { hud.pill('h2', null); hud.pill('o2', null); return; }
    const op = span(t, TL.pills[0], TL.pills[0] + 0.4) * (1 - span(t, TL.pills[1] - 0.4, TL.pills[1]));
    const tip = (fr) => proj(fr.localToWorld(V(0, 10.6, 0)), st.camera);
    const a = tip(lab.parts.cathode), b = tip(lab.parts.anode);
    const dx = Math.min(120, W * 0.09), dy = Math.min(46, H * 0.05);
    hud.pill('h2', { x: a.x - dx, y: a.y - dy, at: a, op, side: -1 });
    hud.pill('o2', { x: b.x + dx, y: b.y - dy, at: b, op, side: 1 });
  }

  /* ---------- one frame ---------- */
  function render(dt) {
    const t = T;
    const seq = t >= 0;
    // which worlds draw this frame
    const reefOn = !seq || t < 4.35;
    const molOn = seq && t >= TL.void[0] - 0.1 && t < TL.swap;
    const bubOn = seq && t >= TL.swap && !!lab;
    const labOn = bubOn && t >= TL.toLab[0];
    pReef.enabled = reefOn;
    pMol.enabled = molOn;
    pMol.clear = !reefOn;
    if (pLab) pLab.enabled = labOn;
    pBub.enabled = bubOn;
    pBub.clear = !labOn;
    // the lab draws at the site's normal resolution; the swap hides the change
    const wantPr = seq && t >= 15.9 ? prNormal : prIntro;
    if (renderer.getPixelRatio() !== wantPr) {
      renderer.setPixelRatio(wantPr); composer.setPixelRatio(wantPr); resize();
      if (lab) readOffset();
    }

    // reef
    if (reefOn) {
      par.lerp(parTarget, 1 - Math.exp(-dt * 3));
      reefPose(t);
      const repel = [];
      if (seq && t > 0.9) repel.push({ active: true, p: reefCam.position, r: 5, k: 70 });
      for (const tp of taps) if (clock - tp.at < 0.8) repel.push({ active: true, p: tp.p, r: 3.4, k: 90 * (1 - (clock - tp.at) / 0.8) });
      reef.update(dt, { pointer, repel });
      const hz = seq ? span(t, TL.haze[0], TL.haze[1]) : 0;
      reef.setHaze(hz, lerp(0.026, 0.085, seq ? span(t, 1.6, 3.6) : 0));
    }
    // molecules
    if (molOn) {
      mol.bg.material.uniforms.uOpacity.value = span(t, TL.void[0], TL.void[1]);
      mol.bg.material.uniforms.uViolet.value = 0.15 * span(t, 11.2, 14);
      placeMolecules(t);
      molPose(t);
      mol.setTime(clock);
      mol.setField(t, span(t, TL.field[0], TL.field[1]) * (1 - 0.7 * span(t, TL.isolate[0], TL.isolate[1])));
      const speed = t < 5.5 ? Math.max(0, 1 - clamp01((t - TL.arrive[0]) / (TL.arrive[1] - TL.arrive[0]))) : 0;
      mol.specks.material.uniforms.uStreak.value = speed * speed;
      mol.specks.material.uniforms.uOpacity.value = span(t, TL.specks[0], TL.specks[1]) * (0.35 + 0.65 * speed);
      mol.bokeh.material.uniforms.uOpacity.value = span(t, 4.2, 5.4) * (1 - 0.4 * span(t, 14.3, 15));
      lightning(t);
    }
    // the bubble and the lab
    if (bubOn) {
      if (!swap) makeSwap();
      const { dist } = labPose(t);
      bub.bg.material.uniforms.uOpacity.value = 1 - span(t, TL.toLab[0], TL.toLab[1]);
      bub.bg.material.uniforms.uViolet.value = 0.15 + 0.5 * span(t, 15.4, 16.6);
      bub.update(clock, { opacity: span(t, TL.swap, 15.9), pairsOpacity: 1 - span(t, TL.pairsOut[0], TL.pairsOut[1]), othersOpacity: span(t, TL.swap + 0.05, 16.0) });
      bub.front.material.uniforms.uInner.value = lerp(0.04, 0.3, span(t, TL.swap, 16.1)) - 0.18 * span(t, 17, 18.5);
      // the lab's own gas bubbles stay out of the way until the focus resolves
      for (const m of labBubbles) m.visible = t >= 17.3;
      if (labOn) lab.step(dt);
      // blur: out of focus while the lab appears, then it resolves
      const blurPx = 30 * (1 - smoother(span(t, TL.focus[0], TL.focus[1]))) * renderer.getPixelRatio();
      blurs.forEach((b, i) => {
        b.enabled = labOn && blurPx > 0.4;
        const pass = Math.floor(i / 2), sc = blurPx / [2.6, 5.2, 10.4][pass];
        b.uniforms.uDir.value.set(i % 2 ? 0 : sc / (W * renderer.getPixelRatio()), i % 2 ? sc / (H * renderer.getPixelRatio()) : 0);
      });
      P.uTint.value = 0.5 * span(t, TL.swap, 16.3) * (1 - smoother(span(t, 16.8, 18.4))) * (dist < 6 ? 1 : 1 - clamp01((dist - 6) / 6));
    } else { blurs.forEach((b) => { b.enabled = false; }); P.uTint.value = 0; }
    // screen effects
    P.uTime.value = clock;
    P.uRays.value = !seq ? 1 : t < 4.4 ? lerp(1, 0.45, span(t, 2.5, 4.3)) : 0.45 * (1 - span(t, 16.2, 17.0)) * (1 - 0.5 * span(t, 10.1, 11.2) + 0.5 * span(t, 11.6, 12.4));
    P.uGrade.value = !seq ? 1 : 1 - smoother(span(t, 1.2, 3.4));
    P.uVignette.value = !seq ? 0.55 : t < TL.swap ? 0.9 : 0.9 * (1 - smoother(span(t, 17, 20.3)));
    for (let i = 0; i < 4; i++) {
      const r = ripples[i];
      if (r && clock - r.at < 1.4) P.uRipples.value[i].set(r.x, r.y, clock - r.at, r.k);
      else P.uRipples.value[i].set(0, 0, 0, 0);
    }
    composer.render(dt);
    updateHud(t);
    updatePills(t);
  }

  function step(now) {
    raf = 0;
    if (done) return;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)) * (window.__timeScale || 1);
    last = now;
    if (!paused) {
      clock += dt;
      if (T >= 0) {
        T += dt;
        if (!labReady && T > TL.hold) T = TL.hold;     // wait on the balanced equation until the lab exists
      }
    }
    if (!paused && T >= 0) for (const [name, at] of CUES) if (T >= at && !fired.has(name)) { fired.add(name); onCue(name); }
    if (done) return;
    render(paused ? 0 : dt);
    if (T >= TL.end && !done) { onCue('end'); return; }
    raf = requestAnimationFrame(step);
  }

  /* ---------- warm-up: compile the intro's shaders for the composer's target ---------- */
  resize();
  reefPose(-1);
  const compileFor = (scene, cam) => {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(composer.readBuffer);
    const p = renderer.compileAsync(scene, cam).catch(() => {});
    renderer.setRenderTarget(prev);
    return p;
  };
  await compileFor(reef.scene, reefCam);
  // the rest compiles in the background while the reef plays
  molPose(6); placeMolecules(6);
  compileFor(mol.scene, molCam);
  canvas.addEventListener('webglcontextlost', () => onCue('lost'));

  const api = {
    stage: st,
    get T() { return T; },
    get phase() { return done ? 'done' : T < 0 ? 'reef' : 'sequence'; },
    // take over the renderer and start drawing
    start() {
      if (started || done) return;
      started = true;
      renderer.setPixelRatio(prIntro); composer.setPixelRatio(prIntro);
      composer.passes = introPasses();
      resize();
      last = performance.now();
      raf = requestAnimationFrame(step);
    },
    dive() { if (T >= 0 || done) return; T = 0; parAtDive = par.clone(); },
    attach(l) {
      if (done) return;
      lab = l;
      pLab = new RenderPass(l.stage.scene, st.camera);
      labBubbles = [...(l.bubbles?.meshes || []), ...(l.bubblesI?.meshes || [])];
      if (started) composer.passes = introPasses();
      st.controls.enabled = false;
      st.holdOrbit('intro', true);
      // compile and draw the lab once, off screen, so nothing stalls later
      const camState = { p: st.camera.position.clone(), q: st.camera.quaternion.clone() };
      compileFor(l.stage.scene, st.camera).then(() => {
        if (done) return;
        const rt = new THREE.WebGLRenderTarget(64, 64);
        renderer.setRenderTarget(rt);
        renderer.render(l.stage.scene, st.camera);
        renderer.setRenderTarget(null);
        rt.dispose();
        st.camera.position.copy(camState.p); st.camera.quaternion.copy(camState.q);
        labReady = true;
      });
      compileFor(bub.scene, st.camera);
      readOffset();
      home = null;
    },
    pointer(x, y, active = true) {
      parTarget.set((x / W) * 2 - 1, (y / H) * 2 - 1);
      pointer.active = active && T < 0.5;
      if (!active) return;
      // the point under the pointer, at the school's depth
      const ndc = V((x / W) * 2 - 1, -(y / H) * 2 + 1, 0.5).unproject(reefCam).sub(reefCam.position).normalize();
      const plane = reef.school.center.z;
      const k = (plane - reefCam.position.z) / (ndc.z || -1e-3);
      if (k > 0) pointer.p.copy(reefCam.position).addScaledVector(ndc, k);
    },
    tap(x, y) {
      if (T >= 0.5) return;
      ripples.unshift({ x: x / W, y: 1 - y / H, at: clock, k: 1 });
      ripples.length = Math.min(ripples.length, 4);
      api.pointer(x, y, true);
      taps.unshift({ p: pointer.p.clone(), at: clock });
      taps.length = Math.min(taps.length, 3);
    },
    resize() { resize(); if (lab) readOffset(); },
    pause() { paused = true; },
    resume() { paused = false; last = performance.now(); if (!raf && !done) raf = requestAnimationFrame(step); },
    // for checks: jump to a moment and draw it
    seek(t) {
      paused = true;
      T = t;
      for (const [name, at] of CUES) if (at <= t) fired.add(name); else fired.delete(name);
      if (t >= TL.swap && !lab) return false;
      if (t < TL.swap) swap = null;
      render(0);
      return true;
    },
    get labReady() { return labReady; },
    // the worlds, for checks from the console
    debug: { reef, mol, bub, hud, TL },
    // hand the canvas to the lab: its camera exactly on the normal view
    finish() {
      if (done) return;
      done = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      hud.label('hyd', null);
      composer.passes = labPasses;
      renderer.setPixelRatio(prNormal); composer.setPixelRatio(prNormal);
      const cam = st.camera;
      cam.near = 1; cam.far = 400; cam.up.set(0, 1, 0);
      if (lab) {
        home = null;
        st.resize();
        const h = st.homeView();
        cam.position.copy(h.position);
        st.controls.target.copy(h.target);
        cam.lookAt(h.target);
        cam.updateProjectionMatrix();
        st.setFront(null);
        st.controls.enabled = true;
        st.controls.update();
        // the view holds still for a while before the idle auto-orbit may start
        setTimeout(() => st.holdOrbit('intro', false), 8000);
        for (const m of labBubbles) m.visible = true;
        lab.hold(false);
      } else st.resize();
      reef.dispose(); mol.dispose(); bub.dispose();
      [...blurs, pPost, pOut].forEach((p) => p.dispose?.());
    },
  };
  return api;
}

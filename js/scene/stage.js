// Renderer, camera, lights, orbit controls and post-processing (hover outline).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const isMobile = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;

const ORBIT_SECONDS = 90;      // one full turn when idle
const RESUME_AFTER_MS = 8000;  // auto-orbit resumes after this much idle time
const SPRING_W = 6;            // 1/s; after a drag the view swings back to the front in about 0.8 s
const DRAG_PX = 6;             // a press that moves less than this is a click, not a drag

function backgroundTexture() {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 512;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#1f1630');
  grd.addColorStop(0.55, '#171024');
  grd.addColorStop(1, '#0f0b16');
  g.fillStyle = grd;
  g.fillRect(0, 0, 16, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const maxDpr = isMobile ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.localClippingEnabled = true;   // the tipping water beaker cuts its water at the surface
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = backgroundTexture();
  scene.fog = new THREE.Fog(0x130d1c, 95, 190);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;

  // Soft studio lighting: lavender sky fill, one warm-white key with soft
  // shadows, a lavender side fill and a purple rim from behind.
  scene.add(new THREE.HemisphereLight(0xd6caee, 0x1a1224, 0.7));
  const key = new THREE.DirectionalLight(0xfff5fb, 2.6);
  key.position.set(-16, 34, 26);
  key.castShadow = true;
  const sm = isMobile ? 1024 : 2048;
  key.shadow.mapSize.set(sm, sm);
  Object.assign(key.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 5, far: 100 });
  key.shadow.radius = 6;
  key.shadow.blurSamples = 16;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.03;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xb9a3d6, 0.7);
  fill.position.set(28, 14, 14);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0x9d7fc4, 1.3);
  rim.position.set(-4, 20, -34);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(32, 1, 1, 400);
  camera.layers.enable(1); // graduation decals (see apparatus.js)
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 22;
  controls.maxDistance = 190;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = 1.43;
  controls.panSpeed = 0.6;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.8;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 60 / ORBIT_SECONDS; // OrbitControls: speed 1 = one turn per 60 s

  // Home view. The camera angles are fixed; the target and distance are fitted
  // so every clickable object (the boxes from index.js) sits inside the part of
  // the canvas the page leaves free: below the nav, above the bars and, on wider
  // screens, left of the readout card (see frame below).
  // Tall free areas (phones) turn the camera to the right and look down a
  // little more, so the row of objects recedes and fits across the screen.
  const home = { polar: 1.12, azimuth: 0 };
  const homeTall = { polar: 0.9, azimuth: 0.75 };
  function homeAngles() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    const f = frame(w, h) || {};
    return ((f.right ?? w) - (f.left ?? 0)) < ((f.bottom ?? h) - (f.top ?? 0)) ? homeTall : home;
  }
  // Fitting uses the objects' own vertices (thinned out), so the framing follows
  // their outlines rather than their bounding boxes.
  let fitPts = [];
  function setFitObjects(objects) {
    fitPts = [];
    const v = new THREE.Vector3();
    for (const root of objects) {
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        const pos = o.isMesh && o.geometry.attributes.position;
        if (!pos || o.userData.noPick) return;
        const step = Math.max(1, Math.floor(pos.count / 400));
        for (let i = 0; i < pos.count; i += step) fitPts.push(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).clone());
      });
    }
  }
  const FIT_PAD = 0.035;   // share of the free area kept clear on each side
  function homeView() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    const aspect = w / h;
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const A = homeAngles();
    const s = new THREE.Vector3().setFromSphericalCoords(1, A.polar, A.azimuth);
    if (!fitPts.length) {
      const target = new THREE.Vector3(2, 7.2, 0);
      return { target, position: target.clone().addScaledVector(s, Math.max(25 / (tanH * aspect), 14 / tanH) * 1.12) };
    }
    // half the free area's width and height, as a share of the whole canvas
    const f = frame(w, h) || {};
    const L = f.left ?? 0, R = f.right ?? w, T = f.top ?? 0, B = f.bottom ?? h;
    const ax = ((R - L) / w) * (1 - 2 * FIT_PAD), ay = ((B - T) / h) * (1 - 2 * FIT_PAD);
    const r = new THREE.Vector3().crossVectors(camera.up, s).normalize();
    const u = new THREE.Vector3().crossVectors(s, r);
    const box = new THREE.Box3().setFromPoints(fitPts);
    const target = box.getCenter(new THREE.Vector3());
    let d = 60;
    const rel = new THREE.Vector3();
    // Projection (the view offset puts the free area's centre at 0, 0): shift the
    // target until the objects are centred, scale the distance until they fit.
    for (let k = 0; k < 12; k++) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of fitPts) {
        rel.copy(p).sub(target).addScaledVector(s, -d);
        const z = -rel.dot(s);
        const x = rel.dot(r) / (z * tanH * aspect), y = rel.dot(u) / (z * tanH);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      target.addScaledVector(r, ((x0 + x1) / 2) * d * tanH * aspect).addScaledVector(u, ((y0 + y1) / 2) * d * tanH);
      d *= Math.max((x1 - x0) / 2 / ax, (y1 - y0) / 2 / ay);
      d = THREE.MathUtils.clamp(d, controls.minDistance, controls.maxDistance);
    }
    // the fog fades the far edge of the table; it starts past the objects however far back the camera is
    scene.fog.near = Math.max(95, d + 34);
    scene.fog.far = scene.fog.near + 95;
    return { target, position: target.clone().addScaledVector(s, d) };
  }
  function homeTarget() { return homeView().target; }
  function homePosition() { return homeView().position; }
  function placeHome() {
    const v = homeView();
    camera.position.copy(v.position);
    controls.target.copy(v.target);
    controls.update();
    setFront(null);
  }

  // Auto-orbit runs only when the visitor has left the camera alone for a while
  // and nothing holds it (a camera fly, a running trial). Reduced motion: never.
  let resumeTimer = 0, userIdle = true;
  const holds = new Set();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function syncOrbit() { controls.autoRotate = userIdle && holds.size === 0 && !reduceMotion.matches; }
  function holdOrbit(key, on) { if (on) holds.add(key); else holds.delete(key); syncOrbit(); }
  reduceMotion.addEventListener?.('change', syncOrbit);
  controls.addEventListener('start', () => { userIdle = false; syncOrbit(); clearTimeout(resumeTimer); });
  controls.addEventListener('end', () => {
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => { userIdle = true; syncOrbit(); }, RESUME_AFTER_MS);
  });
  syncOrbit();

  // Front view: when a drag on the scene ends, the camera swings back to these
  // angles, keeping its zoom and pan. A trial's close-up sets its own.
  const front = { polar: home.polar, azimuth: home.azimuth };
  function setFront(polar, azimuth) {
    const a = homeAngles();
    front.polar = polar ?? a.polar;
    front.azimuth = azimuth ?? a.azimuth;
  }

  // A drag on the scene itself. Knob and rod drags never reach the controls and
  // the wheel starts no gesture, so controls.state (-1 is OrbitControls' NONE)
  // tells them apart. A press only counts as a drag once it has moved a few
  // pixels, so clicking a part does neither of the things below.
  const dragFns = new Set();
  let gesture = null, downX = 0, downY = 0;
  canvas.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; }, { capture: true });
  controls.addEventListener('start', () => {
    if (controls.state === -1 || gesture) return;
    gesture = { x: downX, y: downY, moved: false };
  });
  addEventListener('pointermove', (e) => {
    if (!gesture || gesture.moved || Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < DRAG_PX) return;
    gesture.moved = true;
    stopSpring();
    dragFns.forEach((f) => f(true));
  }, { passive: true });
  controls.addEventListener('end', () => {
    // OrbitControls sends 'end' once the last finger or button is up
    const g = gesture;
    gesture = null;
    if (!g?.moved) return;
    dragFns.forEach((f) => f(false));
    startSpring();
  });
  function onDrag(fn) { dragFns.add(fn); }

  // The swing back is a critically damped spring on the two camera angles. It
  // starts with the turn the drag left in the controls (their damping), so a
  // flick carries on for a moment before the view comes back.
  const _off = new THREE.Vector3(), _sph = new THREE.Spherical();
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  let spring = null, lastDt = 1 / 60;
  function startSpring() {
    _sph.setFromVector3(_off.copy(camera.position).sub(controls.target));
    const d = controls._sphericalDelta;          // OrbitControls internal (vendored r187)
    const k = controls.dampingFactor / lastDt;   // per-frame step -> rad/s
    const clampV = (x, m) => Math.max(-m, Math.min(m, x));
    const vt = d ? clampV(d.theta * k, 6) : 0, vp = d ? clampV(d.phi * k, 3) : 0;
    if (d) d.set(0, 0, 0);
    const xt = wrapAngle(_sph.theta - front.azimuth), xp = _sph.phi - front.polar;
    if (Math.abs(xt) + Math.abs(xp) + Math.abs(vt) + Math.abs(vp) < 1e-3) return;
    spring = { t: reduceMotion.matches ? Infinity : 0, xt, xp, vt, vp };
    holdOrbit('spring', true);
  }
  function stopSpring() {
    if (!spring) return;
    spring = null;
    holdOrbit('spring', false);
  }
  function stepSpring(dt) {
    if (!spring) return;
    const s = spring;
    s.t += dt;
    const done = !(SPRING_W * s.t < 9);
    const e = Math.exp(-SPRING_W * s.t);
    const xt = done ? 0 : (s.xt + (s.vt + SPRING_W * s.xt) * s.t) * e;
    const xp = done ? 0 : (s.xp + (s.vp + SPRING_W * s.xp) * s.t) * e;
    _sph.setFromVector3(_off.copy(camera.position).sub(controls.target));
    _sph.theta = front.azimuth + xt;
    _sph.phi = THREE.MathUtils.clamp(front.polar + xp, controls.minPolarAngle, controls.maxPolarAngle);
    _sph.makeSafe();
    camera.position.setFromSpherical(_sph).add(controls.target);
    camera.lookAt(controls.target);
    if (done) stopSpring();
  }
  // called once a frame by the scene loop
  function update(dt) {
    if (dt > 0) lastDt = Math.min(1 / 30, Math.max(1 / 144, dt));
    controls.update(dt);
    stepSpring(dt);
  }

  // keep panning near the table
  const panBox = new THREE.Box3(new THREE.Vector3(-22, 0, -18), new THREE.Vector3(24, 18, 18));
  controls.addEventListener('change', () => {
    const before = controls.target.clone();
    panBox.clampPoint(controls.target, controls.target);
    camera.position.add(controls.target.clone().sub(before));
  });

  // post-processing: render, hover outline, then tone mapping/sRGB
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: isMobile ? 2 : 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const outline = new OutlinePass(new THREE.Vector2(1, 1), scene, camera);
  Object.assign(outline, { edgeStrength: 0, edgeGlow: 0.5, edgeThickness: 1.6, pulsePeriod: 0 });
  outline.visibleEdgeColor.set(0xc9b6e6);
  outline.hiddenEdgeColor.set(0x6d5790);
  outline.enabled = false;
  composer.addPass(outline);
  composer.addPass(new OutputPass());

  function addReflector(radius) {
    if (isMobile) return null;
    const r = new Reflector(new THREE.CircleGeometry(radius, 96), {
      textureWidth: Math.round(innerWidth * 0.5), textureHeight: Math.round(innerHeight * 0.5),
      color: 0x6e6680, clipBias: 0.003,
    });
    // its camera is a clone of the main one; keep it on layer 0 so the
    // graduation decals (layer 1) aren't reflected
    const getCam = r.getReflectionCamera;
    r.getReflectionCamera = (cam) => { const c = getCam.call(r, cam); c.layers.set(0); return c; };
    r.rotation.x = -Math.PI / 2;
    r.position.y = 0.004;
    r.userData.noPick = true;
    scene.add(r);
    return r;
  }

  // The UI covers the top (nav), the bottom (bars) and on wider screens the
  // right (readout card) of the canvas; centre the scene in the space left free
  // by shifting the projection window.
  let frame = () => null;
  let offsetMix = 1;   // 0: centred on the whole canvas (the intro's handoff), 1: on the free area
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    const f = frame(w, h);
    if (f) {
      const cx = ((f.left ?? 0) + (f.right ?? w)) / 2, cy = (f.top + f.bottom) / 2;
      camera.setViewOffset(w, h, (w / 2 - cx) * offsetMix, (h / 2 - cy) * offsetMix, w, h);
    } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  function setFrame(fn) { frame = fn; resize(); }
  function setOffsetMix(k) {
    if (k === offsetMix) return;
    offsetMix = k;
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    const f = frame(w, h);
    if (!f) return;
    const cx = ((f.left ?? 0) + (f.right ?? w)) / 2, cy = (f.top + f.bottom) / 2;
    camera.setViewOffset(w, h, (w / 2 - cx) * k, (h / 2 - cy) * k, w, h);
    camera.updateProjectionMatrix();
  }

  return {
    renderer, scene, camera, controls, composer, outline, key, resize, setFrame, setFitObjects, placeHome, homeView, homeTarget, homePosition,
    addReflector, isMobile, holdOrbit, reduceMotion, update, onDrag, setFront, stopSpring, setOffsetMix,
  };
}

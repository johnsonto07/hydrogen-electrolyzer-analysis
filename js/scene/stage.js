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
  controls.maxDistance = 150;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = 1.43;
  controls.panSpeed = 0.6;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.8;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 60 / ORBIT_SECONDS; // OrbitControls: speed 1 = one turn per 60 s

  // Home view. Landscape frames the whole table; portrait (phones) frames the
  // supply and the main beaker so the voltage knobs are on screen.
  const home = { polar: 1.12, azimuth: 0 };
  function homeTarget() {
    return camera.aspect >= 1 ? new THREE.Vector3(2, 7.2, 0) : new THREE.Vector3(-5.5, 7.6, 0);
  }
  function homeDistance() {
    const aspect = camera.aspect;
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const halfW = aspect >= 1 ? 25 : 15;
    const halfH = 14;
    return Math.min(140, Math.max(halfW / (tanH * aspect), halfH / tanH) * 1.12);
  }
  function homePosition() {
    const s = new THREE.Spherical(homeDistance(), home.polar, home.azimuth);
    return new THREE.Vector3().setFromSpherical(s).add(homeTarget());
  }
  function placeHome() {
    camera.position.copy(homePosition());
    controls.target.copy(homeTarget());
    controls.update();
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

  // The UI covers the top (nav) and bottom (bars) of the canvas; centre the
  // scene in the space between them by shifting the projection window.
  let frame = () => null;
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    const f = frame(w, h);
    if (f) camera.setViewOffset(w, h, 0, Math.round(h / 2 - (f.top + f.bottom) / 2), w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  function setFrame(fn) { frame = fn; resize(); }

  return { renderer, scene, camera, controls, composer, outline, key, resize, setFrame, placeHome, homeDistance, homeTarget, homePosition, addReflector, isMobile, holdOrbit, reduceMotion };
}

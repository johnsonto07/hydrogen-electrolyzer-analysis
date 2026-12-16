// Builds the stylized diorama of the real setup (see assets/photos/).
// Units are centimetres. Proportions are chosen to look good, except the main
// beaker's inner radius, which sets how liquid height maps to volume.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COLORS, matte, glass, liquid, liquidSurface, blobShadow } from './materials.js';
import { vesselGeometry, roundedCylinder, bandGeometry, cableGeometry, alignY } from './shapes.js';
import { graduationTexture, supplyFaceTexture, SegmentDisplay, bagLabelTexture } from './textures.js';
import { surfaceFor, makeTiltForVolume } from './tiltVolume.js';

// Geometry shared with later stages (liquid level, tube filling, spacing).
// Graduation decals and the thin tubes live on their own layer: the main camera
// sees them, the table's reflection camera doesn't (reflected thin white lines
// read as noise).
export const DECAL_LAYER = 1;

export const GEO = {
  beaker: { rOut: 5.6, wall: 0.38, floor: 0.45, h: 13.9 },
  get beakerRIn() { return this.beaker.rOut - this.beaker.wall; },
  // mL per cm of liquid height in the main beaker (cross-section, cm^2 = mL/cm)
  get beakerArea() { return Math.PI * this.beakerRIn ** 2; },
  startMl: 500,
  rod: { r: 0.32, len: 8.4, tilt: 0.17 },     // tilt in radians from vertical
  spacingCm: 3.8,                              // centre to centre at the rod bottoms (38 mm)
  rodBaseY: 0.85,
  tube: { rOut: 0.78, wall: 0.13, mouthU: 1.4, topU: 11.6 },
  get tubeRIn() { return this.tube.rOut - this.tube.wall; },
  supplyH: 18.0,                                // about 1.25 x the beaker height
};

export function levelY(ml) {
  return GEO.beaker.floor + ml / GEO.beakerArea;
}

function tag(obj, part) {
  obj.userData.part = part;
  return obj;
}
function shadows(obj, cast = true, receive = true) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } });
  return obj;
}

// short lavender dashes around a ring (the "predicted" line in the H2 tube)
let dashTex = null;
export function dashTexture() {
  if (dashTex) return dashTex;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 8;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(236, 228, 250, 1)';
  for (let i = 0; i < 16; i++) g.fillRect(i * 16 + 3, 0, 9, 8);
  dashTex = new THREE.CanvasTexture(c);
  dashTex.colorSpace = THREE.SRGBColorSpace;
  return dashTex;
}

/* ---------------------------------------------------------------- */
// The gas collected at the top of an inverted tube: a pale, clear column from
// the liquid in the tube up to the closed end, and a bright line where the two
// meet, so the gas reads against the tube's mL scale. set(top) moves the line;
// the column grows down from `full` (the level with no gas).
export function gasPocket(r, full) {
  const geo = new THREE.CylinderGeometry(r, r, 1, 32, 1, true);
  geo.translate(0, -0.5, 0);
  const column = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: 0xf3eefb, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, fog: false,
  }));
  column.renderOrder = 4;
  column.position.y = full;
  const line = new THREE.Mesh(
    new THREE.CylinderGeometry(r + 0.012, r + 0.012, 0.05, 32, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xf6f2fc, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }),
  );
  line.renderOrder = 5;
  const group = new THREE.Group();
  group.add(column, line);
  group.userData.noPick = true;
  column.userData.noPick = line.userData.noPick = true;
  function set(top) {
    const h = full - top;
    group.visible = h > 0.004;
    column.scale.y = Math.max(h, 1e-3);
    line.position.y = top;
  }
  set(full);
  return { group, set };
}

export function buildTable({ reflect }) {
  const g = new THREE.Group();
  const R = 36;
  const pts = [
    new THREE.Vector2(0, -2.2), new THREE.Vector2(R - 1.2, -2.2),
    new THREE.Vector2(R - 0.4, -1.9), new THREE.Vector2(R, -1.2),
    new THREE.Vector2(R, -0.6), new THREE.Vector2(R - 0.2, -0.15),
    new THREE.Vector2(R - 0.7, -0.02), new THREE.Vector2(0, -0.02),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 128), matte(COLORS.tableEdge, { roughness: 0.6 }));
  body.receiveShadow = true;
  g.add(body);
  // lighter in the middle, fading darker toward the edge so the table melts into the background
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const cg = c.getContext('2d');
  const grd = cg.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, '#2a2039');
  grd.addColorStop(0.45, '#211930');
  grd.addColorStop(0.85, '#160f20');
  grd.addColorStop(1, '#120c1a');
  cg.fillStyle = grd;
  cg.fillRect(0, 0, 256, 256);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(R - 0.7, 128),
    new THREE.MeshStandardMaterial({
      map, roughness: 0.82, metalness: 0,
      transparent: !!reflect, opacity: reflect ? 0.955 : 1, envMapIntensity: 0.12,
    })
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.06;
  top.receiveShadow = true;
  top.renderOrder = -2;
  g.add(top);
  g.userData.top = top;
  g.userData.radius = R - 0.7;
  g.traverse((o) => { o.userData.noPick = true; });
  return g;
}

/* ---------------------------------------------------------------- */
// Benchtop DC supply: dark rounded case, purple side panels, red LED display,
// four knobs (V-FINE/A-FINE left, V-COARSE/A-COARSE right), USB, power button,
// and black (−), green (GND), red (+) binding posts.
export function buildSupply() {
  const W = 11.6, H = GEO.supplyH, D = 13.5;
  const g = tag(new THREE.Group(), 'supply');

  const body = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 6, 0.9), matte(COLORS.body, { roughness: 0.62 }));
  const yOff = 0.3; // the case sits on little feet
  body.position.y = H / 2 + yOff;
  g.add(body);
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new RoundedBoxGeometry(0.5, H - 1.6, D - 2.0, 4, 0.22), matte(COLORS.sidePanel, { roughness: 0.66 }));
    panel.position.set(side * (W / 2 + 0.05), H / 2 + yOff, -0.2);
    g.add(panel);
  }
  // a few soft vent slots on the side panels
  const ventMat = matte(0x4a3866);
  for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
    const v = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.42, 5.2, 2, 0.1), ventMat);
    v.position.set(side * (W / 2 + 0.31), H * 0.62 + i * 0.95 + yOff, -1.2);
    g.add(v);
  }
  // feet
  for (const fx of [-1, 1]) for (const fz of [-1, 1]) {
    const f = new THREE.Mesh(roundedCylinder(0.7, 0.45, 0.2, 20), matte(0x120e17));
    f.position.set(fx * (W / 2 - 1.4), 0, fz * (D / 2 - 1.6));
    g.add(f);
  }

  const zF = D / 2 + 0.01;
  const L = {
    display: { x: 0, y: H - 4.3, w: W - 2.6, h: 5.4 },
    knobs: [
      { id: 'vFine', label: 'V-FINE', x: -3.1, y: 8.4, r: 1.1, labelBelow: true },
      { id: 'aFine', label: 'A-FINE', x: -3.1, y: 4.4, r: 1.1 },
      { id: 'vCoarse', label: 'V-COARSE', x: 3.1, y: 8.4, r: 1.1, labelBelow: true },
      { id: 'aCoarse', label: 'A-COARSE', x: 3.1, y: 4.4, r: 1.1 },
    ],
    usb: { x: 0, y: 8.5 },
    power: { x: 0, y: 5.0 },
    posts: [
      { id: 'neg', label: '−', x: -3.3, y: 1.55, color: 0x1a161f },
      { id: 'gnd', label: 'GND', x: 0, y: 1.55, color: 0x3f9a5c },
      { id: 'pos', label: '+', x: 3.3, y: 1.55, color: 0xc0504a },
    ],
    brandY: H - 7.75,
  };
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(W - 1.7, H - 1.7),
    new THREE.MeshStandardMaterial({ map: supplyFaceTexture(W - 1.7, H - 1.7, shiftLayout(L, 0.85)), transparent: true, roughness: 0.7 })
  );
  face.position.set(0, H / 2 + yOff, zF);
  g.add(face);

  // display window: slightly recessed glossy black with the canvas digits
  const display = new SegmentDisplay();
  display.draw(['05.50', '0.000', '0.000']);
  const disp = new THREE.Mesh(
    new THREE.PlaneGeometry(L.display.w, L.display.h),
    new THREE.MeshBasicMaterial({ map: display.texture, toneMapped: false })
  );
  disp.position.set(L.display.x, L.display.y + yOff, zF + 0.02);
  g.add(disp);
  const dispGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(L.display.w, L.display.h),
    new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.18, envMapIntensity: 0.6 })
  );
  dispGlass.position.copy(disp.position).z += 0.02;
  g.add(dispGlass);

  // knobs: chunky rounded caps with a lavender pointer line
  const knobMat = matte(0x2f2738, { roughness: 0.5 });
  const capMat = matte(0x3a3145, { roughness: 0.45 });
  const pointerMat = matte(0xd9cdea, { roughness: 0.5 });
  const knobs = {};
  for (const k of L.knobs) {
    const knob = new THREE.Group();
    const base = new THREE.Mesh(roundedCylinder(k.r, 0.75, 0.25, 40), knobMat);
    const cap = new THREE.Mesh(roundedCylinder(k.r * 0.78, 0.45, 0.2, 40), capMat);
    cap.position.y = 0.68;
    const ptr = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.12, k.r * 0.62, 2, 0.05), pointerMat);
    ptr.position.set(0, 1.12, -k.r * 0.32);
    knob.add(base, cap, ptr);
    knob.rotation.x = Math.PI / 2;           // lathe axis (y) -> pointing out of the panel (+z)
    const holder = new THREE.Group();        // spin holder around z to turn the knob
    holder.position.set(k.x, k.y + yOff, zF);
    holder.add(knob);
    holder.userData.knob = k.id;
    holder.userData.part = `knob_${k.id}`;   // each knob is its own pickable part
    // an invisible, larger disc so the knob is easy to grab with a finger
    const hit = new THREE.Mesh(
      new THREE.CylinderGeometry(k.r * 1.45, k.r * 1.45, 1.6, 24),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })
    );
    hit.rotation.x = Math.PI / 2;
    hit.position.z = 0.8;
    hit.userData.noOutline = true;
    hit.castShadow = false;
    holder.add(hit);
    g.add(holder);
    knobs[k.id] = holder;
  }
  // USB port
  const usb = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.55, 0.3, 2, 0.12), matte(0x0e0b12));
  usb.position.set(L.usb.x, L.usb.y + yOff, zF + 0.05);
  g.add(usb);
  // round green power button (one of the two allowed green details)
  const pwr = new THREE.Mesh(roundedCylinder(0.78, 0.55, 0.22, 32), matte(0x4fa86a, { roughness: 0.45 }));
  pwr.rotation.x = Math.PI / 2;
  pwr.position.set(L.power.x, L.power.y + yOff, zF);
  g.add(pwr);
  // binding posts
  const posts = {};
  for (const p of L.posts) {
    const post = new THREE.Group();
    const collar = new THREE.Mesh(roundedCylinder(0.82, 0.8, 0.25, 32), matte(p.color, { roughness: 0.5 }));
    const nub = new THREE.Mesh(roundedCylinder(0.38, 1.25, 0.15, 20), matte(0x16121b));
    post.add(collar, nub);
    post.rotation.x = Math.PI / 2;
    post.position.set(p.x, p.y + yOff, zF);
    g.add(post);
    posts[p.id] = post;
  }

  shadows(g);
  face.castShadow = false;
  Object.values(knobs).forEach((h) => h.traverse((m) => { if (m.userData.noOutline) m.castShadow = false; }));
  g.userData.parts = { display, knobs, posts, W, H, D };
  return g;
}
function shiftLayout(L, inset) {
  // panel texture coordinates start at the faceplate edge (inset from the case)
  const s = (o) => ({ ...o, y: o.y - inset });
  return {
    display: s(L.display), knobs: L.knobs.map(s), usb: s(L.usb), power: s(L.power),
    posts: L.posts.map(s), brandY: L.brandY - inset,
  };
}

/* ---------------------------------------------------------------- */
export function buildMainBeaker() {
  const B = GEO.beaker;
  const g = tag(new THREE.Group(), 'beaker');
  const glassMesh = new THREE.Mesh(vesselGeometry({ ...B, cOut: 0.9, cIn: 0.55, segs: 96 }), glass());
  glassMesh.renderOrder = 10;
  g.add(glassMesh);

  // graduation marks every 100 mL, labels at 200..1000 mL, on the side facing the front
  const y0 = B.floor, y1 = levelY(1080);
  const marks = [];
  for (let ml = 100; ml <= 1000; ml += 100) {
    marks.push({ v: (levelY(ml) - y0) / (y1 - y0), len: ml % 200 === 0 ? 1 : 0.55, label: ml % 200 === 0 ? (ml === 1000 ? '1000 mL' : String(ml)) : '' });
  }
  const grad = new THREE.Mesh(
    bandGeometry(B.rOut + 0.012, y0, y1, 1.3, -0.25),
    new THREE.MeshBasicMaterial({ map: graduationTexture(marks, { w: 512, h: 1024, font: 40, x0: 0.18 }), transparent: true, depthWrite: false, side: THREE.FrontSide })
  );
  grad.renderOrder = 11;
  grad.layers.set(DECAL_LAYER);
  g.add(grad);

  // electrolyte: 500 mL of NaHCO3 solution. Height is a scale so later stages can change it.
  const rL = GEO.beakerRIn - 0.03;
  const liqGeo = new THREE.CylinderGeometry(rL, rL, 1, 96, 1, true);
  liqGeo.translate(0, 0.5, 0);
  const liq = new THREE.Mesh(liqGeo, liquid());
  liq.renderOrder = 2;
  const surf = new THREE.Mesh(new THREE.CircleGeometry(rL, 96), liquidSurface());
  surf.rotation.x = -Math.PI / 2;
  surf.renderOrder = 3;
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(rL - 0.4, 64), liquidSurface(0x8f7cc0, 0.12));
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = B.floor + 0.01;
  bottom.renderOrder = 1;
  const liquidGroup = new THREE.Group();
  liquidGroup.add(liq, surf, bottom);
  g.add(liquidGroup);
  function setLevel(ml) {
    const y = levelY(ml);
    liq.position.y = B.floor;
    liq.scale.y = y - B.floor;
    surf.position.y = y;
  }
  setLevel(GEO.startMl);

  g.add(blobShadow(B.rOut * 1.5, 0.6));
  g.userData.parts = { setLevel, liquid: liq, surface: surf, grad };
  return g;
}

/* ---------------------------------------------------------------- */
// Alligator clip: two metal jaws and a rubber boot. Its jaws grip at the local
// origin and the body points along +x; `tail` is where the lead leaves the boot.
export function buildClip(clipColor, part) {
  const clip = tag(new THREE.Group(), part);
  const metal = matte(COLORS.metal, { roughness: 0.4, metalness: 0.5 });
  const boot = matte(clipColor, { roughness: 0.6 });
  for (const s of [-1, 1]) {
    const jaw = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.18, 0.62, 2, 0.08), metal);
    jaw.position.set(0.25, s * 0.42, 0);
    jaw.rotation.z = s * -0.1;
    clip.add(jaw);
  }
  const bootMesh = new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.95, 0.85, 4, 0.36), boot);
  bootMesh.position.set(1.75, 0, 0);
  clip.add(bootMesh);
  clip.scale.setScalar(1.35);
  clip.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const tail = new THREE.Object3D();
  tail.position.set(2.75, 0, 0);
  clip.add(tail);
  return { clip, tail };
}

/* ---------------------------------------------------------------- */
// One electrode assembly: graphite rod, inverted collection tube over it, and the
// alligator clip on the rod's bottom end. Built in a local frame whose +Y runs up
// the rod from its bottom tip, then placed and tilted.
export function buildElectrode({ side, clipColor, clipYaw }) {
  const T = GEO.tube;
  const frame = new THREE.Group();
  const dir = new THREE.Vector3(side * Math.sin(GEO.rod.tilt), Math.cos(GEO.rod.tilt), -0.04).normalize();
  frame.position.set(side * GEO.spacingCm / 2, GEO.rodBaseY, 0.3);
  alignY(frame, dir);

  // rod
  const rod = tag(new THREE.Mesh(new THREE.CapsuleGeometry(GEO.rod.r, GEO.rod.len - 2 * GEO.rod.r, 8, 24), matte(COLORS.graphite, { roughness: 0.9 })), side < 0 ? 'cathode' : 'anode');
  rod.position.y = GEO.rod.len / 2;
  rod.castShadow = true;
  frame.add(rod);

  // inverted graduated tube: closed rounded top, open mouth near the beaker floor
  const tubeGroup = tag(new THREE.Group(), side < 0 ? 'tubeH2' : 'tubeO2');
  const len = T.topU - T.mouthU;
  const tube = new THREE.Mesh(
    vesselGeometry({ rOut: T.rOut, h: len, wall: T.wall, floor: T.wall, cOut: T.rOut - 0.01, cIn: GEO.tubeRIn - 0.01, lip: 1.25, segs: 40 }),
    glass({ min: 0.04, max: 0.7, power: 2.0 })
  );
  tube.rotation.x = Math.PI;      // closed end up
  tube.position.y = T.topU;
  tube.renderOrder = 6;
  tube.layers.set(DECAL_LAYER); // thin bright edges alias into streaks in the reflection
  tubeGroup.add(tube);

  // tube graduations: 0 at the closed top, every 0.5 mL, numbered each mL
  const innerTop = T.topU - T.wall;
  const mlPerCm = Math.PI * GEO.tubeRIn ** 2;
  const gy0 = T.mouthU + 1.2, gy1 = innerTop - 0.35;
  const marks = [];
  for (let ml = 0.5; ml <= 12; ml += 0.5) {
    const y = innerTop - 0.35 - ml / mlPerCm;
    if (y < gy0) break;
    marks.push({ v: (y - gy0) / (gy1 - gy0), len: ml % 1 === 0 ? 1 : 0.5, label: ml % 2 === 0 ? String(ml) : '' });
  }
  const grad = new THREE.Mesh(
    bandGeometry(T.rOut + 0.006, gy0, gy1, 1.1, 0),
    new THREE.MeshBasicMaterial({ map: graduationTexture(marks, { w: 128, h: 1024, font: 30, x0: 0.05, color: 'rgba(236,230,245,0.8)' }), transparent: true, depthWrite: false })
  );
  grad.renderOrder = 7;
  grad.layers.set(DECAL_LAYER);
  tubeGroup.add(grad);

  // liquid held up inside the tube (starts completely full)
  const rL = GEO.tubeRIn - 0.02;
  const colGeo = new THREE.CylinderGeometry(rL, rL, 1, 32, 1, true);
  colGeo.translate(0, 0.5, 0);
  const column = new THREE.Mesh(colGeo, liquid({ min: 0.22, max: 0.55 }));
  column.renderOrder = 4;
  const colTop = new THREE.Mesh(new THREE.CircleGeometry(rL, 32), liquidSurface(0xd9cdea, 0.5));
  colTop.rotation.x = -Math.PI / 2;
  colTop.renderOrder = 5;
  tubeGroup.add(column, colTop);
  const colBottom = T.mouthU + 0.05, colFull = innerTop - 0.25;
  const gas = gasPocket(rL - 0.01, colFull);
  tubeGroup.add(gas.group);
  let liquidTop = colFull;
  function setGas(cm) {          // gas column length at the top, cm along the tube
    const top = Math.max(colBottom + 0.1, colFull - cm);
    column.position.y = colBottom;
    column.scale.y = top - colBottom;
    colTop.position.y = top;
    gas.set(top);
    liquidTop = top;
  }
  setGas(0);
  // Gas volume as the graduations read it: V mL puts the meniscus on the V mark.
  // The 0 mark sits 0.1 cm below the full level (the dome), so ease into it.
  const zeroY = innerTop - 0.35;
  const gasTopY = (ml) => zeroY - Math.max(0, ml) / mlPerCm;
  function setGasMl(ml) {
    ml = Math.max(0, ml);
    setGas(ml / mlPerCm + 0.1 * Math.min(1, ml / 0.15));
  }

  // faint dashed ring: where the gas would reach at 100% Faradaic efficiency
  const ghost = new THREE.Mesh(
    new THREE.CylinderGeometry(T.rOut + 0.045, T.rOut + 0.045, 0.075, 48, 1, true),
    new THREE.MeshBasicMaterial({ map: dashTexture(), transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide })
  );
  ghost.renderOrder = 9;
  ghost.layers.set(DECAL_LAYER);
  ghost.visible = false;
  tubeGroup.add(ghost);
  function showGhost(ml) {
    ghost.visible = ml != null;
    if (ml != null) ghost.position.y = gasTopY(ml);
  }
  frame.add(tubeGroup);

  // alligator clip on the rod's bottom end, body pointing toward where its lead comes in
  const { clip, tail } = buildClip(clipColor, 'clips');
  clip.position.y = 0.85;
  clip.rotation.y = clipYaw;
  frame.add(clip);

  // move the rod bottom to x (cm) and lean it by tilt (radians from vertical)
  function place(x, tilt) {
    frame.position.x = x;
    dir.set(side * Math.sin(tilt), Math.cos(tilt), -0.04).normalize();
    alignY(frame, dir);
    frame.userData.tilt = tilt;
  }
  frame.userData.tilt = GEO.rod.tilt;

  frame.userData.parts = {
    rod, tubeGroup, clip, tail, dir, place, setGas, setGasMl, gasTopY, showGhost, mlPerCm, side,
    liquidTop: () => liquidTop,  // where rising bubbles reach the trapped gas, along the tube
  };
  return frame;
}

/* ---------------------------------------------------------------- */
export function buildLead(points, color, part = 'leads') {
  const { geometry, curve } = cableGeometry(points, 0.23, 260);
  const mesh = tag(new THREE.Mesh(geometry, matte(color, { roughness: 0.78 })), part);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.curve = curve;
  return mesh;
}

/* ---------------------------------------------------------------- */
export function buildSmallBeaker() {
  const B = { rOut: 3.1, wall: 0.3, floor: 0.36, h: 7.8 };
  const g = tag(new THREE.Group(), 'waterBeaker');
  const gl = new THREE.Mesh(vesselGeometry({ ...B, cOut: 0.6, cIn: 0.4, segs: 72 }), glass());
  gl.renderOrder = 10;
  g.add(gl);

  // The water stays flat when the beaker tips to pour: a full-height wall cut
  // off at the surface height, and a surface disc (stretched into the ellipse a
  // flat plane makes across a tilted cylinder) cut off at the floor and rim.
  const rL = B.rOut - B.wall - 0.03, y0 = B.floor, y1 = B.h - 0.06;
  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);      // keeps y below the surface
  const floorPl = new THREE.Plane(), rimPl = new THREE.Plane();
  const wallMat = liquid({ color: COLORS.water, min: 0.07, max: 0.3, emissive: 0x2a2240 });
  wallMat.clippingPlanes = [cut];
  const wallGeo = new THREE.CylinderGeometry(rL, rL, y1 - y0, 64, 1, true);
  wallGeo.translate(0, (y0 + y1) / 2, 0);
  const water = new THREE.Mesh(wallGeo, wallMat);
  water.renderOrder = 2;
  const surfMat = liquidSurface(0xddd3f0, 0.38);
  surfMat.clippingPlanes = [floorPl, rimPl];
  const surf = new THREE.Mesh(new THREE.CircleGeometry(rL, 64), surfMat);
  surf.renderOrder = 3;
  // OutlinePass ignores clipping planes, so the stretched surface would draw
  // a long ellipse outline; the glass outline is enough.
  water.userData.noOutline = surf.userData.noOutline = true;
  g.add(water, surf);
  const area = Math.PI * rL * rL;
  const tiltFor = makeTiltForVolume(rL, y0, y1);

  const O = new THREE.Vector3(), axis = new THREE.Vector3(), qW = new THREE.Quaternion();
  const qFlat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const ctr = new THREE.Vector3();
  let ml = 150;
  // Call after moving or tipping the beaker (rotation about world z only).
  function updateWater() {
    g.updateMatrixWorld(true);
    g.getWorldPosition(O);
    g.getWorldQuaternion(qW);
    axis.set(0, 1, 0).applyQuaternion(qW);
    const th = Math.atan2(-axis.x, axis.y);          // tip toward -x is positive
    const empty = ml < 0.05;
    water.visible = surf.visible = !empty;
    if (empty) return;
    const w = surfaceFor(ml, th, rL, y0, y1);         // height above the origin
    cut.constant = O.y + w;
    // floor and rim planes, so the surface stays inside the glass
    floorPl.normal.copy(axis); floorPl.constant = -(axis.dot(O) + y0);
    rimPl.normal.copy(axis).negate(); rimPl.constant = axis.dot(O) + y1;
    // surface: flat in the world, centred where the axis crosses it
    const c = Math.cos(th);
    const along = Math.abs(c) > 0.04 ? w / c : (y0 + y1) / 2;
    ctr.copy(O).addScaledVector(axis, along);
    ctr.y = O.y + w;
    g.worldToLocal(surf.position.copy(ctr));
    surf.quaternion.copy(qW).invert().multiply(qFlat);
    surf.scale.set(1 / Math.max(Math.abs(c), 0.04), 1, 1);
  }
  function setMl(v) { ml = Math.max(0, v); updateWater(); }
  // the outside edge of the rim on the pouring side, in local coordinates
  const lip = new THREE.Vector3(-B.rOut, B.h, 0);

  // small marks
  const marks = [];
  for (let m = 50; m <= 200; m += 50) marks.push({ v: (m / area) / (B.h - B.floor - 0.8), len: m % 100 === 0 ? 1 : 0.55, label: m % 100 === 0 ? String(m) : '' });
  const grad = new THREE.Mesh(
    bandGeometry(B.rOut + 0.01, B.floor, B.h - 0.8, 1.2, -0.3),
    new THREE.MeshBasicMaterial({ map: graduationTexture(marks, { w: 256, h: 512, font: 34, x0: 0.15 }), transparent: true, depthWrite: false })
  );
  grad.renderOrder = 11;
  grad.layers.set(DECAL_LAYER);
  g.add(grad);
  const shadow = blobShadow(B.rOut * 1.55, 0.55);
  g.add(shadow);
  g.userData.parts = {
    setMl, updateWater, area, B, lip, tiltFor, shadow,
    get ml() { return ml; },
    capacity: area * (y1 - y0),
  };
  return g;
}

/* ---------------------------------------------------------------- */
export function buildBag(height) {
  const g = tag(new THREE.Group(), 'bag');
  const W = 6.2, D = 3.8, H = height - 1.5;
  const geo = new RoundedBoxGeometry(W, H, D, 8, 0.95);
  // puff the middle and pinch the top so it reads as a soft pouch
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) + H / 2) / H;
    const pinch = 1 - 0.62 * THREE.MathUtils.smoothstep(t, 0.62, 1.0);
    const puff = 1 + 0.07 * Math.sin(Math.PI * Math.min(1, t * 1.1));
    p.setZ(i, p.getZ(i) * pinch * puff);
    p.setX(i, p.getX(i) * (1 + 0.04 * Math.sin(Math.PI * t)));
  }
  geo.computeVertexNormals();
  const bagMat = matte(COLORS.bag, { roughness: 0.8 });
  const body = new THREE.Mesh(geo, bagMat);
  body.position.y = H / 2;
  g.add(body);

  // crimped top seal
  const s = new THREE.Shape();
  const sw = W * 0.92, sh = 1.7, teeth = 8;
  s.moveTo(-sw / 2, 0);
  s.lineTo(sw / 2, 0);
  s.lineTo(sw / 2, sh * 0.7);
  for (let i = teeth; i >= 0; i--) {
    const x = -sw / 2 + (sw * i) / teeth;
    s.lineTo(x, i % 2 === 0 ? sh * 0.7 : sh);
  }
  s.closePath();
  const crimp = new THREE.Mesh(
    new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 3 }),
    matte(0xd9cdea, { roughness: 0.8 })
  );
  crimp.position.set(0, H - 0.45, -0.18);
  g.add(crimp);

  // label
  const label = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 3.5), new THREE.MeshStandardMaterial({ map: bagLabelTexture(), transparent: true, roughness: 0.75 }));
  label.position.set(0, H * 0.42, D / 2 * 1.06 + 0.03);
  g.add(label);

  // scoop with a little mound of powder, lying in front
  const scoop = new THREE.Group();
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.95, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), matte(0xc5b5e0, { side: THREE.DoubleSide, roughness: 0.6 }));
  bowl.scale.y = 0.55;
  bowl.position.y = 0.55;
  const powder = new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 12), matte(0xf4f0f8, { roughness: 1 }));
  powder.scale.set(1, 0.32, 1);
  powder.position.y = 0.5;
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 4.2, 4, 12), matte(0xc5b5e0, { roughness: 0.6 }));
  handle.rotation.z = Math.PI / 2 + 0.12;
  handle.position.set(3.0, 0.5, 0);
  scoop.add(bowl, powder, handle);
  scoop.position.set(-1.8, 0, 4.4);
  scoop.rotation.y = 0.5;
  g.add(scoop);

  shadows(g);
  label.castShadow = false;
  g.userData.parts = { body, scoop, label };
  return g;
}

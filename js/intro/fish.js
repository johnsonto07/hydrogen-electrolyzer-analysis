// Reef life for the opening shot: a school of small orange anthias that parts
// around the pointer (or a tap, or the diving camera) and regroups, a few blue
// tangs and striped butterflyfish on lazy paths, faint far-off schools, and a
// blacktip shark gliding across the open water. Fish bodies wag in the vertex
// shader (gl.js REEF_VERT, FISH); the shark's whole body swims (SHARK).
import * as THREE from 'three';
import { reefMaterial, displace, weight, paint, merge, rng, clamp01 } from './gl.js';

/* ---------------- fish ---------------- */
// one fish, 1 unit long, facing +x; UVs are a side projection for the texture
function fishGeometry({ h = 0.44, w = 0.15, tail = 1, dorsal = 0.12 } = {}) {
  const body = new THREE.SphereGeometry(0.5, 16, 10);
  displace(body, (p) => {
    const t = p.x + 0.5;                         // 0 tail end .. 1 nose
    const k = 0.4 + 0.6 * Math.min(1, t / 0.55);
    p.y *= 2 * h * k * (p.y > 0 ? 1.04 : 0.94);
    p.z *= 2 * w * k;
    p.x *= 0.92;
  });
  const parts = [body];
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.38, 0.04);
  tailShape.lineTo(-0.7, 0.26 * tail);
  tailShape.quadraticCurveTo(-0.6, 0, -0.7, -0.26 * tail);
  tailShape.lineTo(-0.38, -0.04);
  parts.push(new THREE.ShapeGeometry(tailShape, 4));
  if (dorsal) {
    const d = new THREE.Shape();
    d.moveTo(0.18, h * 0.82);
    d.quadraticCurveTo(-0.05, h * 0.82 + dorsal * 1.6, -0.32, h * 0.45);
    d.lineTo(-0.3, h * 0.3);
    d.lineTo(0.18, h * 0.6);
    parts.push(new THREE.ShapeGeometry(d, 4));
    const a = new THREE.Shape();
    a.moveTo(0.02, -h * 0.7);
    a.quadraticCurveTo(-0.15, -h * 0.7 - dorsal * 1.1, -0.32, -h * 0.4);
    a.lineTo(-0.28, -h * 0.25);
    parts.push(new THREE.ShapeGeometry(a, 4));
  }
  for (const g of parts.slice(1)) { if (!g.attributes.normal) g.computeVertexNormals(); }
  const geo = merge(parts.map((g) => { const n = g.index ? g.toNonIndexed() : g; if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n; }));
  // side-projected UVs (u: tail tip 0 .. nose 1, v: bottom 0 .. top 1)
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 0.72) / 1.22, (pos.getY(i) + 0.42) / 0.84);
  weight(geo, 'wag', (p) => clamp01((0.18 - p.x) / 0.88));
  geo.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(pos.count), 1));
  return geo;
}

function fishTexture(draw) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const X = (u) => u * 256, Y = (v) => (1 - v) * 128;
  draw(g, X, Y);
  // eye
  g.fillStyle = '#fff'; g.beginPath(); g.arc(X(0.86), Y(0.56), 7, 0, 7); g.fill();
  g.fillStyle = '#10121e'; g.beginPath(); g.arc(X(0.865), Y(0.56), 4.6, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const TEX = {
  anthias: () => fishTexture((g, X, Y) => {
    const grd = g.createLinearGradient(0, 0, 0, 128);
    grd.addColorStop(0, '#ff7a1a'); grd.addColorStop(0.55, '#ffa23a'); grd.addColorStop(1, '#ffe07a');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 128);
    g.fillStyle = 'rgba(255,90,140,0.45)'; g.fillRect(X(0.55), Y(0.62), X(0.3), 10);
    g.fillStyle = '#ffc23a'; g.fillRect(0, 0, X(0.2), 128);
  }),
  tang: () => fishTexture((g, X, Y) => {
    g.fillStyle = '#2550ff'; g.fillRect(0, 0, 256, 128);
    const grd = g.createLinearGradient(0, 0, 0, 128);
    grd.addColorStop(0, 'rgba(80,140,255,0.0)'); grd.addColorStop(1, 'rgba(120,170,255,0.6)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#0b0f2a';
    g.beginPath();
    g.moveTo(X(0.9), Y(0.62)); g.quadraticCurveTo(X(0.6), Y(0.98), X(0.26), Y(0.6));
    g.quadraticCurveTo(X(0.45), Y(0.72), X(0.6), Y(0.6)); g.quadraticCurveTo(X(0.72), Y(0.5), X(0.9), Y(0.55));
    g.fill();
    g.fillRect(0, Y(0.97), 256, 6); g.fillRect(0, Y(0.08), 256, 6);
    g.fillStyle = '#ffd21a'; g.fillRect(0, 0, X(0.22), 128);
    g.fillStyle = '#0b0f2a'; g.fillRect(X(0.22), 0, 3, 128);
  }),
  butterfly: () => fishTexture((g, X, Y) => {
    const grd = g.createLinearGradient(0, 0, 256, 0);
    grd.addColorStop(0, '#ffd21a'); grd.addColorStop(0.3, '#fff2b0'); grd.addColorStop(1, '#fffbf0');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#121320';
    for (const u of [0.83, 0.6, 0.38]) g.fillRect(X(u) - 9, 0, 18, 128);
    g.fillStyle = '#ffcf10'; g.fillRect(0, 0, X(0.2), 128); g.fillRect(0, 0, 256, 10); g.fillRect(0, 118, 256, 10);
    g.fillStyle = '#121320'; g.fillRect(X(0.12), 0, 6, 128);
  }),
  far: () => fishTexture((g) => { g.fillStyle = '#28418a'; g.fillRect(0, 0, 256, 128); }),
};

function fishMaterial(shared, tex, { amp = 0.06, speed = 9, caustic = 0.45, emissive = 0.16 } = {}) {
  return reefMaterial(shared, {
    map: tex, vertexColors: false, side: THREE.DoubleSide, caustic, emissive,
    defines: { FISH: '' }, extra: { uWagAmp: { value: amp }, uWagSpeed: { value: speed } },
  });
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
// rotation that turns the fish's +x along `dir`, staying upright
function faceAlong(dir, q) {
  _x.copy(dir).normalize();
  _z.crossVectors(_x, UP);
  if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1);
  _z.normalize();
  _y.crossVectors(_z, _x);
  _m.makeBasis(_x, _y, _z);
  return q.setFromRotationMatrix(_m);
}

// the school: fish hold places in a long band that follows a slow loop; a
// point to avoid (the pointer, a tap, the camera) pushes them aside and the
// spring pulls them back into place
export function createSchool({ shared, count = 90 }) {
  const rand = rng(99);
  const geo = fishGeometry({ h: 0.46, w: 0.14 });
  const mat = fishMaterial(shared, TEX.anthias(), { amp: 0.07, speed: 13 });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  const pos = [], vel = [], off = [], size = [], dir = [];
  for (let i = 0; i < count; i++) {
    // along the band (-1..1), across, up
    const a = (rand() * 2 - 1), b = (rand() + rand() + rand() - 1.5) * 0.9, c = (rand() + rand() - 1) * 0.8;
    off.push(new THREE.Vector3(a * 4.2, c * 0.9 + a * 1.1, b * 1.1 * (1 + 0.4 * (1 - Math.abs(a)))));
    pos.push(new THREE.Vector3());
    vel.push(new THREE.Vector3());
    dir.push(new THREE.Vector3(-1, 0, 0));
    size.push(0.22 + rand() * 0.1);
  }
  const center = new THREE.Vector3(), tangent = new THREE.Vector3(), tmp = new THREE.Vector3(), target = new THREE.Vector3();
  const side = new THREE.Vector3();
  function path(t, out, tan) {
    const w = 0.075, a = t * w + 1.9;
    out.set(5.2 + Math.cos(a) * 2.8, 4.4 + Math.sin(a * 2) * 0.6, 1.2 + Math.sin(a) * 2.6);
    tan.set(-Math.sin(a) * 2.8, Math.cos(a * 2) * 1.2, Math.cos(a) * 2.6).normalize();
  }
  function slot(i, t, out) {
    side.crossVectors(tangent, UP).normalize();
    const o = off[i];
    out.copy(center).addScaledVector(tangent, o.x).addScaledVector(side, o.z);
    out.y += o.y + Math.sin(t * 0.9 + i) * 0.12;
    return out;
  }
  let placed = false;
  function update(dt, t, { pointer, repel } = {}) {
    path(t, center, tangent);
    if (!placed) { placed = true; for (let i = 0; i < count; i++) { slot(i, t, pos[i]); dir[i].copy(tangent); } }
    const h = Math.min(dt, 1 / 30);
    for (let i = 0; i < count; i++) {
      slot(i, t, target);
      const v = vel[i], p = pos[i];
      // spring toward the slot, damped
      tmp.subVectors(target, p);
      v.addScaledVector(tmp, 2.6 * h).multiplyScalar(1 - 2.2 * h);
      for (const r of [pointer, ...(repel || [])]) {
        if (!r || !r.active) continue;
        tmp.subVectors(p, r.p);
        const d = tmp.length(), R = r.r || 2.4;
        if (d < R && d > 1e-4) v.addScaledVector(tmp, ((1 - d / R) ** 2) * (r.k || 26) * h / d);
      }
      p.addScaledVector(v, h);
      // the body turns toward where it's going; it always swims forward along the loop too
      tmp.copy(tangent).multiplyScalar(0.9).add(v);
      dir[i].lerp(tmp, 1 - Math.exp(-h * 5)).normalize();
      faceAlong(dir[i], _q);
      _s.setScalar(size[i]);
      mesh.setMatrixAt(i, _m.compose(p, _q, _s));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { object: mesh, update, center };
}

// tangs and butterflyfish on lazy figure-eight paths, plus far-off schools
export function createLoners({ shared, low }) {
  const group = new THREE.Group();
  const species = [
    { tex: TEX.tang(), geo: fishGeometry({ h: 0.56, w: 0.14, dorsal: 0.1 }), list: [
      { c: [-4.2, 1.2, 7.0], r: [2.4, 0.3, 1.2], w: 0.16, ph: 0.4, s: 1.0 },
      { c: [5.6, 1.7, 7.2], r: [2.2, 0.3, 1.2], w: 0.14, ph: 2.6, s: 1.1 },
      { c: [1.6, 2.4, -4.5], r: [2.0, 0.3, 1.5], w: 0.2, ph: 1.2, s: 0.75 },
    ] },
    { tex: TEX.butterfly(), geo: fishGeometry({ h: 0.66, w: 0.12, dorsal: 0.14 }), list: [
      { c: [-7.6, 3.0, 3.6], r: [1.4, 0.3, 1.0], w: 0.2, ph: 0.0, s: 0.85 },
      { c: [-4.4, 1.4, 8.6], r: [1.2, 0.25, 0.8], w: 0.22, ph: 1.8, s: 0.8 },
      { c: [7.4, 3.6, 4.2], r: [1.3, 0.3, 0.9], w: 0.18, ph: 3.1, s: 0.85 },
      { c: [4.8, 1.0, 9.6], r: [1.1, 0.2, 0.7], w: 0.21, ph: 4.4, s: 0.75 },
    ] },
  ];
  const all = [];
  for (const sp of species) {
    const mesh = new THREE.InstancedMesh(sp.geo, fishMaterial(shared, sp.tex, { amp: 0.05, speed: 7 }), sp.list.length);
    mesh.frustumCulled = false;
    group.add(mesh);
    sp.list.forEach((f, i) => all.push({ ...f, mesh, i, off: new THREE.Vector3(), offV: new THREE.Vector3(), dir: new THREE.Vector3(1, 0, 0) }));
  }
  // far schools: tiny dark fish drifting in the haze
  const farN = low ? 40 : 90;
  const far = new THREE.InstancedMesh(fishGeometry({ dorsal: 0 }), fishMaterial(shared, TEX.far(), { amp: 0.06, speed: 12, caustic: 0, emissive: 0.05 }), farN);
  far.frustumCulled = false;
  group.add(far);
  const rand = rng(5);
  const farOff = Array.from({ length: farN }, (_, i) => ({ k: i % 3, o: new THREE.Vector3((rand() - 0.5) * 7, (rand() - 0.5) * 2.2, (rand() - 0.5) * 4), s: 0.3 + rand() * 0.2 }));
  const farC = [[-12, 7.5, -24], [10, 6, -34], [-3, 9.5, -48]];

  const p = new THREE.Vector3(), v = new THREE.Vector3(), tmp = new THREE.Vector3();
  function update(dt, t, { pointer, repel } = {}) {
    const h = Math.min(dt, 1 / 30);
    for (const f of all) {
      const a = t * f.w + f.ph;
      p.set(f.c[0] + Math.sin(a) * f.r[0], f.c[1] + Math.sin(a * 2) * f.r[1], f.c[2] + Math.sin(a + 1.4) * f.r[2]);
      v.set(Math.cos(a) * f.r[0], 2 * Math.cos(a * 2) * f.r[1], Math.cos(a + 1.4) * f.r[2]);
      // pushed off course by the pointer, drifting back
      f.offV.addScaledVector(f.off, -3 * h).multiplyScalar(1 - 2.5 * h);
      for (const r of [pointer, ...(repel || [])]) {
        if (!r || !r.active) continue;
        tmp.subVectors(p, r.p).add(f.off);
        const d = tmp.length(), R = (r.r || 2.4) * 1.2;
        if (d < R && d > 1e-4) f.offV.addScaledVector(tmp, ((1 - d / R) ** 2) * (r.k || 26) * 0.8 * h / d);
      }
      f.off.addScaledVector(f.offV, h);
      p.add(f.off);
      f.dir.lerp(tmp.copy(v).add(f.offV), 1 - Math.exp(-h * 4)).normalize();
      faceAlong(f.dir, _q);
      _s.setScalar(f.s);
      f.mesh.setMatrixAt(f.i, _m.compose(p, _q, _s));
    }
    for (const sp of group.children) sp.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < farN; i++) {
      const f = farOff[i], c = farC[f.k];
      const a = t * 0.05 + f.k * 2;
      p.set(c[0] + Math.sin(a) * 6 + f.o.x, c[1] + f.o.y + Math.sin(t * 0.7 + i) * 0.1, c[2] + Math.cos(a) * 3 + f.o.z);
      v.set(Math.cos(a) * 6, 0, -Math.sin(a) * 3);
      faceAlong(v, _q);
      _s.setScalar(f.s);
      far.setMatrixAt(i, _m.compose(p, _q, _s));
    }
  }
  return { object: group, update };
}

/* ---------------- shark ---------------- */
function sharkGeometry() {
  const S = 56, M = 22;
  const radius = (t) => 0.08 * Math.pow(t, 0.8) * Math.pow(1 - t, 0.7) / 0.3546;  // peak 0.08 a little ahead of the middle, slim tail stalk, pointed snout
  const pos = [], bodyX = [];
  for (let i = 0; i <= S; i++) {
    const t = i / S;                     // 0 tail .. 1 nose
    const x = (t - 0.5);
    const r = Math.max(0.0015, radius(t));
    const droop = t > 0.8 ? -(t - 0.8) * 0.06 : 0;
    for (let j = 0; j <= M; j++) {
      const th = (j / M) * Math.PI * 2;
      let y = Math.cos(th) * r * 1.08, z = Math.sin(th) * r * 0.92;
      if (y < 0) y *= 0.82;
      pos.push(x, y + droop, z);
      bodyX.push(x);
    }
  }
  const idx = [];
  for (let i = 0; i < S; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + M + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  let body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setIndex(idx);
  body.computeVertexNormals();
  body = body.toNonIndexed();
  const top = new THREE.Color(0x46688c), mid = new THREE.Color(0x86a0bc), belly = new THREE.Color(0xf2f6fc);
  paint(body, (p, n, c) => {
    const k = THREE.MathUtils.smoothstep(n.y, -0.35, 0.05);
    c.copy(belly).lerp(mid, k).lerp(top, THREE.MathUtils.smoothstep(n.y, 0.2, 0.9) * 0.8);
  });
  const parts = [body];

  // fins: flat shapes, grey with black tips (blacktip)
  const finColor = new THREE.Color(0x6d8aa8), black = new THREE.Color(0x0e1218);
  function fin(points, place, tipFrom = 0.68, k = 1.45) {
    points = points.map(([x, y]) => [x * k, y * k]);
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ShapeGeometry(shape, 6).toNonIndexed();
    g.computeVertexNormals();
    const reach = Math.max(...points.map(([x, y]) => Math.hypot(x, y)));
    paint(g, (p, n, c) => c.copy(finColor).lerp(black, THREE.MathUtils.smoothstep(Math.hypot(p.x, p.y) / reach, tipFrom, 0.95)));
    g.applyMatrix4(place);
    parts.push(g);
  }
  const M4 = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
  // first dorsal: a swept triangle with a hollow trailing edge
  fin([[0.12, 0], [0.03, 0.05], [-0.06, 0.15], [-0.075, 0.14], [-0.04, 0.06], [-0.09, 0.01], [-0.06, 0]], M4(0.05, 0.07, 0));
  // pectorals: long, swept back and down
  for (const s of [-1, 1]) fin([[0.05, 0], [-0.04, 0.03], [-0.2, 0.17], [-0.215, 0.165], [-0.09, 0.01], [-0.02, -0.02]], M4(0.19, -0.04, s * 0.06, s * 1.98, 0, -0.25), 0.72);
  // second dorsal, anal, pelvic
  fin([[0.03, 0], [-0.015, 0.04], [-0.03, 0.035], [-0.02, 0]], M4(-0.25, 0.034, 0));
  fin([[0.03, 0], [-0.015, -0.035], [-0.03, -0.03], [-0.02, 0]], M4(-0.27, -0.028, 0));
  for (const s of [-1, 1]) fin([[0.03, 0], [-0.02, -0.04], [-0.035, -0.035], [-0.01, 0]], M4(-0.1, -0.06, s * 0.03, -s * 0.6, 0, 0));
  // tail: heterocercal, the upper lobe longer
  fin([[0.03, 0.012], [-0.09, 0.2], [-0.11, 0.195], [-0.06, 0.07], [-0.055, 0.0], [-0.09, -0.12], [-0.075, -0.125], [0.03, -0.012]], M4(-0.49, 0.004, 0), 0.68, 1.3);
  const geo = merge(parts.map((g) => { if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }));
  weight(geo, 'bodyX', (p) => p.x);
  geo.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));
  return geo;
}

export function createShark({ shared }) {
  const geo = sharkGeometry();
  const mat = reefMaterial(shared, { side: THREE.DoubleSide, caustic: 1.5, emissive: 0.06, defines: { SHARK: '' }, extra: { uSwim: { value: 0 } } });
  const body = new THREE.Mesh(geo, mat);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0a0c12 });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 10, 8), eyeMat);
    eye.position.set(0.405, 0.022, s * 0.047);
    body.add(eye);
  }
  const object = new THREE.Group();
  object.add(body);
  object.scale.setScalar(12);
  // glides right to left across the top, then comes round again from off screen right
  const SPEED = 0.9, START = 8.5, FROM = 42, TO = -36;
  function update(dt, t) {
    const x = FROM - ((t * SPEED + (FROM - START)) % (FROM - TO));
    object.position.set(x, 9.7 + Math.sin(t * 0.22) * 0.35, -3.8 + Math.sin(t * 0.09) * 1.1);
    object.rotation.set(Math.sin(t * 0.3) * 0.03, Math.PI + 0.1 + Math.sin(t * 0.11) * 0.06, Math.sin(t * 0.22 + 1) * 0.035);
    mat.uniforms.uSwim.value = t * 2.1;
  }
  return { object, update };
}

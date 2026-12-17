// The opening shot: a sunlit coral reef seen from just above the sand. Built
// from code (no models or images): a sky dome and a rippling surface overhead,
// a sand channel with moving caustics, rock banks covered in branching coral,
// tube sponges, table corals, sea fans, anemones and sea grass, drifting
// specks, a school of reef fish, a few single fish and a gliding blacktip shark
// (fish.js). Everything shares one set of uniforms (time, fog, haze).
import * as THREE from 'three';
import { REEF_UNIFORMS, reefMaterial, merge, paint, weight, displace, noise3, rng, dotTexture, disposeTree, GLSL_CAUSTIC } from './gl.js';
import { createSchool, createLoners, createShark } from './fish.js';

const C = (hex) => new THREE.Color(hex);

/* ---------------- geometry builders ---------------- */
function withSway(geo) {
  if (!geo.attributes.sway) geo.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));
  return geo;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);

// a tapered tube along `dir` from `a`, with a round cap
function segment(a, dir, len, r0, r1, tip = true, radial = 6) {
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1, true);
  g.translate(0, len / 2, 0);
  _q.setFromUnitVectors(_up, dir);
  g.applyMatrix4(_m.compose(a, _q, new THREE.Vector3(1, 1, 1)));
  if (!tip) return [g];
  const cap = new THREE.SphereGeometry(r1, radial, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.applyMatrix4(_m.compose(a.clone().addScaledVector(dir, len), _q, new THREE.Vector3(1, 1, 1)));
  return [g, cap];
}

function branchingCoral(rand, { trunks = 5, depth = 2, len = 0.95, r = 0.24, base = 0xff5422, tip = 0xffc49a, spread = 0.8 } = {}) {
  const parts = [];
  let maxY = 0;
  const grow = (p, dir, l, rad, d) => {
    parts.push(...segment(p, dir, l, rad, rad * 0.78, d <= 0));
    const end = p.clone().addScaledVector(dir, l);
    maxY = Math.max(maxY, end.y + rad);
    if (d <= 0) return;
    const kids = rand() < 0.35 ? 3 : 2;
    for (let k = 0; k < kids; k++) {
      const a = (k / kids) * Math.PI * 2 + rand() * 1.5;
      const tilt = 0.35 + rand() * 0.45;
      const nd = dir.clone().applyAxisAngle(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), tilt);
      nd.y += 0.45; nd.normalize();
      grow(end, nd, l * (0.68 + rand() * 0.18), rad * 0.74, d - 1);
    }
  };
  for (let i = 0; i < trunks; i++) {
    const a = (i / trunks) * Math.PI * 2 + rand();
    const dir = new THREE.Vector3(Math.cos(a) * spread * rand(), 1, Math.sin(a) * spread * rand()).normalize();
    grow(new THREE.Vector3(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15), dir, len * (0.8 + rand() * 0.4), r, depth);
  }
  const geo = merge(parts);
  const cb = C(base), ct = C(tip);
  paint(geo, (p, n, c) => c.copy(cb).lerp(ct, Math.pow(Math.min(1, Math.max(0, p.y / maxY)), 1.3)));
  weight(geo, 'sway', (p) => 0.035 * Math.pow(Math.max(0, p.y / maxY), 2));
  return geo;
}

function tubeSponges(rand, { n = 5, color = 0x7d3df0, light = 0xc8a0ff, inner = 0x251050 } = {}) {
  const parts = [];
  for (let i = 0; i < n; i++) {
    const r = 0.22 + rand() * 0.16, h = 1.0 + rand() * 1.7;
    const a = rand() * Math.PI * 2, d = i === 0 ? 0 : 0.3 + rand() * 0.45;
    const pos = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d);
    const lean = new THREE.Vector3(Math.cos(a) * 0.18 * d, 1, Math.sin(a) * 0.18 * d).normalize();
    _q.setFromUnitVectors(_up, lean);
    _m.compose(pos, _q, new THREE.Vector3(1, 1, 1));
    const out = new THREE.CylinderGeometry(r, r * 1.12, h, 16, 3, true); out.translate(0, h / 2, 0);
    const inn = new THREE.CylinderGeometry(r * 0.78, r * 0.82, h * 0.97, 16, 1, true); inn.translate(0, h / 2, 0);
    inn.scale(-1, 1, 1);  // faces inward
    const rim = new THREE.TorusGeometry(r * 0.89, r * 0.13, 6, 16); rim.rotateX(Math.PI / 2); rim.translate(0, h, 0);
    const lip = h;
    paint(out, (p, nn, c) => c.copy(C(color)).lerp(C(light), Math.pow(p.y / lip, 2) * 0.55));
    paint(inn, (p, nn, c) => c.copy(C(inner)).lerp(C(color), 0.25 * Math.pow(p.y / lip, 6)));
    paint(rim, (p, nn, c) => c.copy(C(light)));
    for (const g of [out, inn, rim]) { g.applyMatrix4(_m); parts.push(g); }
  }
  const geo = merge(parts);
  return geo;
}

function tableCoral(rand, { tiers = 3, color = 0xc48fd8, under = 0x4a2f80, r = 1.6 } = {}) {
  const parts = [];
  const stem = new THREE.CylinderGeometry(0.16, 0.3, 1, 8, 1, true); stem.translate(0, 0.5, 0);
  paint(stem, (p, n, c) => c.copy(C(under)));
  parts.push(stem);
  let y = 0.6;
  for (let i = 0; i < tiers; i++) {
    const rr = r * (1 - i * 0.22) * (0.85 + rand() * 0.3);
    const plate = new THREE.SphereGeometry(1, 28, 8);
    displace(plate, (p) => {
      const ang = Math.atan2(p.z, p.x);
      const edge = Math.sqrt(p.x * p.x + p.z * p.z);
      p.x *= rr; p.z *= rr;
      p.y = p.y * 0.13 * rr + Math.sin(ang * 7 + i) * 0.06 * rr * edge * edge + edge * edge * 0.12 * rr;
    });
    paint(plate, (p, n, c) => c.copy(C(under)).lerp(C(color), Math.min(1, Math.max(0, n.y * 0.8 + 0.45))));
    plate.translate((rand() - 0.5) * 0.5 * i, y, (rand() - 0.5) * 0.5 * i);
    parts.push(plate);
    y += 0.42 + rand() * 0.25;
  }
  return merge(parts);
}

function boulder(rand, { color = 0x5a48c8, light = 0x9a8cf0, ridges = true } = {}) {
  const geo = new THREE.SphereGeometry(1, 40, 24);
  const s = rand() * 100;
  displace(geo, (p) => {
    const k = 1 + 0.12 * (noise3(p.x * 2 + s, p.y * 2, p.z * 2) - 0.5) + (ridges ? 0.035 * Math.sin(p.x * 11 + Math.sin(p.z * 9) * 2.2 + p.y * 5) : 0);
    p.multiplyScalar(k); p.y *= 0.72;
  });
  paint(geo, (p, n, c) => {
    const r = ridges ? 0.5 + 0.5 * Math.sin(p.x * 11 + Math.sin(p.z * 9) * 2.2 + p.y * 5) : 0.5;
    c.copy(C(color)).lerp(C(light), r * 0.45 + Math.max(0, n.y) * 0.2);
  });
  return geo;
}

function rock(rand, color = 0x241d66) {
  const geo = new THREE.SphereGeometry(1, 24, 16);
  const s = rand() * 100;
  displace(geo, (p) => {
    const k = 1 + 0.35 * (noise3(p.x * 1.3 + s, p.y * 1.3, p.z * 1.3) - 0.5) + 0.12 * (noise3(p.x * 4 + s, p.y * 4, p.z * 4) - 0.5);
    p.multiplyScalar(k);
  });
  const c0 = C(color), c1 = C(0x4a3c9c);
  paint(geo, (p, n, c) => c.copy(c0).lerp(c1, Math.max(0, n.y) * 0.6 + noise3(p.x * 3, p.y * 3, p.z * 3) * 0.25));
  return geo;
}

function anemone(rand, { n = 70, base = 0xc02a86, tip = 0xffc9ee } = {}) {
  const parts = [];
  const disc = new THREE.SphereGeometry(0.45, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  disc.scale(1, 0.45, 1);
  paint(disc, (p, nn, c) => c.copy(C(base)).multiplyScalar(0.8));
  weight(disc, 'sway', () => 0);
  parts.push(disc);
  for (let i = 0; i < n; i++) {
    const u = rand(), a = rand() * Math.PI * 2;
    const elev = 0.25 + u * 1.15;  // radians from horizontal
    const dir = new THREE.Vector3(Math.cos(a) * Math.cos(elev), Math.sin(elev), Math.sin(a) * Math.cos(elev));
    const L = 0.55 + rand() * 0.45;
    const g = new THREE.CylinderGeometry(0.018, 0.05, L, 5, 4, true);
    g.translate(0, L / 2, 0);
    paint(g, (p, nn, c) => c.copy(C(base)).lerp(C(tip), Math.pow(p.y / L, 1.4)));
    weight(g, 'sway', (p) => 0.09 * Math.pow(p.y / L, 1.6));
    _q.setFromUnitVectors(_up, dir);
    g.applyMatrix4(_m.compose(dir.clone().multiplyScalar(0.25).setY(0.1), _q, new THREE.Vector3(1, 1, 1)));
    parts.push(g);
  }
  return merge(parts);
}

function seaGrass(rand, { n = 9, h = 1.8, color = 0x1f9e8c, tip = 0x8ff0c8 } = {}) {
  const parts = [];
  for (let i = 0; i < n; i++) {
    const H = h * (0.6 + rand() * 0.6);
    const g = new THREE.PlaneGeometry(0.1, H, 1, 6);
    g.translate(0, H / 2, 0);
    displace(g, (p) => { p.x += Math.pow(p.y / H, 2) * 0.25; });
    paint(g, (p, nn, c) => c.copy(C(color)).lerp(C(tip), p.y / H));
    weight(g, 'sway', (p) => 0.22 * Math.pow(p.y / H, 1.5));
    g.rotateY(rand() * Math.PI);
    g.translate((rand() - 0.5) * 0.6, 0, (rand() - 0.5) * 0.6);
    parts.push(g);
  }
  return merge(parts);
}

function softCoral(rand, { n = 26, color = 0x8f4fe0, light = 0xe39cff } = {}) {
  const parts = [];
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, d = rand() * 0.6, y = 0.15 + rand() * 0.7 * (1 - d);
    const r = 0.12 + rand() * 0.16;
    const g = new THREE.SphereGeometry(r, 10, 7);
    g.translate(Math.cos(a) * d, y, Math.sin(a) * d);
    parts.push(g);
  }
  const geo = merge(parts);
  paint(geo, (p, n, c) => c.copy(C(color)).lerp(C(light), Math.min(1, p.y * 0.9 + Math.max(0, n.y) * 0.3)));
  weight(geo, 'sway', (p) => 0.02 * p.y);
  return geo;
}

// a sea fan: a flat branching network drawn on a canvas, alpha-tested
let fanTex = null;
function fanTexture() {
  if (fanTex) return fanTex;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const rand = rng(7);
  g.strokeStyle = '#fff'; g.lineCap = 'round';
  const br = (x, y, a, l, w, d) => {
    const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l;
    g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
    if (d <= 0) return;
    br(x2, y2, a - 0.25 - rand() * 0.3, l * 0.78, w * 0.75, d - 1);
    br(x2, y2, a + 0.25 + rand() * 0.3, l * 0.78, w * 0.75, d - 1);
  };
  for (let i = 0; i < 5; i++) br(128, 252, -Math.PI / 2 + (i - 2) * 0.32, 52, 7, 5);
  // the fine mesh between the branches
  g.globalAlpha = 0.55; g.lineWidth = 1.4;
  for (let i = 0; i < 26; i++) {
    g.beginPath();
    const r = 40 + i * 8;
    g.arc(128, 252, r, Math.PI * 1.08, Math.PI * 1.92);
    g.stroke();
  }
  fanTex = new THREE.CanvasTexture(c);
  fanTex.colorSpace = THREE.SRGBColorSpace;
  return fanTex;
}
function seaFanGeo(w = 2.4, h = 2.4) {
  const g = new THREE.PlaneGeometry(w, h, 4, 6);
  g.translate(0, h / 2, 0);
  weight(g, 'sway', (p) => 0.12 * Math.pow(p.y / h, 1.5));
  return g;
}

/* ---------------- scene pieces ---------------- */
function skyDome(shared) {
  const mat = new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.9999; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uFogTop, uFogLow, uSunDir, uHazeColor; uniform float uHaze;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = mix(uFogLow, uFogTop, clamp(d.y * 1.4 + 0.55, 0.0, 1.0));
        col = mix(col, uFogLow * 0.55, smoothstep(-0.05, -0.6, d.y));
        float s = max(dot(d, uSunDir), 0.0);
        col += vec3(0.4, 0.85, 1.0) * (pow(s, 6.0) * 0.28 + pow(s, 40.0) * 0.45);
        col = mix(col, uHazeColor, uHaze);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

function waterSurface(shared, y) {
  const mat = new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: /* glsl */`
      varying vec3 vWP;
      void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uHaze; uniform vec3 uFogTop, uSunDir, uHazeColor;
      varying vec3 vWP;
      ${GLSL_CAUSTIC}
      void main() {
        vec3 toC = cameraPosition - vWP; float dist = length(toC); vec3 v = toC / dist;
        vec2 p = vWP.xz * 0.011;
        float c1 = caustic(p + vec2(uTime * 0.01, 0.0), uTime * 0.35);
        float c2 = caustic(p * 1.7 + vec2(0.0, uTime * 0.008) + 0.3, uTime * 0.28 + 2.0);
        float cells = clamp(c1 * 0.8 + c2 * 0.6, 0.0, 1.6);
        vec3 deep = vec3(0.03, 0.17, 0.62);
        vec3 bright = vec3(0.78, 0.97, 1.0);
        vec3 d = -v;
        float sunward = pow(max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0), 2.0);
        vec3 col = mix(deep, vec3(0.16, 0.55, 1.0), 0.2 + 0.5 * sunward) + bright * pow(cells, 1.4) * (0.5 + 0.6 * sunward);
        float f = 1.0 - exp(-pow(dist * 0.0068, 2.0));
        col = mix(col, uFogTop, f);
        col = mix(col, uHazeColor, uHaze);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide, depthWrite: true,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat);
  m.rotation.x = Math.PI / 2;
  m.position.y = y;
  return m;
}

function marineSnow(count, area) {
  const rand = rng(31);
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rand() - 0.5) * area.x;
    pos[i * 3 + 1] = rand() * area.y;
    pos[i * 3 + 2] = area.z0 + rand() * (area.z1 - area.z0);
    seed[i] = rand();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uMap: { value: dotTexture(32) }, uPx: { value: 1 }, uFade: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uTime, uPx; attribute float seed; varying float vA;
      void main() {
        vec3 p = position;
        p.y += mod(uTime * (0.08 + seed * 0.12) + seed * 30.0, 18.0) - 9.0;
        p.x += sin(uTime * 0.3 + seed * 20.0) * 0.4;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uPx * (1.2 + seed * 2.2) * 60.0 / -mv.z;
        vA = (0.25 + 0.6 * seed) * smoothstep(90.0, 10.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMap; uniform float uFade; varying float vA;
      void main() { float a = texture2D(uMap, gl_PointCoord).a * vA * uFade; gl_FragColor = vec4(vec3(0.75, 0.93, 1.0) * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}

// small bubble streams rising from the reef
function bubbleStreams(sources, perStream) {
  const n = sources.length * perStream;
  const pos = new Float32Array(n * 3), seed = new Float32Array(n);
  const rand = rng(77);
  sources.forEach((s, k) => {
    for (let i = 0; i < perStream; i++) {
      const j = k * perStream + i;
      pos[j * 3] = s.x; pos[j * 3 + 1] = s.y; pos[j * 3 + 2] = s.z;
      seed[j] = (i / perStream) + rand() * 0.05;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uMap: { value: dotTexture(64, 1) }, uPx: { value: 1 }, uFade: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uTime, uPx; attribute float seed; varying float vA;
      void main() {
        float u = fract(uTime * 0.07 + seed);
        vec3 p = position;
        p.y += u * 15.0;
        p.x += sin(u * 40.0 + seed * 9.0) * 0.12 + u * 0.8;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uPx * (0.9 + u * 1.6) * 0.16 * 500.0 / -mv.z;
        vA = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.75, 1.0, u)) * 0.85;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMap; uniform float uFade; varying float vA;
      void main() { float a = texture2D(uMap, gl_PointCoord).a * vA * uFade; gl_FragColor = vec4(vec3(0.85, 0.97, 1.0) * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}

/* ---------------- the reef ---------------- */
export function createReef({ quality = 'high' } = {}) {
  const low = quality === 'low';
  const rand = rng(2024);
  const scene = new THREE.Scene();
  const shared = REEF_UNIFORMS();
  const mats = [];
  const mat = (o) => { const m = reefMaterial(shared, o); mats.push(m); return m; };

  scene.add(skyDome(shared));
  scene.add(waterSurface(shared, 34));

  // sand: gentle dunes and ripples, pale and cool, the caustics do the rest
  const sand = new THREE.PlaneGeometry(320, 320, low ? 70 : 120, low ? 70 : 120);
  sand.rotateX(-Math.PI / 2);
  displace(sand, (p) => {
    p.y = (noise3(p.x * 0.08, 0, p.z * 0.08) - 0.5) * 1.6 + Math.sin(p.x * 1.3 + p.z * 0.4) * 0.05;
  });
  paint(sand, (p, n, c) => c.copy(C(0x4c62c8)).lerp(C(0x8c9ce4), 0.5 + (noise3(p.x * 0.3, 1, p.z * 0.3) - 0.5)));
  withSway(sand);
  const sandMesh = new THREE.Mesh(sand, mat({ caustic: 1.9 }));
  sandMesh.position.y = -0.3;
  scene.add(sandMesh);

  // channel: sand down the middle, a reef bank on each side
  const chX = (z) => 0.6 + Math.sin(z * 0.035) * 2.2 - Math.max(0, -z) * 0.02;
  const chW = (z) => 3.6 + Math.max(0, z) * 0.06 - Math.max(0, -z) * 0.012;

  // ---------- instanced kinds ----------
  const kinds = [];
  function kind(geos, material, cap) {
    const list = geos.map((g) => {
      withSway(g);
      const m = new THREE.InstancedMesh(g, material, cap);
      m.count = 0;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    });
    const k = { list, add(pos, rotY, scale, tint) {
      const m = list[Math.floor(rand() * list.length)];
      if (m.count >= cap) return;
      const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
      _q.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.15, rotY, (rand() - 0.5) * 0.15));
      m.setMatrixAt(m.count, _m.compose(pos, _q, s));
      m.setColorAt(m.count, tint || new THREE.Color(1, 1, 1));
      m.count++;
    } };
    kinds.push(k);
    return k;
  }
  const rocks = kind([0, 1, 2].map(() => rock(rand)), mat({ caustic: 1.3 }), 260);
  const branchy = kind([
    branchingCoral(rand, { trunks: 6, depth: 2 }),
    branchingCoral(rand, { trunks: 5, depth: 2, len: 1.15, r: 0.27 }),
    branchingCoral(rand, { trunks: 7, depth: 2, len: 0.8, r: 0.2, spread: 1.1 }),
  ], mat({ caustic: 0.7, emissive: 0.14 }), 120);
  const tubes = kind([tubeSponges(rand), tubeSponges(rand, { n: 7 })], mat({ caustic: 0.6 }), 60);
  const tables = kind([tableCoral(rand), tableCoral(rand, { tiers: 2, r: 1.9 })], mat({ caustic: 1.1 }), 60);
  const boulders = kind([boulder(rand), boulder(rand, { color: 0x2f8f9a, light: 0x7fe0d0 })], mat({ caustic: 1.0 }), 70);
  const anemones = kind([anemone(rand), anemone(rand, { base: 0xd2369a, tip: 0xffe0f4, n: 60 })], mat({ caustic: 0.4, emissive: 0.08 }), 40);
  const grass = kind([seaGrass(rand), seaGrass(rand, { n: 12, h: 2.4 })], mat({ caustic: 0.4, side: THREE.DoubleSide }), 70);
  const soft = kind([softCoral(rand), softCoral(rand, { color: 0xd8477f, light: 0xffa4c8 })], mat({ caustic: 0.7 }), 60);
  const fans = kind([seaFanGeo(), seaFanGeo(2.0, 2.8)], mat({ caustic: 0.3, map: fanTexture(), side: THREE.DoubleSide, alphaTest: 0.35, emissive: 0.1 }), 40);

  const tint = (hex, j = 0.1) => C(hex).offsetHSL((rand() - 0.5) * j, (rand() - 0.5) * j, (rand() - 0.5) * j);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // hand-placed hero pieces, framed like the reference
  // right: a big orange branching coral at the edge, purple tube sponges under it, table corals behind
  branchy.add(V(9.2, -0.2, 7.2), 0.3, 2.2, tint(0xffffff, 0.02));
  branchy.add(V(11.5, 0.8, 3.0), 1.2, 1.9, tint(0xffd0c0, 0.04));
  branchy.add(V(6.6, 1.3, 1.5), 2.0, 1.1, C(0xff8fb0));
  tubes.add(V(6.4, -0.1, 9.6), 0.4, 1.25, null);
  tubes.add(V(8.6, -0.2, 10.4), 1.3, 1.0, C(0xd8c4ff));
  tables.add(V(6.8, 1.6, -2.5), 0.2, 1.25, C(0xffffff));
  tables.add(V(9.4, 3.0, -6.5), 1.1, 1.5, C(0xf0d8ff));
  tables.add(V(5.0, 0.6, -10), 2.1, 1.1, C(0xffe4f4));
  fans.add(V(12.5, 3.2, -1.0), -0.6, 2.0, C(0xff5fb8));
  fans.add(V(10.8, 5.2, -5.5), -0.3, 2.4, C(0xd65cff));
  anemones.add(V(4.2, 0.0, 6.0), 0, 1.0, null);
  soft.add(V(5.0, 0.4, 3.5), 0, 1.5, null);
  grass.add(V(5.3, 0, 5.4), 0, 1, null);
  rocks.add(V(9.5, -0.6, 4.5), 0.2, V(4.2, 3.2, 3.6), C(0x9c86d8));
  rocks.add(V(6.5, -0.8, 0), 1.1, V(3.2, 2.4, 3.0), C(0xa48ad8));
  rocks.add(V(9.8, 0.4, -6), 2.1, V(4.0, 4.2, 3.6), C(0x9a84d4));
  // left: pink anemone and orange coral in the foreground, a butterflyfish's rock
  anemones.add(V(-5.6, -0.1, 9.0), 0.4, 1.35, C(0xffffff));
  branchy.add(V(-8.4, -0.2, 10.5), 2.5, 1.6, C(0xffc4a8));
  branchy.add(V(-6.0, 0.6, 3.2), 0.9, 1.0, C(0xff9ab8));
  soft.add(V(-4.6, 0.2, 6.5), 0, 1.3, C(0xffd0f0));
  grass.add(V(-7.4, 0, 6.0), 0, 1.3, null);
  grass.add(V(-9.6, 1.4, 1.5), 0, 1.6, null);
  fans.add(V(-10.5, 1.6, 0.5), 0.5, 1.6, C(0xff7ad0));
  rocks.add(V(-8.2, -0.7, 5.5), 0.5, V(3.6, 2.4, 3.4), C(0xa088d8));
  rocks.add(V(-10.5, -0.4, 0), 1.7, V(3.6, 3.0, 4.0), C(0x9a82d2));
  boulders.add(V(-6.8, 0.2, 7.6), 0, 0.9, null);
  boulders.add(V(-4.8, 0.1, 1.5), 1, 0.7, C(0xc8d8ff));

  // coral on the near rocks, so no bare stone faces the camera
  anemones.add(V(8.6, 2.1, 5.6), 0.3, 1.1, C(0xff9ee6));
  soft.add(V(10.6, 1.7, 3.4), 0.8, 1.4, C(0xd8477f));
  tables.add(V(8.0, 2.2, 3.2), 0.6, 1.0, C(0xffd6f0));
  branchy.add(V(10.2, 1.6, 6.2), 2.2, 1.2, C(0xff9ab8));
  fans.add(V(6.4, 1.5, -0.4), 0.2, 1.3, C(0xd65cff));
  soft.add(V(5.6, 1.0, 0.8), 1.4, 1.1, null);
  anemones.add(V(-7.8, 1.4, 5.8), 0.6, 1.0, C(0xffb0f0));
  branchy.add(V(-9.4, 1.0, 4.4), 1.4, 1.2, C(0xffd27a));
  soft.add(V(-10.6, 2.2, -0.2), 0.3, 1.5, C(0xd8477f));
  tables.add(V(-9.6, 2.4, 1.2), 1.0, 1.1, C(0xf0c8ff));
  anemones.add(V(-2.6, -0.1, 10.4), 0.9, 1.0, C(0xffc0f4));
  anemones.add(V(2.8, -0.1, 11.2), 2.2, 0.9, C(0xff9ee6));

  // the banks: rocks with corals on top, receding into the haze
  for (let z = 5; z > -110; z -= low ? 4.2 : 2.6) {
    for (const side of [-1, 1]) {
      const edge = chX(z) + side * chW(z);
      const n = z > -40 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const x = edge + side * (1.2 + rand() * 9 + i * 3);
        const h = (side > 0 ? 2.2 : 1.6) + rand() * 2.2 + (z < -30 ? rand() * 3 : 0) - (z > 0 ? 0.8 : 0);
        const p = V(x, -0.6 + h * 0.25, z + (rand() - 0.5) * 2.5);
        rocks.add(p, rand() * 6, V(1.6 + rand() * 2.2, h * 0.62, 1.6 + rand() * 2.0), tint(0xb09ce6, 0.12));
        const top = V(p.x + (rand() - 0.5) * 1.2, p.y + h * 0.6, p.z + (rand() - 0.5) * 1.2);
        const r = rand();
        const sc = 0.8 + rand() * 0.9;
        if (r < 0.22) branchy.add(top, rand() * 6, sc, tint([0xffffff, 0xff9ab8, 0xffd27a][Math.floor(rand() * 3)], 0.06));
        else if (r < 0.4) tables.add(top, rand() * 6, sc, tint([0xffffff, 0xf0c8ff, 0xffd6f0][Math.floor(rand() * 3)], 0.06));
        else if (r < 0.52) tubes.add(top, rand() * 6, Math.min(0.75, sc * 0.6), tint(0xffffff, 0.08));
        else if (r < 0.64) fans.add(top, rand() * 6, sc * 0.9, tint([0xff5fb8, 0xd65cff, 0xff7ad0][Math.floor(rand() * 3)], 0.05));
        else if (r < 0.76) soft.add(top, rand() * 6, sc, tint(0xffffff, 0.1));
        else if (r < 0.88) boulders.add(top, rand() * 6, sc * 0.8, tint(0xffffff, 0.1));
        else anemones.add(top, rand() * 6, sc * 0.8, null);
        if (rand() < 0.35 && z > -50) grass.add(V(edge + side * rand() * 1.5, 0, z + rand() * 2), 0, 0.8 + rand() * 0.6, null);
      }
    }
  }
  // far reef silhouettes, hazy blue
  for (let i = 0; i < (low ? 10 : 18); i++) {
    const x = (rand() - 0.5) * 80, z = -70 - rand() * 60;
    if (Math.abs(x - chX(z)) < 6) continue;
    rocks.add(V(x, -1, z), rand() * 6, V(5 + rand() * 6, 4 + rand() * 7, 5), null);
    tables.add(V(x, 3 + rand() * 4, z + 2), rand() * 6, 2 + rand() * 2, null);
  }
  for (const k of kinds) for (const m of k.list) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }

  // life
  const snow = marineSnow(low ? 260 : 600, { x: 70, y: 18, z0: -60, z1: 18 });
  scene.add(snow);
  const bubbles = bubbleStreams([V(-6.0, 1.2, 3.4), V(-9.2, 2.0, -2), V(4.4, 0.6, 6.2)], low ? 8 : 14);
  scene.add(bubbles);
  const school = createSchool({ shared, count: low ? 30 : 54 });
  scene.add(school.object);
  const loners = createLoners({ shared, low });
  scene.add(loners.object);
  const shark = createShark({ shared });
  scene.add(shark.object);

  let time = 0;
  function update(dt, { pointer, camera, repel }) {
    time += dt;
    shared.uTime.value = time;
    snow.material.uniforms.uTime.value = time;
    bubbles.material.uniforms.uTime.value = time;
    school.update(dt, time, { pointer, repel });
    loners.update(dt, time, { pointer, repel });
    shark.update(dt, time);
  }
  function setPixelScale(px) {
    snow.material.uniforms.uPx.value = px;
    bubbles.material.uniforms.uPx.value = px;
  }
  function setHaze(h, fogDensity) {
    shared.uHaze.value = h;
    shared.uFogDensity.value = fogDensity;
    snow.material.uniforms.uFade.value = 1 - h;
    bubbles.material.uniforms.uFade.value = 1 - h;
  }
  function dispose() { disposeTree(scene); fanTex = null; }

  return { scene, update, setHaze, setPixelScale, shared, school, dispose, get time() { return time; } };
}

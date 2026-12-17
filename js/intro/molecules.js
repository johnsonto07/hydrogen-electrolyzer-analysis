// The molecular part of the intro: glossy translucent atoms (violet oxygen,
// pearly hydrogen), the deep blue "void" they float in, out-of-focus molecules
// and drifting specks, the charge and the one short strike, and the rising gas
// bubble full of tumbling H2 pairs that carries the shot into the lab.
import * as THREE from 'three';
import { dotTexture, disposeTree, rng, clamp01 } from './gl.js';

export const R_O = 1, R_H = 0.62;
export const BOND = 1.25;
const HALF = THREE.MathUtils.degToRad(104.5 / 2);
// water in its own frame: O on top, the two H below at 104.5 degrees
export const WATER = {
  O: new THREE.Vector3(0, 0.25, 0),
  H1: new THREE.Vector3(-Math.sin(HALF) * BOND, 0.25 - Math.cos(HALF) * BOND, 0),
  H2: new THREE.Vector3(Math.sin(HALF) * BOND, 0.25 - Math.cos(HALF) * BOND, 0),
};
export const H2_SEP = 1.16;   // H-H distance in a pair (the spheres overlap a little)
export const O2_SEP = 1.62;

/* ---------------- atoms ---------------- */
const ATOM_VERT = /* glsl */`
varying vec3 vN;
varying vec3 vV;
varying vec3 vObj;
varying float vDepth;
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    n = mat3(instanceMatrix) * n;
  #endif
  vec4 mv = modelViewMatrix * p;
  vN = normalize(normalMatrix * n);
  vV = -mv.xyz;
  vObj = normal;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const ATOM_FRAG = /* glsl */`
uniform vec3 uBase, uDeep, uRim, uPink, uBg;
uniform float uOpacity, uTime, uCharge, uFogNear, uFogFar, uSeed, uCore;
varying vec3 vN;
varying vec3 vV;
varying vec3 vObj;
varying float vDepth;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float fr = pow(1.0 - ndv, 2.3);
  vec3 L = normalize(vec3(-0.5, 0.78, 0.42));
  float dif = dot(n, L) * 0.5 + 0.5;
  vec3 col = mix(uDeep, uBase, smoothstep(0.08, 0.95, dif));
  col += uBase * uCore * pow(ndv, 2.5);
  // soft caustic swirls inside the glass
  vec3 o = normalize(vObj);
  float w = sin(o.x * 6.0 + sin(o.y * 4.5 + uTime * 0.5 + uSeed) * 1.7 + uTime * 0.25) * sin(o.z * 5.0 + o.y * 3.2 - uTime * 0.35 + uSeed * 1.3);
  float lines = smoothstep(0.86, 0.985, abs(w)) * smoothstep(-0.3, 0.7, o.y) * (0.4 + 0.6 * ndv);
  col += vec3(1.0) * lines * 0.42;
  vec3 H = normalize(L + v);
  float nh = max(dot(n, H), 0.0);
  col += vec3(1.0) * (pow(nh, 110.0) * 1.6 + pow(nh, 14.0) * 0.1);
  // a second, smaller window highlight lower right
  vec3 L2 = normalize(vec3(0.55, 0.2, 0.8));
  col += vec3(0.85, 0.95, 1.0) * pow(max(dot(n, normalize(L2 + v)), 0.0), 220.0) * 0.6;
  float up = n.y * 0.5 + 0.5;
  vec3 rimC = mix(uPink, uRim, smoothstep(0.25, 0.75, up + n.x * 0.15));
  col += rimC * fr * 1.35;
  col += uRim * uCharge * (0.06 + fr * 1.15);
  float fd = smoothstep(uFogNear, uFogFar, vDepth);
  col = mix(col, uBg, fd * 0.85);
  float a = mix(0.9, 1.0, fr) * uOpacity * (1.0 - fd * 0.55);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const PAL = {
  O: { base: 0x9a52ff, deep: 0x3d12a8, rim: 0x7ef0ff, pink: 0xff6ad5, core: 0.18 },
  H: { base: 0xf3eeff, deep: 0x9d8ad6, rim: 0x86f0ff, pink: 0xf0a2ff, core: 0.12 },
};
export function atomMaterial(kind, { fogNear = 30, fogFar = 80, seed = 0 } = {}) {
  const p = PAL[kind];
  return new THREE.ShaderMaterial({
    uniforms: {
      uBase: { value: new THREE.Color(p.base) }, uDeep: { value: new THREE.Color(p.deep) },
      uRim: { value: new THREE.Color(p.rim) }, uPink: { value: new THREE.Color(p.pink) },
      uBg: { value: new THREE.Color(0x0b1e62) }, uCore: { value: p.core },
      uOpacity: { value: 1 }, uTime: { value: 0 }, uCharge: { value: 0 },
      uFogNear: { value: fogNear }, uFogFar: { value: fogFar }, uSeed: { value: seed },
    },
    vertexShader: ATOM_VERT, fragmentShader: ATOM_FRAG,
    transparent: true, depthWrite: true,
  });
}
const SPHERE = () => new THREE.SphereGeometry(1, 56, 40);

/* ---------------- the void (screen-filling background) ---------------- */
export function voidMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 1 }, uViolet: { value: 0 }, uAspect: { value: 1.6 }, uTime: { value: 0 } },
    vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uOpacity, uViolet, uAspect, uTime;
      varying vec2 vUv;
      void main() {
        vec2 uv = vUv;
        // deep navy, lighter toward the surface (linear values; the output pass makes them sRGB)
        vec3 top = mix(vec3(0.014, 0.085, 0.36), vec3(0.07, 0.03, 0.22), uViolet);
        vec3 mid = mix(vec3(0.005, 0.032, 0.17), vec3(0.045, 0.014, 0.13), uViolet);
        vec3 bot = mix(vec3(0.002, 0.008, 0.055), vec3(0.022, 0.007, 0.065), uViolet);
        vec3 col = uv.y > 0.45 ? mix(mid, top, smoothstep(0.45, 1.05, uv.y)) : mix(bot, mid, smoothstep(-0.05, 0.45, uv.y));
        vec2 p = vec2(uv.x * uAspect, uv.y);
        col += vec3(0.1, 0.025, 0.24) * smoothstep(0.95, 0.0, distance(p, vec2(0.86 * uAspect, 0.08))) * 0.8;
        col += vec3(0.02, 0.11, 0.22) * smoothstep(1.25, 0.0, distance(p, vec2(0.78 * uAspect, 1.08))) * 0.7;
        gl_FragColor = vec4(col, uOpacity);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthTest: false, depthWrite: false,
  });
}
function voidQuad() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), voidMaterial());
  m.frustumCulled = false;
  m.renderOrder = -100;
  return m;
}

/* ---------------- billboards: bokeh and speed specks ---------------- */
function billboards(count, { streak = false } = {}) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: dotTexture(64, streak ? 0 : 1) }, uOpacity: { value: 1 }, uStreak: { value: 0 }, uNear: { value: 2 }, uFar: { value: 120 } },
    vertexShader: /* glsl */`
      uniform float uStreak, uNear, uFar;
      varying vec2 vUv; varying float vA; varying vec3 vC;
      void main() {
        vUv = uv;
        vec3 c = vec3(instanceMatrix[3]);
        float s = length(vec3(instanceMatrix[0]));
        vec4 mv = modelViewMatrix * vec4(c, 1.0);
        vec2 q = position.xy * s;
        #ifdef STREAK
          vec2 d = normalize(mv.xy + vec2(1e-4));
          vec2 perp = vec2(-d.y, d.x);
          float len = s * (1.0 + uStreak * 26.0 / max(1.0, -mv.z * 0.2));
          mv.xy += d * position.y * len + perp * position.x * s;
        #else
          mv.xy += q;
        #endif
        float z = -mv.z;
        vA = smoothstep(uNear * 0.5, uNear, z) * (1.0 - smoothstep(uFar * 0.6, uFar, z));
        vC = instanceColor;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMap; uniform float uOpacity;
      varying vec2 vUv; varying float vA; varying vec3 vC;
      void main() {
        float a = texture2D(uMap, vUv).a * vA * uOpacity;
        gl_FragColor = vec4(vC * a, a);
        #include <colorspace_fragment>
      }`,
    defines: streak ? { STREAK: '' } : {},
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = -50;
  return mesh;
}

/* ---------------- lightning: camera-facing ribbons ---------------- */
function createBolt() {
  const MAX = 1400;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(MAX * 6 * 3), alpha = new Float32Array(MAX * 6), side = new Float32Array(MAX * 6);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xdff0ff) }, uGlow: { value: new THREE.Color(0x3d86ff) } },
    vertexShader: /* glsl */`attribute float aAlpha, aSide; varying float vA, vS; void main() { vA = aAlpha; vS = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor, uGlow; varying float vA, vS;
      void main() {
        float d = abs(vS);
        float core = smoothstep(0.32, 0.0, d);
        float glow = pow(1.0 - d, 2.2) * 0.55;
        vec3 c = uGlow * glow + uColor * core;
        float a = (core + glow) * vA;
        gl_FragColor = vec4(c * a, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 40;
  let n = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), perp = new THREE.Vector3();
  function begin() { n = 0; }
  // a jagged polyline as a ribbon of width w (world units), facing `view`
  function strip(pts, w, alphaOf, view) {
    for (let i = 1; i < pts.length && n < MAX; i++) {
      a.copy(pts[i - 1]); b.copy(pts[i]);
      d.subVectors(b, a);
      perp.crossVectors(d, view).normalize();
      const wa = w * (pts[i - 1].w ?? 1), wb = w * (pts[i].w ?? 1);
      const A = alphaOf(i - 1), B = alphaOf(i);
      const quad = [
        [a, -wa, -1, A], [a, wa, 1, A], [b, wb, 1, B],
        [a, -wa, -1, A], [b, wb, 1, B], [b, -wb, -1, B],
      ];
      for (let k = 0; k < 6; k++) {
        const [p, off, s, al] = quad[k];
        const j = n * 6 + k;
        pos[j * 3] = p.x + perp.x * off; pos[j * 3 + 1] = p.y + perp.y * off; pos[j * 3 + 2] = p.z + perp.z * off;
        side[j] = s; alpha[j] = al;
      }
      n++;
    }
  }
  function end() {
    geo.setDrawRange(0, n * 6);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aSide.needsUpdate = true;
    mesh.visible = n > 0;
  }
  return { mesh, begin, strip, end };
}
// midpoint displacement between a and b, displaced across `view`
export function jagged(a, b, view, rough, depth, rand, out = [a.clone()]) {
  if (depth === 0) { out.push(b.clone()); return out; }
  const m = a.clone().add(b).multiplyScalar(0.5);
  const d = b.clone().sub(a);
  const perp = new THREE.Vector3().crossVectors(d, view).normalize();
  m.addScaledVector(perp, (rand() - 0.5) * 2 * rough * d.length());
  jagged(a, m, view, rough, depth - 1, rand, out);
  jagged(m, b, view, rough, depth - 1, rand, out);
  return out;
}

function glowSprite(color, size = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.12, 'rgba(200,230,255,0.85)');
  grd.addColorStop(0.35, 'rgba(90,150,255,0.35)');
  grd.addColorStop(1, 'rgba(40,80,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  s.scale.setScalar(size);
  s.renderOrder = 39;
  return s;
}

/* ---------------- the molecule world ---------------- */
export function createMolecules({ quality = 'high' } = {}) {
  const low = quality === 'low';
  const scene = new THREE.Scene();
  const bg = voidQuad();
  scene.add(bg);
  const geo = SPHERE();
  const rand = rng(11);

  // hero atoms: two water molecules, built as separate meshes so every atom can be tracked
  const matO = atomMaterial('O', { fogNear: 24, fogFar: 60, seed: 0.3 });
  const matH = atomMaterial('H', { fogNear: 24, fogFar: 60, seed: 1.7 });
  // each atom gets its own copy of the material, so one can fade on its own
  const heroMats = [];
  const atom = (kind) => {
    const mat = (kind === 'O' ? matO : matH).clone();
    heroMats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.scale.setScalar(kind === 'O' ? R_O : R_H);
    m.renderOrder = 10;
    scene.add(m);
    return m;
  };
  const hero = {
    O1: atom('O'), H1a: atom('H'), H1b: atom('H'),
    O2: atom('O'), H2a: atom('H'), H2b: atom('H'),
  };

  // a field of small water molecules: specks far away, molecules up close
  const N = low ? 70 : 150;
  const fO = atomMaterial('O', { fogNear: 18, fogFar: 70, seed: 2.2 });
  const fH = atomMaterial('H', { fogNear: 18, fogFar: 70, seed: 3.1 });
  const fieldGeo = new THREE.SphereGeometry(1, 20, 14);
  const fieldO = new THREE.InstancedMesh(fieldGeo, fO, N);
  const fieldH = new THREE.InstancedMesh(fieldGeo, fH, N * 2);
  fieldO.frustumCulled = fieldH.frustumCulled = false;
  const fm = new THREE.Matrix4(), fq = new THREE.Quaternion(), fs = new THREE.Vector3(), fp = new THREE.Vector3();
  const field = [];
  for (let i = 0; i < N; i++) {
    let p;
    for (let k = 0; k < 30; k++) {
      p = new THREE.Vector3((rand() - 0.5) * 46, (rand() - 0.5) * 30, -40 + rand() * 210);
      const nearPath = p.z > 9 && Math.hypot(p.x, p.y) < 3.4 + p.z * 0.02;
      const nearHero = p.z > -26 && p.z < 10 && Math.hypot(p.x, p.y * 1.4) < 8.5;
      if (!nearPath && !nearHero) break;
    }
    field.push({ p, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * 6, rand() * 6, rand() * 6)), s: 0.45 + rand() * 0.5, spin: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.5) });
  }
  scene.add(fieldO, fieldH);

  // bokeh: big soft discs behind the molecules, some grouped like molecules
  const BK = low ? 26 : 46;
  const bokeh = billboards(BK);
  const bc = new THREE.Color();
  for (let i = 0; i < BK; i++) {
    const p = new THREE.Vector3((rand() - 0.5) * 60, (rand() - 0.5) * 34, -14 - rand() * 50);
    const s = 1.4 + rand() * 3.4;
    bokeh.setMatrixAt(i, fm.compose(p, fq.identity(), fs.setScalar(s)));
    bc.set([0x7a5cff, 0xb8a6ff, 0x5aa0ff, 0xd8b8ff][i % 4]).multiplyScalar(0.16 + rand() * 0.18);
    bokeh.setColorAt(i, bc);
  }
  scene.add(bokeh);

  // specks: tiny bright points that streak while the camera rushes in
  const SK = low ? 420 : 900;
  const specks = billboards(SK, { streak: true });
  specks.material.uniforms.uFar.value = 90;
  for (let i = 0; i < SK; i++) {
    const p = new THREE.Vector3((rand() - 0.5) * 60, (rand() - 0.5) * 40, -40 + rand() * 230);
    specks.setMatrixAt(i, fm.compose(p, fq.identity(), fs.setScalar(0.05 + rand() * 0.09)));
    bc.set(rand() < 0.6 ? 0xbfe6ff : 0xd9c8ff).multiplyScalar(0.7 + rand() * 0.6);
    specks.setColorAt(i, bc);
  }
  scene.add(specks);

  const bolt = createBolt();
  scene.add(bolt.mesh);
  const glow = glowSprite(0xbfdcff, 3);
  const flare = glowSprite(0x9cc8ff, 1);
  scene.add(glow, flare);

  function setField(T, op) {
    let k = 0;
    for (let i = 0; i < N; i++) {
      const f = field[i];
      fq.copy(f.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(f.spin.x * T, f.spin.y * T, f.spin.z * T)));
      fm.compose(f.p, fq, fs.setScalar(f.s * R_O));
      fieldO.setMatrixAt(i, fm);
      for (const h of [WATER.H1, WATER.H2]) {
        fp.copy(h).sub(WATER.O).applyQuaternion(fq).multiplyScalar(f.s).add(f.p);
        fieldH.setMatrixAt(k++, fm.compose(fp, fq, fs.setScalar(f.s * R_H)));
      }
    }
    fieldO.instanceMatrix.needsUpdate = fieldH.instanceMatrix.needsUpdate = true;
    fO.uniforms.uOpacity.value = fH.uniforms.uOpacity.value = op;
    fieldO.visible = fieldH.visible = op > 0.002;
  }

  const mats = [...heroMats, fO, fH];
  function setTime(t) { for (const m of mats) m.uniforms.uTime.value = t; bg.material.uniforms.uTime.value = t; }
  function setCharge(c) { for (const m of heroMats) m.uniforms.uCharge.value = c; }
  function setAspect(a) { bg.material.uniforms.uAspect.value = a; }

  return {
    scene, bg, hero, matO, matH, bokeh, specks, bolt, glow, flare,
    setField, setTime, setCharge, setAspect,
    dispose() { disposeTree(scene); matO.dispose(); matH.dispose(); },
  };
}

/* ---------------- the bubble (in the lab's own units) ---------------- */
const MEMBRANE_FRAG = /* glsl */`
uniform float uOpacity, uTime, uInner;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  bool front = gl_FrontFacing;
  if (!front) n = -n;
  float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
  float fr = pow(1.0 - ndv, 3.0);
  vec3 tint = vec3(0.05, 0.12, 0.42);
  vec3 rim = vec3(0.78, 0.86, 1.0);
  vec3 iri = 0.5 + 0.5 * cos(6.2831 * (fr * 1.3 + vec3(0.0, 0.33, 0.67)) + uTime * 0.3);
  vec3 col = mix(tint, rim, fr) + iri * fr * 0.22;
  // a small crisp window highlight up left, and a fainter one low right
  vec3 L = normalize(vec3(-0.55, 0.62, 0.58));
  float nh = max(dot(n, normalize(L + v)), 0.0);
  float sp = smoothstep(0.9935, 0.997, nh) * 0.85 + pow(nh, 600.0) * 0.4;
  vec3 L2 = normalize(vec3(0.5, -0.45, 0.75));
  sp += smoothstep(0.996, 0.9985, max(dot(n, normalize(L2 + v)), 0.0)) * 0.35;
  if (!front) sp *= 0.3;
  col += sp;
  float ring = smoothstep(0.06, 0.0, abs(ndv - 0.24)) * 0.5;
  col += vec3(0.85, 0.92, 1.0) * ring;
  float a = front ? (uInner + 0.7 * fr) : (0.06 + 0.45 * fr);
  a = max(a, ring) + sp;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createBubble({ pairs = 38 } = {}) {
  const scene = new THREE.Scene();
  const bg = voidQuad();
  scene.add(bg);
  const group = new THREE.Group();      // unit bubble; scaled to the bubble radius
  scene.add(group);
  const memMat = (side, order) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 1 }, uTime: { value: 0 }, uInner: { value: 0.32 } },
      vertexShader: ATOM_VERT, fragmentShader: MEMBRANE_FRAG,
      side, transparent: true, depthWrite: false,
    }));
    m.renderOrder = order;
    group.add(m);
    return m;
  };
  const back = memMat(THREE.BackSide, 20);
  const front = memMat(THREE.FrontSide, 30);

  // pairs inside: the hero pair (the one the camera followed in) has its own
  // mesh so the others can fade in around it after the swap
  const rand = rng(41);
  const A = 1 / 15;                      // atom radius as a share of the bubble's
  const sphere = new THREE.SphereGeometry(1, 40, 28);
  const mat = atomMaterial('H', { fogNear: 1e6, fogFar: 2e6, seed: 0.9 });
  const heroMat = mat.clone();
  const mesh = new THREE.InstancedMesh(sphere, mat, (pairs - 1) * 2);
  const heroMesh = new THREE.InstancedMesh(sphere, heroMat, 2);
  for (const m of [mesh, heroMesh]) { m.frustumCulled = false; m.renderOrder = 25; group.add(m); }
  const list = [];
  for (let i = 1; i < pairs; i++) {
    let c;
    for (let k = 0; k < 40; k++) {
      c = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
      if (c.length() < 0.8) break;
    }
    list.push({
      c, axis: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(),
      spinAxis: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(), w: 0.4 + rand() * 0.8,
      drift: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.06), ph: rand() * 6,
    });
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), ax = new THREE.Vector3(), d = new THREE.Vector3();
  const half = H2_SEP * 0.5 * A / R_H;
  function setPair(target, idx, c, axis) {
    for (const sgn of [-1, 1]) {
      m4.compose(d.copy(c).addScaledVector(axis, sgn * half), q.identity(), s.setScalar(A));
      target.setMatrixAt(idx * 2 + (sgn > 0 ? 1 : 0), m4);
    }
  }
  // hero pair: its centre and axis in the bubble's frame (set by the director)
  const heroPair = { c: new THREE.Vector3(0, 0.1, 0.8), axis: new THREE.Vector3(1, 0, 0) };
  const CLEAR = 0.42;                    // no other pair this close to the hero pair
  function update(t, { opacity = 1, pairsOpacity = 1, othersOpacity = 1 } = {}) {
    back.material.uniforms.uTime.value = front.material.uniforms.uTime.value = t;
    back.material.uniforms.uOpacity.value = front.material.uniforms.uOpacity.value = opacity;
    mat.uniforms.uTime.value = heroMat.uniforms.uTime.value = t;
    heroMat.uniforms.uOpacity.value = pairsOpacity;
    mat.uniforms.uOpacity.value = pairsOpacity * othersOpacity;
    heroMesh.visible = pairsOpacity > 0.002;
    mesh.visible = pairsOpacity * othersOpacity > 0.002;
    setPair(heroMesh, 0, heroPair.c, heroPair.axis);
    heroMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < list.length; i++) {
      const L = list[i];
      const c = p.copy(L.c).addScaledVector(L.drift, Math.sin(t * 0.7 + L.ph));
      d.copy(c).sub(heroPair.c);
      const r = d.length();
      if (r < CLEAR) c.copy(heroPair.c).addScaledVector(r > 1e-4 ? d.divideScalar(r) : d.set(0, -1, 0), CLEAR);
      if (c.length() > 0.86) c.multiplyScalar(0.86 / c.length());
      const axis = ax.copy(L.axis).applyAxisAngle(L.spinAxis, t * L.w);
      setPair(mesh, i, c, axis);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return {
    scene, bg, group, heroPair, A, back, front, update,
    dispose() { disposeTree(scene); },
  };
}

// Shared pieces for the intro's 3D scenes: small math helpers, geometry
// merging and vertex painting, and the GLSL the reef, the fish and the
// molecules have in common.
import * as THREE from 'three';

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
export const smoother = (t) => { t = clamp01(t); return t * t * t * (t * (t * 6 - 15) + 10); };
export const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeIn = (t) => Math.pow(clamp01(t), 3);
export const easeInOut = (t) => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const easeOutBack = (t, s = 1.4) => { t = clamp01(t); const c = s + 1; return 1 + c * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); };
// progress of T through [a, b], eased
export const span = (T, a, b, ease = smooth) => ease((T - a) / (b - a));

// a small seeded random, so the reef is laid out the same way every visit
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Merge geometries into one non-indexed geometry. Every attribute the first
// one has is kept; a geometry missing one gets zeros (or white for colors).
export function merge(geos) {
  const list = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const names = Object.keys(list[0].attributes);
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const size = list[0].attributes[name].itemSize;
    let n = 0;
    for (const g of list) n += g.attributes.position.count;
    const arr = new Float32Array(n * size);
    let o = 0;
    for (const g of list) {
      const a = g.attributes[name];
      const count = g.attributes.position.count;
      if (a) arr.set(a.array.subarray(0, count * size), o);
      else if (name === 'color') arr.fill(1, o, o + count * size);
      o += count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  list.forEach((g, i) => { if (g !== geos[i]) g.dispose(); });
  return out;
}

// vertex colors from a function of position and normal: fn(p, n, out)
export function paint(geo, fn) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    if (nor) n.fromBufferAttribute(nor, i); else n.set(0, 1, 0);
    fn(p, n, c, i);
    c.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
// a per-vertex float (sway weight, wag weight...)
export function weight(geo, name, fn) {
  const pos = geo.attributes.position;
  const a = new Float32Array(pos.count);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) a[i] = fn(p.fromBufferAttribute(pos, i), i);
  geo.setAttribute(name, new THREE.BufferAttribute(a, 1));
  return geo;
}
export function displace(geo, fn) {
  const pos = geo.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { fn(p.fromBufferAttribute(pos, i)); pos.setXYZ(i, p.x, p.y, p.z); }
  geo.computeVertexNormals();
  return geo;
}

// cheap value noise for displacing rocks on the CPU
export function noise3(x, y, z) {
  const h = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const ux = smooth(x - fx), uy = smooth(y - fy), uz = smooth(z - fz);
  let r = 0;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
    r += h(fx + i, fy + j, fz + k) * (i ? ux : 1 - ux) * (j ? uy : 1 - uy) * (k ? uz : 1 - uz);
  }
  return r;
}

/* ---------------- GLSL ---------------- */
// Caustic net: the well-known tileable water caustic (iterated sin/cos).
export const GLSL_CAUSTIC = /* glsl */`
float caustic(vec2 uv, float time) {
  vec2 p = mod(uv * 6.28318530718, 6.28318530718) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float t = time * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 2.0);
}
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
`;

// Shared look for everything on the reef: soft wrapped light from the sky and
// the sun, animated caustics on surfaces that face up, a cyan rim, and a fog
// whose color follows the view direction (bright toward the surface).
export const REEF_UNIFORMS = () => ({
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.45, 0.85, 0.2).normalize() },
  uSky: { value: new THREE.Color(0xc4dcff) },
  uGround: { value: new THREE.Color(0x6450b0) },
  uSun: { value: new THREE.Color(0xf2fbff) },
  uRim: { value: new THREE.Color(0x6fe3ff) },
  uCausticColor: { value: new THREE.Color(0xc9f4ff) },
  uFogTop: { value: new THREE.Color(0x1660ea) },
  uFogLow: { value: new THREE.Color(0x0c1f98) },
  uFogDensity: { value: 0.026 },
  uFogStart: { value: 6 },
  uHaze: { value: 0 },          // the dive: everything melts into open-water blue
  uHazeColor: { value: new THREE.Color(0x1a52d0) },
});

export const REEF_VERT = /* glsl */`
uniform float uTime;
attribute float sway;
attribute float wag;
attribute float bodyX;
varying vec3 vWP;
varying vec3 vN;
varying vec3 vCol;
varying vec2 vUv2;
#ifdef FISH
uniform float uWagAmp;
uniform float uWagSpeed;
#endif
#ifdef SHARK
uniform float uSwim;
#endif
void main() {
  vec3 p = position;
  vec3 nrm = normal;
  #ifdef FISH
    float ph = 0.0;
    #ifdef USE_INSTANCING
      ph = float(gl_InstanceID) * 1.731;
    #endif
    p.z += sin(uTime * uWagSpeed + ph - p.x * 3.2) * uWagAmp * wag * wag;
  #endif
  #ifdef SHARK
    float k = smoothstep(0.55, -1.05, bodyX);
    p.z += sin(bodyX * 3.4 + uSwim) * 0.11 * k * k + sin(uSwim * 0.5) * 0.015;
  #endif
  vec4 wp = vec4(p, 1.0);
  mat3 nm = mat3(modelMatrix);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
    nm = nm * mat3(instanceMatrix);
  #endif
  wp = modelMatrix * wp;
  float s = sway;
  wp.x += s * sin(uTime * 1.25 + wp.z * 0.37 + wp.y * 0.55);
  wp.z += s * 0.7 * cos(uTime * 1.05 + wp.x * 0.41 + wp.y * 0.3);
  vWP = wp.xyz;
  vN = normalize(nm * nrm);
  #ifdef USE_COLOR
    vCol = color;
  #else
    vCol = vec3(1.0);
  #endif
  #ifdef USE_INSTANCING_COLOR
    vCol *= instanceColor;
  #endif
  #ifdef USE_MAP
    vUv2 = uv;
  #endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const REEF_FRAG = /* glsl */`
uniform float uTime;
uniform vec3 uSunDir, uSky, uGround, uSun, uRim, uCausticColor, uFogTop, uFogLow, uHazeColor;
uniform float uFogDensity, uFogStart, uHaze;
uniform float uCaustic;
uniform float uEmissive;
#ifdef USE_MAP
uniform sampler2D map;
#endif
varying vec3 vWP;
varying vec3 vN;
varying vec3 vCol;
varying vec2 vUv2;
${GLSL_CAUSTIC}
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 toCam = cameraPosition - vWP;
  float dist = length(toCam);
  vec3 v = toCam / dist;
  vec3 base = vCol;
  #ifdef USE_MAP
    vec4 tx = texture2D(map, vUv2);
    #ifdef ALPHATEST
      if (tx.a < ALPHATEST) discard;
    #endif
    base *= tx.rgb;
  #endif
  float hemi = n.y * 0.5 + 0.5;
  vec3 amb = mix(uGround, uSky, hemi);
  float wrap = max(0.0, (dot(n, uSunDir) + 0.35) / 1.35);
  vec3 col = base * (amb * 0.62 + uSun * wrap * 0.7) + base * uEmissive;
  float up = smoothstep(-0.1, 0.9, n.y);
  float c = caustic(vWP.xz * 0.11 + vec2(0.0, uTime * 0.012), uTime * 0.55);
  col += uCausticColor * c * uCaustic * up * (0.35 + 0.65 * smoothstep(0.0, 12.0, vWP.y + 4.0));
  float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += uRim * fr * 0.28 * (0.5 + 0.5 * hemi);
  float fd = max(0.0, dist - uFogStart);
  float f = 1.0 - exp(-uFogDensity * uFogDensity * fd * fd);
  vec3 fogC = mix(uFogLow, uFogTop, clamp(-v.y * 1.4 + 0.55, 0.0, 1.0));
  col = mix(col, fogC, f);
  col = mix(col, uHazeColor, uHaze);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// a ShaderMaterial with the reef look; `shared` holds the uniforms every reef
// material reads (time, fog, haze), so one update drives all of them
export function reefMaterial(shared, { caustic = 1, emissive = 0, map = null, vertexColors = true, side = THREE.FrontSide, defines = {}, extra = {}, alphaTest = 0 } = {}) {
  const uniforms = { ...shared, uCaustic: { value: caustic }, uEmissive: { value: emissive }, ...extra };
  const d = { ...defines };
  if (map) { uniforms.map = { value: map }; d.USE_MAP = ''; }
  if (alphaTest) d.ALPHATEST = alphaTest.toFixed(3);
  return new THREE.ShaderMaterial({
    uniforms, defines: d, vertexShader: REEF_VERT, fragmentShader: REEF_FRAG,
    vertexColors, side, fog: false, lights: false,
  });
}

// soft round dot, for particles and bokeh
export function dotTexture(size = 64, ring = 0) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  if (ring) {
    grd.addColorStop(0, 'rgba(255,255,255,0.35)');
    grd.addColorStop(0.72, 'rgba(255,255,255,0.5)');
    grd.addColorStop(0.86, 'rgba(255,255,255,0.95)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
  } else {
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.4, 'rgba(255,255,255,0.55)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
  }
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// dispose everything under a root
export function disposeTree(root) {
  const seen = new Set();
  root.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      for (const u of Object.values(m.uniforms || {})) if (u?.value?.isTexture && !seen.has(u.value)) { seen.add(u.value); u.value.dispose(); }
      if (m.map && !seen.has(m.map)) { seen.add(m.map); m.map.dispose(); }
      m.dispose();
    }
  });
}

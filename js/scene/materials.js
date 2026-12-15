// Shared materials. Everything is soft and matte except glass and liquid.
import * as THREE from 'three';

export const COLORS = {
  table: 0x1b1426,
  tableEdge: 0x150f1e,
  body: 0x2b2336,       // power supply case
  bodyDark: 0x1a1522,
  sidePanel: 0x5e4880,  // muted purple side panel
  graphite: 0x2e2a33,
  wireRed: 0xb0544f,    // muted brick red, not pink
  wireBlack: 0x1d1922,
  metal: 0x9a95a3,
  glassTint: 0xd8ccef,
  liquid: 0x8f7cc0,
  water: 0x9d90c6,
  bag: 0xcdbde6,
  bagLabel: 0x6b5292,
  lav: 0xb9a3d6,
};

export function matte(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, ...opts });
}

// Glass and liquid fake a thick, refracting look without a transmission pass:
// they get more opaque and lighter where the surface turns away from the
// camera (Fresnel), so walls read as thick at the edges and rim and stay
// clear where you look straight through them. This also keeps every layer
// visible through every other layer (a transmission pass would hide the
// liquid behind the glass).
function fresnelize(mat, { min, max, power, rim }) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.fMin = { value: min };
    shader.uniforms.fMax = { value: max };
    shader.uniforms.fPow = { value: power };
    shader.uniforms.fRim = { value: new THREE.Color(rim) };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float fMin; uniform float fMax; uniform float fPow; uniform vec3 fRim;\nvoid main() {')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        {
          vec3 vdir = normalize(vViewPosition);
          float facing = abs(dot(normalize(normal), vdir));
          float fr = pow(1.0 - facing, fPow);
          float spec = max(max(gl_FragColor.r, gl_FragColor.g), gl_FragColor.b);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fRim, fr * 0.5);
          gl_FragColor.a = clamp(mix(fMin, fMax, fr) + smoothstep(0.3, 0.9, spec) * 0.75, 0.0, 1.0);
        }`);
  };
  mat.customProgramCacheKey = () => `fres-${min}-${max}-${power}-${rim}`;
  return mat;
}

export function glass({ tint = 0x2c2440, min = 0.035, max = 0.5, power = 2.4 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color: tint, roughness: 0.06, metalness: 0,
    clearcoat: 1, clearcoatRoughness: 0.08,
    envMapIntensity: 0.85, specularIntensity: 0.8,
    transparent: true, depthWrite: false, side: THREE.FrontSide,
  });
  return fresnelize(m, { min, max, power, rim: 0xd9cdea });
}

export function liquid({ color = COLORS.liquid, min = 0.11, max = 0.36, emissive = 0x35284f } = {}) {
  // a soft emissive base keeps the liquid the same gentle lavender from every side
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.3, metalness: 0, envMapIntensity: 0.4,
    emissive, emissiveIntensity: 1,
    transparent: true, depthWrite: false, side: THREE.FrontSide,
  });
  return fresnelize(m, { min, max, power: 1.8, rim: 0xc9b8e4 });
}

export function liquidSurface(color = 0xc6b6e6, opacity = 0.22) {
  return new THREE.MeshStandardMaterial({
    color, roughness: 0.25, metalness: 0, transparent: true, opacity,
    depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0.8,
  });
}

// Soft round contact shadow under objects that don't cast real shadows (glass).
let blobTex = null;
export function blobShadow(radius, strength = 0.55) {
  if (!blobTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(0,0,0,1)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.55)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: strength, depthWrite: false, color: 0x07040b })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.1;
  m.renderOrder = -1;
  m.userData.noPick = true;
  return m;
}

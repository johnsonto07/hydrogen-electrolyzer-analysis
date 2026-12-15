// A faint lavender glow that drifts slowly along each test lead while current
// flows. Kept dim on purpose: the bubbles are the thing to watch.
// The black lead carries electrons from the − post to the cathode; the red lead
// carries them from the anode back to the + post, so the two pulses run opposite
// ways along their cables (both cables are built post-to-clip).
import * as THREE from 'three';

export function addLeadPulse(lead, dir) {
  const uniforms = {
    uTime: { value: 0 },
    uAmp: { value: 0 },
    uDir: { value: dir },
    uGlow: { value: new THREE.Color(0xb9a3d6) },
  };
  const mat = lead.material;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying float vAlong;\nvoid main() {')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vAlong = uv.x;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uTime; uniform float uAmp; uniform float uDir; uniform vec3 uGlow;\nvarying float vAlong;\nvoid main() {')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float pf = fract(vAlong * 3.0 - uDir * uTime);
        float band = exp(-pow((pf - 0.5) / 0.09, 2.0));
        totalEmissiveRadiance += uGlow * band * uAmp * 0.32;`);
  };
  mat.customProgramCacheKey = () => 'leadPulse';
  mat.needsUpdate = true;
  return uniforms;
}

export function createLeadPulses(black, red) {
  const u = [addLeadPulse(black, 1), addLeadPulse(red, -1)];
  let phase = 0, amp = 0;
  return {
    uniforms: u,
    update(dt, I) {
      const k = Math.min(1, Math.max(0, I / 0.2));
      const target = k > 0.02 ? 0.35 + 0.65 * Math.sqrt(k) : 0;
      amp += (target - amp) * (1 - Math.exp(-dt * 2));
      phase += dt * (0.04 + 0.1 * k);           // slow: one band takes several seconds per third of a lead
      for (const x of u) { x.uTime.value = phase; x.uAmp.value = amp; }
    },
  };
}

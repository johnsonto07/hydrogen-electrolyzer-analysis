// Gas bubbles on the two graphite rods. They cling to the rod and grow for a
// moment, let go, wobble up the inverted tube and pop where the liquid meets the
// gas already collected at the top.
//
// Rates follow the model current: 2 electrons per H2 and 4 per O2, so the
// cathode (black clip, −) makes twice as many bubbles as the anode (red clip, +).
// The rate is kept low on purpose: the gas collected shows as the pocket at the
// top of each tube (apparatus.js gasPocket), and a crowd of bubbles would read
// as a tube already full of gas. With reduced motion there are fewer, slower
// bubbles and no wobble.
// Below about 3.1 V the current is tiny and there are essentially no bubbles.
// Above 5.5 V a share of the bubbles from the bottom of the rod drift outward
// and escape past the tube mouth to the beaker surface (gas that never gets measured).
import * as THREE from 'three';
import { GEO, levelY } from './apparatus.js';

const BUBBLES_PER_AMP_H2 = 70;    // bubbles per second per amp on the cathode (visual scale)
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function bubbleMaterial() {
  const m = new THREE.MeshStandardMaterial({
    color: 0xe9e2f4, emissive: 0x2c2440, roughness: 0.28, metalness: 0, envMapIntensity: 1.1,
    transparent: true,
  });
  // brighter, whiter rim so they read as round bubbles, not beads
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      float bFr = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.2);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.98, 0.96, 1.0), bFr * 0.65);
      gl_FragColor.a = mix(0.62, 0.97, bFr);   // see-through middle, solid rim`);
  };
  return m;
}

export function createBubbles({ electrodes, isMobile, getLevelMl }) {
  const caps = isMobile ? { cathode: 110, anode: 60 } : { cathode: 220, anode: 120 };
  const geo = new THREE.SphereGeometry(1, isMobile ? 10 : 14, isMobile ? 8 : 10);
  const mat = bubbleMaterial();
  const T = GEO.tube, rodR = GEO.rod.r, tubeIn = GEO.tubeRIn;

  const sets = electrodes.map((frame) => {
    const p = frame.userData.parts;
    const kind = p.side < 0 ? 'cathode' : 'anode';
    const cap = caps[kind];
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 8;   // after the liquid and tube glass, so the liquid doesn't wash them out
    mesh.userData.noPick = true;
    frame.add(mesh);
    // world "up" expressed in the electrode's tilted frame, for escaping bubbles
    const upLocal = new THREE.Vector3(0, 1, 0).applyQuaternion(frame.quaternion.clone().invert());
    return {
      frame, parts: p, kind, cap, mesh, upLocal, list: [], acc: 0,
      perAmp: kind === 'cathode' ? BUBBLES_PER_AMP_H2 : BUBBLES_PER_AMP_H2 / 2,
      rMin: kind === 'cathode' ? 0.07 : 0.08, rMax: kind === 'cathode' ? 0.14 : 0.16,
    };
  });

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qi = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  let time = 0;

  function spawn(set, escapeShare, immersed) {
    if (set.list.length >= set.cap) return;
    const B = set.parts.bub;      // the improved electrodes say where bubbles may form and go
    const escape = !B && Math.random() < escapeShare;
    const r = set.rMin + Math.random() * (set.rMax - set.rMin);
    // escaping bubbles start low on the rod, below the tube mouth
    const top = B ? B.spawnTop : Math.min(GEO.rod.len - 0.35, immersed, set.parts.liquidTop() - 0.4);
    const a = escape ? 0.2 + Math.random() * (T.mouthU - 0.5) : 0.25 + Math.random() * Math.max(0.2, top - 0.25);
    const th = Math.random() * Math.PI * 2;
    set.list.push({
      x: Math.cos(th) * (rodR + r * 0.8), y: a, z: Math.sin(th) * (rodR + r * 0.8),
      th, r, escape,
      mode: 0,                                 // 0 clinging/growing, 1 rising, 2 popping
      t: 0, cling: 0.25 + Math.random() * 0.45,
      speed: 2.6 + Math.random() * 1.6 + r * 10,  // cm/s; bigger bubbles rise a bit faster
      wob: 0.025 + Math.random() * 0.045, wf: 6 + Math.random() * 5, ph: Math.random() * 6.28,
      s: 0,
    });
  }

  function step(set, dt, surfaceY) {
    const L = set.list;
    const e = set.frame.matrixWorld.elements;
    const top = set.parts.liquidTop();
    let n = 0;
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      b.t += dt;
      if (b.mode === 0) {
        b.s = 0.35 + 0.65 * smooth(0, b.cling, b.t);
        const rr = rodR + b.r * b.s * 0.85;
        b.x = Math.cos(b.th) * rr; b.z = Math.sin(b.th) * rr;
        if (b.t >= b.cling) { b.mode = 1; b.t = 0; }
      } else if (b.mode === 1) {
        b.s = 1;
        if (!b.escape) {
          b.y += b.speed * dt * (reduceMotion.matches ? 0.6 : 1);
          // stay in the gap between rod and tube wall
          const rad = Math.hypot(b.x, b.z);
          const lo = rodR + b.r;
          const hi = set.parts.bub ? set.parts.bub.wallR(b.y) - b.r : b.y > T.mouthU - 0.3 ? tubeIn - b.r : 2;
          const want = Math.min(hi, Math.max(lo, rad + (Math.random() - 0.5) * 0.02));
          b.x *= want / rad; b.z *= want / rad;
          if (b.y + b.r >= top) { b.mode = 2; b.t = 0; }
        } else {
          // drift outward first, then rise straight up (world up) outside the tube
          const rad = Math.hypot(b.x, b.z);
          const out = rad < T.rOut + b.r + 0.08 ? 2.2 : 0;
          b.x += (b.x / rad) * out * dt + set.upLocal.x * b.speed * dt;
          b.y += set.upLocal.y * b.speed * dt * (out ? 0.35 : 1);
          b.z += (b.z / rad) * out * dt + set.upLocal.z * b.speed * dt;
          const r2 = Math.hypot(b.x, b.z), minR = T.rOut + b.r;
          if (b.y > T.mouthU - 0.25 && r2 < minR) { b.x *= minR / r2; b.z *= minR / r2; }
          const wy = e[1] * b.x + e[5] * b.y + e[9] * b.z + e[13];
          if (wy + b.r >= surfaceY) { b.mode = 2; b.t = 0; }
        }
      } else {
        b.s = 1 - smooth(0, 0.12, b.t);       // pop: shrink away quickly
        if (b.t >= 0.12) continue;             // gone
      }
      L[n++] = b;
    }
    L.length = n;

    // write instances, with a little side-to-side wobble while rising
    for (let i = 0; i < n; i++) {
      const b = L[i];
      const w = b.mode === 1 && !reduceMotion.matches ? b.wob : 0;
      const ph = time * b.wf + b.ph;
      pos.set(b.x + Math.sin(ph) * w, b.y, b.z + Math.cos(ph * 0.8) * w);
      const s = b.r * b.s;
      // a gentle squash while rising
      scl.set(s * (b.mode === 1 ? 1.06 : 1), s * (b.mode === 1 ? 0.92 : 1), s * (b.mode === 1 ? 1.06 : 1));
      m4.compose(pos, q, scl);
      set.mesh.setMatrixAt(i, m4);
    }
    set.mesh.count = n;
    set.mesh.instanceMatrix.needsUpdate = true;
  }

  return {
    // I: (eased) cell current in A, V: supply voltage
    update(dt, I, V) {
      time += dt;
      const gate = smooth(3.0, 3.35, V);               // essentially nothing below ~3.1 V
      const escapeShare = 0.25 * smooth(5.5, 6.5, V);  // some gas misses the tube at high voltage
      const levelMl = getLevelMl();
      const surfaceY = levelY(levelMl);
      // rod length under the beaker surface, measured along the tilted rod
      const immersed = (surfaceY - GEO.rodBaseY) / Math.cos(GEO.rod.tilt);
      for (const set of sets) {
        set.upLocal.set(0, 1, 0).applyQuaternion(qi.copy(set.frame.quaternion).invert());
        const rate = set.perAmp * I * gate * (reduceMotion.matches ? 0.4 : 1);
        set.acc += rate * dt * (0.4 + Math.random() * 1.2);   // uneven, like real nucleation
        while (set.acc >= 1) { set.acc -= 1; spawn(set, escapeShare, immersed); }
        step(set, dt, surfaceY);
      }
    },
    counts() { return sets.map((s) => s.list.length); },
    meshes: sets.map((s) => s.mesh),
  };
}

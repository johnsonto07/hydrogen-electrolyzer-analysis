// Screen passes for the intro: light shafts from the surface, tap ripples,
// vignette, a violet tint and a fade; and a separable blur for the moment the
// lab first comes into view out of focus.
import * as THREE from 'three';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const PostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 }, uRays: { value: 0 }, uAspect: { value: 1.6 },
    uSun: { value: new THREE.Vector2(0.84, 1.12) },
    uRayColor: { value: new THREE.Color(0.22, 0.82, 0.96) },
    uVignette: { value: 0.55 },
    uGrade: { value: 0 },
    uTint: { value: 0 }, uTintColor: { value: new THREE.Color(0.55, 0.42, 0.95) },
    uFade: { value: 0 }, uFadeColor: { value: new THREE.Color(0.02, 0.015, 0.035) },
    uRipples: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uRays, uAspect, uVignette, uTint, uFade, uGrade;
    uniform vec2 uSun;
    uniform vec3 uRayColor, uTintColor, uFadeColor;
    uniform vec4 uRipples[4];
    varying vec2 vUv;
    float n1(float x) { float i = floor(x), f = fract(x); float a = fract(sin(i * 91.3) * 47453.5), b = fract(sin((i + 1.0) * 91.3) * 47453.5); return mix(a, b, f * f * (3.0 - 2.0 * f)); }
    void main() {
      vec2 uv = vUv;
      vec2 off = vec2(0.0);
      float ringLight = 0.0;
      for (int i = 0; i < 4; i++) {
        vec4 r = uRipples[i];
        if (r.w <= 0.0) continue;
        vec2 d = (uv - r.xy) * vec2(uAspect, 1.0);
        float dist = length(d);
        float rad = 0.02 + r.z * 0.34;
        float w = 0.012 + r.z * 0.03;
        float life = 1.0 - smoothstep(0.35, 1.3, r.z);
        float k = exp(-pow((dist - rad) / w, 2.0)) * r.w * life;
        float k2 = exp(-pow((dist - rad * 0.62) / (w * 0.8), 2.0)) * r.w * life * 0.5;
        off += normalize(d + 1e-5) * (k - k2) * 0.01 / vec2(uAspect, 1.0);
        ringLight += k + k2 * 0.6;
      }
      vec4 c = texture2D(tDiffuse, uv - off);
      vec3 col = c.rgb;
      col += vec3(0.55, 0.85, 1.0) * ringLight * 0.09;
      if (uRays > 0.0) {
        vec2 d = (uv - uSun) * vec2(uAspect, 1.0);
        float ang = atan(d.x, -d.y);
        float r = length(d);
        float rays = n1(ang * 21.0 + uTime * 0.22) * n1(ang * 47.0 - uTime * 0.37 + 3.0);
        rays = pow(rays, 1.5) * (0.65 + 0.35 * n1(ang * 9.0 + uTime * 0.1));
        float fall = exp(-r * 1.05) * smoothstep(0.02, 0.3, r);
        col += uRayColor * (rays * fall * 0.9 + exp(-r * 2.6) * 0.12) * uRays;
      }
      vec2 vv = uv - 0.5;
      if (uGrade > 0.0) {
        // reef grade: more saturation and contrast, corners sink into cobalt
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 g = max(mix(vec3(l), col, 1.0 + 0.2 * uGrade), 0.0);
        g = 0.2 * pow(g / 0.2, vec3(1.0 + 0.16 * uGrade));
        float edge = smoothstep(0.22, 0.78, length(vv * vec2(1.0, 1.2)));
        g = mix(g, g * vec3(0.25, 0.5, 0.85), edge * 0.8 * uGrade);
        g *= 1.0 - 0.2 * uGrade;
        col = g;
      }
      col *= 1.0 - dot(vv, vv) * uVignette;
      col = mix(col, col * uTintColor * 1.55 + uTintColor * 0.1, uTint);
      col = mix(col, uFadeColor, uFade);
      gl_FragColor = vec4(col, c.a);
    }`,
};

// 9-tap gaussian along uDir (in UV units per tap step)
export const BlurShader = {
  uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(0, 0) } },
  vertexShader: VERT,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
    void main() {
      vec4 s = texture2D(tDiffuse, vUv) * 0.2270270270;
      s += texture2D(tDiffuse, vUv + uDir * 1.3846153846) * 0.3162162162;
      s += texture2D(tDiffuse, vUv - uDir * 1.3846153846) * 0.3162162162;
      s += texture2D(tDiffuse, vUv + uDir * 3.2307692308) * 0.0702702703;
      s += texture2D(tDiffuse, vUv - uDir * 3.2307692308) * 0.0702702703;
      gl_FragColor = s;
    }`,
};

import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uEnabled;
  uniform float uBrightness;
  uniform float uContent;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.03 + 13.1;
      a *= 0.5;
    }
    return v;
  }

  vec3 aurora(vec2 p, float t) {
    vec3 col = mix(vec3(0.012, 0.028, 0.06), vec3(0.026, 0.095, 0.14), smoothstep(0.1, 0.95, p.y));
    float stars = step(0.9965, hash(floor(p * vec2(190.0, 105.0)))) * smoothstep(0.55, 0.95, p.y);
    col += stars * vec3(0.75, 0.86, 1.0) * 0.8;

    float ribbon1 = 0.52 + 0.07 * sin(p.x * 6.4 + t * 0.26 + sin(p.x * 2.4) * 2.0) + 0.035 * sin(p.x * 13.0 - t * 0.18);
    float ribbon2 = 0.65 + 0.09 * sin(p.x * 4.2 - t * 0.17 + 1.7) + 0.03 * sin(p.x * 11.0 + t * 0.22);
    float band1 = smoothstep(0.115, 0.0, abs(p.y - ribbon1));
    float band2 = smoothstep(0.135, 0.0, abs(p.y - ribbon2));
    vec3 green = vec3(0.18, 0.95, 0.64);
    vec3 teal = vec3(0.22, 0.72, 1.0);
    vec3 violet = vec3(0.58, 0.38, 0.98);
    col += band1 * mix(green, teal, smoothstep(0.05, 0.95, p.x)) * 0.68;
    col += band2 * mix(teal, violet, smoothstep(0.15, 0.95, p.x)) * 0.48;
    col += smoothstep(0.36, 0.0, abs(p.y - ribbon1 - 0.11)) * vec3(0.05, 0.20, 0.17) * 0.5;

    float mountain = 0.25 + 0.06 * sin(p.x * 5.0 + 1.2) + 0.035 * sin(p.x * 11.0 + 0.5) + 0.018 * sin(p.x * 23.0 + 2.0);
    col = mix(col, vec3(0.008, 0.016, 0.027), smoothstep(mountain + 0.012, mountain - 0.004, p.y));

    float lake = smoothstep(0.23, 0.10, p.y);
    col += lake * vec3(0.02, 0.12, 0.16) * (0.65 + 0.25 * sin(p.y * 85.0 + t * 0.4));
    return col;
  }

  vec3 sunset(vec2 p, float t) {
    vec3 top = vec3(0.085, 0.05, 0.17);
    vec3 mid = vec3(0.62, 0.22, 0.27);
    vec3 low = vec3(1.0, 0.54, 0.25);
    vec3 col = mix(mid, top, smoothstep(0.35, 1.0, p.y));
    col = mix(low, col, smoothstep(0.18, 0.62, p.y));

    vec2 sunPos = vec2(0.66, 0.44 + 0.015 * sin(t * 0.12));
    float d = length((p - sunPos) * vec2(1.0, 0.72));
    float glow = smoothstep(0.34, 0.0, d);
    float disc = smoothstep(0.072, 0.052, d);
    col += glow * vec3(1.0, 0.43, 0.16) * 0.62;
    col += disc * vec3(1.5, 0.95, 0.55);

    float clouds = fbm(vec2(p.x * 3.0 + t * 0.015, p.y * 5.0 + 1.5));
    col += smoothstep(0.48, 0.8, clouds) * vec3(0.9, 0.38, 0.32) * 0.25 * smoothstep(0.22, 0.85, p.y);

    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float base = 0.37 - fi * 0.075 + 0.045 * sin(p.x * (5.0 + fi * 2.3) + fi * 2.1) + 0.022 * sin(p.x * (13.0 + fi * 4.0) + fi);
      float ridge = smoothstep(base + 0.011, base - 0.002, p.y);
      vec3 ridgeCol = mix(vec3(0.12, 0.055, 0.12), vec3(0.035, 0.022, 0.055), fi / 2.0);
      col = mix(col, ridgeCol, ridge);
    }

    float water = smoothstep(0.245, 0.13, p.y);
    vec3 waterCol = mix(vec3(0.35, 0.13, 0.12), vec3(1.0, 0.45, 0.22), smoothstep(0.06, 0.245, p.y));
    waterCol += (0.055 * sin(p.y * 95.0 + t * 0.55) + 0.03 * sin(p.x * 32.0 + p.y * 140.0)) * vec3(1.0, 0.5, 0.2);
    col = mix(col, waterCol, water * 0.82);
    return col;
  }

  void main() {
    vec2 p = vUv;
    vec3 col;
    if (uEnabled < 0.5) {
      vec3 off = vec3(0.0055, 0.007, 0.0095);
      float sheen = pow(max(0.0, 1.0 - length((p - vec2(0.28, 0.75)) * vec2(0.8, 1.35)) * 0.8), 3.0) * 0.028;
      col = off + vec3(0.55, 0.6, 0.68) * sheen;
      float edge = smoothstep(0.0, 0.03, p.x) * smoothstep(0.0, 0.03, 1.0 - p.x) * smoothstep(0.0, 0.03, p.y) * smoothstep(0.0, 0.03, 1.0 - p.y);
      col *= 0.55 + 0.45 * edge;
    } else {
      vec3 bright = mix(aurora(p, uTime), sunset(p, uTime), smoothstep(0.35, 0.65, uContent));
      float vig = 1.0 - 0.38 * pow(length((p - 0.5) * vec2(1.05, 1.15)) * 1.25, 2.0);
      col = bright * vig * mix(0.3, 1.0, uBrightness);
      col *= 0.992;
    }
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createTvMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'ASB_TV_DynamicScreen',
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uEnabled: { value: 0 },
      uBrightness: { value: 0.72 },
      uContent: { value: 1 },
    },
    toneMapped: true,
  });
}

import type { SurfaceSource } from '@zeroluck/board-kit-3d';

/** Old honey-coloured kaya: straight, narrow grain with a slow wave and a silky figure. */
export const KAYA: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 p = uv * 7.0;
    float bend = fbm(vec2(p.x * 0.5, p.y * 0.16) + 4.0) - 0.5;
    float x = p.x + bend * 0.9;
    float broad = fbm(vec2(x * 0.55, p.y * 0.05) + 11.0);
    float phase = x * 10.0 + broad * 3.0;
    float ring = fract(phase);
    // A growth ring darkens slowly and ends sharply.
    float late = smoothstep(0.1, 0.86, ring) * (1.0 - smoothstep(0.9, 1.0, ring));
    late *= 0.7 + 0.3 * noise(vec2(floor(phase) * 7.3, p.y * 0.25));
    float fibre = noise(vec2(x * 150.0, p.y * 2.6));
    float silk = fbm(vec2(p.x * 0.9 + bend, p.y * 2.6) + 30.0);
    float pool = 1.0 - smoothstep(0.1, 0.95, length((uv - vec2(0.40, 0.60)) * vec2(1.0, 0.92)));
    vec3 col = mix(vec3(0.330, 0.150, 0.043), vec3(0.262, 0.105, 0.027), broad);
    col = mix(col, vec3(0.150, 0.049, 0.011), late * 0.66);
    col *= 0.86 + 0.2 * fibre;
    col *= 0.7 + 0.62 * silk;
    // The light falls off towards the rim.
    col *= 0.62 + 0.56 * pool;
    rough = 0.40 + 0.12 * late - 0.16 * silk + 0.05 * fibre;
    return vec4(col, 0.1 * fibre - 0.12 * late);
  }`;

/** Figured dark mulberry for the bowls. */
export const MULBERRY: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 p = vec2(uv.x * 9.0, uv.y * 5.0);
    float bend = fbm(p * vec2(0.6, 0.9) + 2.0) - 0.5;
    float rings = fbm(vec2(p.x * 0.35, (p.y + bend * 1.6) * 5.0));
    float pores = noise(vec2(p.x * 14.0, (p.y + bend) * 60.0));
    vec3 col = mix(vec3(0.115, 0.034, 0.014), vec3(0.035, 0.011, 0.006), smoothstep(0.3, 0.7, rings));
    col *= 0.76 + 0.36 * pores;
    rough = 0.36 + 0.12 * rings;
    return vec4(col, 0.12 * rings + 0.06 * pores);
  }`;

/**
 * Lines let into the wood in ebony, drawn as one quad so that they stay crisp and
 * even at any size: a line never gets thinner than a pixel, it gets lighter.
 */
export const RULING = {
  vertex: /* glsl */ `
    varying vec2 vP;
    void main() {
      vP = position.xz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragment: /* glsl */ `
    uniform float uGap, uField;
    uniform vec3 uInk;
    varying vec2 vP;
    float ink(float d, float w, float px) {
      float wide = max(w, px * 0.62);
      return (1.0 - smoothstep(wide - px * 0.5, wide + px * 0.5, d)) * min(1.0, w / wide * 1.25);
    }
    void main() {
      vec2 px = fwidth(vP);
      vec2 g = vP / uGap;
      vec2 d = abs(g - floor(g + 0.5)) * uGap;
      vec2 a = abs(vP);
      float w = 0.0082;
      float over = uField + 0.012;
      vec2 edge = abs(a - uField);
      float inX = 1.0 - smoothstep(over - px.x, over + px.x, a.x);
      float inY = 1.0 - smoothstep(over - px.y, over + px.y, a.y);
      float line = max(ink(d.x, w, px.x), ink(d.y, w, px.y));
      line = max(line, max(ink(edge.x, w * 1.9, px.x), ink(edge.y, w * 1.9, px.y)));
      line *= inX * inY;
      // The groove's far lip catches the light.
      vec2 l = abs(g - floor(g + 0.5) - vec2(0.045, 0.045)) * uGap;
      float lip = max(ink(l.x, 0.005, px.x), ink(l.y, 0.005, px.y)) * inX * inY * (1.0 - line);
      float alpha = max(line * 0.9, lip * 0.16);
      vec3 colour = mix(vec3(0.75, 0.48, 0.24), uInk, step(lip * 0.16, line * 0.9));
      gl_FragColor = vec4(colour, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** A pinprick of light on every free crossing. */
export const DOT = 'a = 1.0 - smoothstep(0.02, 0.034, r);';
/** The stone placed last, marked on its crown. */
export const LATEST = 'a = 1.0 - smoothstep(0.046, 0.056, r);';
/** Ring round a stone of the winning line. */
export const LAUREL = 'a = band(r - 0.236, 0.016) + 0.22 * soft(r - 0.236, 0.04);';

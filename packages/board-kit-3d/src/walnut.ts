import type { SurfaceSource } from './surfaces';

/** Dark wood of every board's frame, stretched four to one along the grain. */
export const WALNUT: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 p = vec2(uv.x * 8.0, uv.y);
    float bend = fbm(vec2(p.x * 0.5, p.y * 1.5)) - 0.5;
    float rings = fbm(vec2(p.x * 0.35 + 5.0, (p.y + bend * 0.45) * 13.0));
    float pores = noise(vec2(p.x * 9.0, (p.y + bend * 0.3) * 150.0));
    float dark = smoothstep(0.35, 0.72, rings);
    vec3 col = mix(vec3(0.060, 0.030, 0.017), vec3(0.016, 0.009, 0.007), dark);
    col *= 0.72 + 0.4 * pores;
    rough = 0.40 + 0.15 * dark - 0.1 * pores;
    return vec4(col, 0.25 * rings + 0.12 * pores);
  }`;

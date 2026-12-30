import type { SurfaceSource } from '@zeroluck/board-kit-3d';

/** Dark blue marble of the playing surface. */
export const SLATE: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 p = uv * 5.0;
    vec2 warp = vec2(fbm(p * 0.7 + 3.1), fbm(p * 0.7 + 41.7)) - 0.5;
    float cloud = fbm(p * 0.8 + warp * 2.4);
    float ridge = 1.0 - abs(2.0 * fbm(p * 0.55 + warp * 3.2 + 9.0) - 1.0);
    float vein = pow(smoothstep(0.86, 1.0, ridge), 2.5) * smoothstep(0.42, 0.62, cloud);
    float thin = 1.0 - abs(2.0 * fbm(p * 1.5 - warp * 2.6 + 60.0) - 1.0);
    vein += 0.35 * pow(smoothstep(0.93, 1.0, thin), 2.0);
    float grain = noise(uv * 420.0);
    vec3 col = mix(vec3(0.0070, 0.0145, 0.0290), vec3(0.021, 0.038, 0.066), smoothstep(0.25, 0.75, cloud));
    col = mix(col, vec3(0.10, 0.17, 0.23), vein * 0.34);
    col *= 0.92 + 0.16 * grain;
    rough = 0.47 + 0.16 * (cloud - 0.5) + 0.06 * grain - 0.12 * vein;
    return vec4(col, cloud * 0.35 + 0.05 * grain + 0.1 * fbm(uv * 60.0));
  }`;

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

/** Not a surface but a light: the whole net of lines, lit steadily and by a wave from the centre. */
export const NET = /* glsl */ `
  vec2 m = abs(vP); float sq = max(m.x, m.y); float d = 9.0;
  for (int i = 1; i <= 3; i++) d = min(d, abs(sq - float(i)));
  if (sq > 1.0 && sq < 3.0) d = min(d, min(m.x, m.y));
  float across = band(d, 0.024) + 0.36 * soft(d, 0.1) + 0.1 * soft(d, 0.3);
  a = across * (uSteady + 1.5 * soft(sq - uGrow, 0.4)) * (1.0 - smoothstep(3.0, 3.4, sq));`;

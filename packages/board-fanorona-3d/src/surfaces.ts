import { MARKS, type SurfaceSource } from '@zeroluck/board-kit-3d';

/** Red marble, after the red earth of Madagascar where the game comes from. */
export const ROSSO: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 p = vec2(uv.x * 9.0, uv.y * 5.2);
    vec2 warp = vec2(fbm(p * 0.6 + 7.7), fbm(p * 0.6 + 37.1)) - 0.5;
    float cloud = fbm(p * 0.7 + warp * 2.6);
    float bed = fbm(vec2(p.x * 0.5 + p.y * 0.9, p.y * 1.9 - p.x * 0.7) + warp * 2.0 + 15.0);
    float ridge = 1.0 - abs(2.0 * fbm(p * 0.5 + warp * 3.0 + 50.0) - 1.0);
    float vein = pow(smoothstep(0.87, 1.0, ridge), 2.2) * smoothstep(0.35, 0.6, bed);
    float thin = 1.0 - abs(2.0 * fbm(p * 1.4 - warp * 2.2 + 80.0) - 1.0);
    vein += 0.3 * pow(smoothstep(0.93, 1.0, thin), 2.0);
    float grain = noise(uv * vec2(700.0, 420.0));
    vec3 col = mix(vec3(0.052, 0.011, 0.009), vec3(0.150, 0.034, 0.023), smoothstep(0.28, 0.72, cloud));
    col = mix(col, vec3(0.080, 0.026, 0.024), smoothstep(0.5, 0.75, bed) * 0.6);
    col = mix(col, vec3(0.46, 0.30, 0.24), vein * 0.42);
    col *= 0.9 + 0.2 * grain;
    rough = 0.44 + 0.18 * (cloud - 0.5) + 0.06 * grain - 0.1 * vein;
    return vec4(col, cloud * 0.35 + 0.06 * grain);
  }`;

/** A capsule around a row of men; `uSize.x` is its length plus 1. */
const CAPSULE = `
  float half_ = uSize.x * 0.5 - 1.0;
  float d = length(vec2(max(abs(vP.x) - half_, 0.0), vP.y)) - 0.485;`;

/** Marks of this board. Shapes differ, so colour is never the only cue. */
export const POINT_MARKS = {
  target: 'a = 0.95 * (1.0 - smoothstep(0.105, 0.135, r)) + 0.25 * soft(r, 0.26);',
  movable: 'a = band(r - 0.475, 0.014) * 0.9 + 0.22 * soft(r - 0.46, 0.06);',
  selected: MARKS.selected,
  /** The piece that may go on capturing: three arcs around a ring. */
  moving: `
    float third = abs(fract(atan(vP.x, vP.y) / 2.0943951 + 0.5) - 0.5);
    a = band(r - 0.545, 0.028) * smoothstep(0.13, 0.15, third) + band(r - 0.465, 0.012)
      + 0.3 * soft(max(r - 0.34, 0.0), 0.2);`,
  /** A point used in this turn: no way back. */
  spent: `
    a = band(r - 0.2, 0.016) + band(vP.x + vP.y, 0.016) * step(r, 0.2) + 0.12 * soft(r - 0.18, 0.08);`,
  aim: 'a = band(r - 0.3, 0.016) + 0.25 * soft(r - 0.28, 0.08);',
  arrived: 'a = 0.9 * band(r - 0.485, 0.014) + 0.14 * soft(r - 0.47, 0.08);',
  departed: 'a = band(r - 0.24, 0.013) + 0.1 * soft(r - 0.23, 0.07);',
  taken: `
    vec2 q = abs(vec2(vP.x + vP.y, vP.x - vP.y)) * 0.7071;
    a = max(band(q.x, 0.018) * step(q.y, 0.17), band(q.y, 0.018) * step(q.x, 0.17));`,
  halo: 'a = band(r - 0.48, 0.014) + 0.42 * soft(max(r - 0.34, 0.0), 0.17);',
  /** On a man the piece would push away: a solid double arrowhead. */
  push: `
    float bend = vP.x + abs(vP.y) * 0.9;
    float wide = step(abs(vP.y), 0.17);
    a = max(band(bend - 0.17, 0.045), band(bend + 0.02, 0.045)) * wide;`,
  /** On a man it would drag along: a hollow arrowhead on a long shaft, as if on a string. */
  pull: `
    float side = abs(vP.y);
    float head = max(side - (0.21 - vP.x) * 0.95, 0.03 - vP.x);
    a = band(head + 0.022, 0.022) * step(head, 0.02);
    a = max(a, band(vP.y, 0.024) * step(-0.24, vP.x) * step(vP.x, 0.03));`,
  /** Covers the middle of a man, so that an arrow on it can be read. */
  plate: 'a = 1.0 - smoothstep(0.255, 0.27, r);',
} as const;

/** Marks that come once and stretch. */
export const LONG_MARKS = {
  /** Men in front of the step, taken by approach: an unbroken outline. */
  approach: `${CAPSULE} a = band(d, 0.026) + 0.12 * step(d, 0.0) + 0.3 * soft(d, 0.07);`,
  /** Men behind the start, taken by withdrawal: a broken outline. */
  withdrawal: `${CAPSULE}
    float along = abs(vP.x) < half_ ? vP.x : sign(vP.x) * (half_ + 0.485 * atan(abs(vP.x) - half_, abs(vP.y)));
    a = band(d, 0.03) * step(0.42, fract(along * 4.0 + 0.21)) + 0.05 * step(d, 0.0);`,
  /** Arrowheads that run along a line of captured men, in the direction of the step. */
  sweep: `
    float x = vP.x + uSize.x * 0.5;
    float bend = abs(fract((vP.x + abs(vP.y) * 0.8) * 2.5) - 0.5);
    float head = soft(x - uGrow, 0.55) + 0.35 * step(x, uGrow);
    a = (1.0 - smoothstep(0.12, 0.17, bend)) * (1.0 - smoothstep(0.3, 0.4, abs(vP.y))) * head
      * smoothstep(0.0, 0.3, x) * smoothstep(0.0, 0.3, uSize.x - x);`,
  /** The whole net of lines, lit by a wave from the centre. */
  net: `
    vec2 m = abs(vP);
    vec2 g = abs(fract(vP + 0.5) - 0.5);
    float d = min(g.x, g.y);
    d = min(d, abs(mod(vP.x + vP.y + 1.0, 2.0) - 1.0) * 0.7071);
    d = min(d, abs(mod(vP.x - vP.y + 1.0, 2.0) - 1.0) * 0.7071);
    float inside = (1.0 - smoothstep(4.0, 4.04, m.x)) * (1.0 - smoothstep(2.0, 2.04, m.y));
    a = (band(d, 0.024) + 0.25 * soft(d, 0.08)) * (0.3 + 1.4 * soft(r - uGrow, 0.5)) * inside;`,
} as const;

/** One step of the unfinished turn, a dash with an arrowhead. Lengths are 1 or the diagonal. */
export const TRAIL = `
  float end = uSize.x * 0.5 - 0.62;
  a = band(vP.y, 0.03) * step(abs(vP.x), end) + 0.2 * soft(vP.y, 0.1) * step(abs(vP.x), end);
  float forth = end + 0.09 - vP.x;
  a = max(a, step(0.0, forth) * step(forth, 0.17) * (1.0 - smoothstep(-0.01, 0.01, abs(vP.y) - forth * 0.7)));`;

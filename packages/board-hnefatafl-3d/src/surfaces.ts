import { MARKS, type SurfaceSource } from '@zeroluck/board-kit-3d';

/**
 * The playing surface: oak marquetry. The grain turns from square to square, so
 * ranks and files can be followed without a loud chequer, and burnt lines part them.
 */
export const OAK: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 at = uv * 11.0;
    vec2 square = floor(at);
    vec2 in_ = at - square;
    float odd = mod(square.x + square.y, 2.0);
    vec2 g = odd > 0.5 ? in_ : in_.yx;
    float own = hash(square + 7.0);
    float other = hash(square * 1.7 + 31.0);
    g = g + vec2(own * 9.0, other * 9.0);
    float bend = fbm(vec2(g.x * 0.8, g.y * 1.3) + 3.0) - 0.5;
    float rings = fbm(vec2(g.x * 0.6 + 4.0, (g.y + bend * 0.5) * 9.0));
    float pores = noise(vec2(g.x * 7.0, (g.y + bend * 0.3) * 90.0));
    float dark = 0.7 * smoothstep(0.3, 0.74, rings);
    vec3 col = mix(vec3(0.225, 0.125, 0.052), vec3(0.120, 0.055, 0.021), dark);
    col *= 0.74 + 0.38 * pores;
    col *= odd > 0.5 ? 0.80 : 1.06;
    col *= 0.90 + 0.2 * own;
    vec2 e = min(in_, 1.0 - in_);
    float edge = min(e.x, e.y);
    float groove = 1.0 - smoothstep(0.010, 0.026, edge);
    float scorch = 1.0 - smoothstep(0.0, 0.12 + 0.05 * noise(at * 6.0), edge);
    col *= 1.0 - 0.38 * scorch * scorch;
    col = mix(col, vec3(0.010, 0.006, 0.004), groove);
    rough = 0.46 + 0.14 * dark - 0.08 * pores + 0.3 * groove;
    return vec4(col, 0.22 * rings + 0.16 * pores - 1.6 * groove);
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

/** Dark blue marble let into the throne and the corners. */
export const SLATE: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 p = uv * 2.2 + 13.0;
    vec2 warp = vec2(fbm(p * 0.7 + 3.1), fbm(p * 0.7 + 41.7)) - 0.5;
    float cloud = fbm(p * 0.8 + warp * 2.4);
    float ridge = 1.0 - abs(2.0 * fbm(p * 0.8 + warp * 3.2 + 9.0) - 1.0);
    float vein = pow(smoothstep(0.84, 1.0, ridge), 2.0);
    vec3 col = mix(vec3(0.0080, 0.0170, 0.0340), vec3(0.024, 0.044, 0.076), smoothstep(0.25, 0.75, cloud));
    col = mix(col, vec3(0.12, 0.20, 0.26), vein * 0.4);
    rough = 0.36 + 0.14 * (cloud - 0.5);
    return vec4(col, cloud * 0.3);
  }`;

const SQUARE = 'vec2 m = abs(vP); float sq = max(m.x, m.y) - 0.5;';

/** Marks of this board, for `Field`. Shapes differ, so colour is never the only cue. */
export const SQUARE_MARKS = {
  /** An empty square the picked piece can go to. */
  target: 'a = 0.95 * (1.0 - smoothstep(0.115, 0.145, r)) + 0.25 * soft(r, 0.26);',
  /** A corner the king can reach: this move wins. */
  goal: `${SQUARE}
    a = band(sq + 0.07, 0.03) + 0.6 * soft(min(sq + 0.07, 0.0), 0.22) * step(sq, 0.0);
    a = max(a, 1.0 - smoothstep(0.115, 0.145, r));`,
  /** One of the player's own pieces that can move. */
  movable: 'a = band(r - 0.445, 0.014) * 0.9 + 0.2 * soft(r - 0.43, 0.06);',
  selected: MARKS.selected,
  /** The square under the pointer. */
  aim: `${SQUARE} a = band(sq + 0.05, 0.018) + 0.22 * soft(min(sq + 0.05, 0.0), 0.16) * step(sq, 0.0);`,
  arrived: `${SQUARE}
    float corner = step(0.24, min(m.x, m.y));
    a = band(sq + 0.055, 0.022) * corner + 0.1 * soft(sq + 0.055, 0.07);`,
  departed: MARKS.departed,
  /** Where a man was taken. */
  taken: `
    vec2 d = abs(vec2(vP.x + vP.y, vP.x - vP.y)) * 0.7071;
    a = max(band(d.x, 0.02) * step(d.y, 0.2), band(d.y, 0.02) * step(d.x, 0.2)) + 0.16 * soft(r, 0.22);`,
  halo: 'a = band(r - 0.46, 0.014) + 0.34 * soft(max(r - 0.32, 0.0), 0.17);',
  /** The way of the last move, a row of dots from end to end. */
  path: `
    float d = length(vec2(fract(vP.x * 4.0 - 0.5) - 0.5, vP.y * 4.0)) / 4.0;
    a = (1.0 - smoothstep(0.024, 0.038, d)) * step(abs(vP.x), uSize.x * 0.5 - 0.02);`,
} as const;

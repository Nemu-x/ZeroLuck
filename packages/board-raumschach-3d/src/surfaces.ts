import { MARKS, type SurfaceSource } from '@zeroluck/board-kit-3d';

/** Columns of cells in the baked surface: one more than a plate has, see `PLATE`. */
export const COLUMNS = 6;

/**
 * Two kinds of glass set in hairlines of brass. Neighbours differ in colour in all
 * three directions, so every other level starts one column further along.
 */
export const PLATE: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 at = uv * vec2(6.0, 5.0);
    vec2 cell = floor(at);
    vec2 in_ = at - cell;
    float dark = 1.0 - mod(cell.x + cell.y, 2.0);
    float own = hash(cell + 11.0);
    vec2 p = at * 0.62 + own * 13.0;
    vec2 warp = vec2(fbm(p + 3.1), fbm(p + 41.7)) - 0.5;
    float cloud = fbm(p * 1.3 + warp * 2.2);
    float ridge = 1.0 - abs(2.0 * fbm(p * 0.9 + warp * 2.6 + 9.0) - 1.0);
    float vein = pow(smoothstep(0.80, 1.0, ridge), 2.0);
    vec3 night = mix(vec3(0.020, 0.052, 0.082), vec3(0.042, 0.098, 0.132), smoothstep(0.25, 0.75, cloud));
    night = mix(night, vec3(0.13, 0.27, 0.30), vein * 0.5);
    vec3 frost = mix(vec3(0.165, 0.235, 0.250), vec3(0.265, 0.340, 0.345), smoothstep(0.2, 0.8, cloud));
    frost = mix(frost, vec3(0.42, 0.50, 0.48), vein * 0.45);
    vec3 col = mix(frost, night, dark) * (0.92 + 0.16 * own);
    vec2 e = min(in_, 1.0 - in_);
    float edge = min(e.x, e.y);
    // Light gathers near the cut edges of glass.
    col *= 0.94 + 0.34 * exp(-edge * edge / 0.006);
    float seam = 1.0 - smoothstep(0.012, 0.020, edge);
    col = mix(col, vec3(0.30, 0.19, 0.075), seam);
    rough = mix(mix(0.46, 0.36, dark) + 0.12 * (cloud - 0.5), 0.35, seam);
    return vec4(col, 0.10 * cloud + 0.5 * seam);
  }`;

const SQUARE = 'vec2 m = abs(vP); float sq = max(m.x, m.y) - 0.5;';

/** Marks of this board, for `Field`. Shapes differ, so colour is never the only cue. */
export const CELL_MARKS = {
  /** An empty cell the picked piece can go to. */
  target: 'a = 0.96 * (1.0 - smoothstep(0.135, 0.165, r)) + 0.32 * soft(r, 0.27);',
  /** An enemy the picked piece can take. */
  capture: `
    float q = abs(fract(atan(vP.y, vP.x) / 1.5707963) - 0.5);
    a = band(r - 0.455, 0.036) * smoothstep(0.10, 0.13, q) + 0.25 * soft(r - 0.44, 0.1);`,
  /** One of the player's own pieces that can move. */
  movable: 'a = band(r - 0.445, 0.014) * 0.9 + 0.2 * soft(r - 0.43, 0.06);',
  selected: MARKS.selected,
  /** The cell under the pointer. */
  aim: `${SQUARE} a = band(sq + 0.06, 0.022) + 0.22 * soft(min(sq + 0.06, 0.0), 0.16) * step(sq, 0.0);`,
  arrived: `${SQUARE}
    float corner = step(0.22, min(m.x, m.y));
    a = band(sq + 0.055, 0.026) * corner + 0.1 * soft(sq + 0.055, 0.07);`,
  departed: MARKS.departed,
  /** The king in check: a ring with teeth that point at him. */
  check: `
    float q = abs(fract(atan(vP.y, vP.x) / 0.7853982) - 0.5);
    float teeth = step(r, 0.62) * step(0.47, r) * (1.0 - smoothstep(0.0, 0.03, q * 0.7853982 * r - (r - 0.45) * 0.62));
    a = max(band(r - 0.455, 0.024), teeth) + 0.5 * soft(max(r - 0.3, 0.0), 0.26);`,
  halo: 'a = band(r - 0.46, 0.014) + 0.34 * soft(max(r - 0.32, 0.0), 0.17);',
} as const;

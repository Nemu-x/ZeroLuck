import type { SurfaceSource } from '@zeroluck/board-kit-3d';

/** Weathered blue-green stone of the cells, lighter than the stones of the second player. */
export const SHALE: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 p = uv * 6.0;
    vec2 warp = vec2(fbm(p * 0.8 + 11.3), fbm(p * 0.8 + 53.9)) - 0.5;
    float cloud = fbm(p + warp * 2.0);
    float layer = fbm(vec2(p.x * 0.7 + p.y * 0.4, p.y * 2.6 - p.x * 1.4) + warp * 1.7 + 30.0);
    float ridge = 1.0 - abs(2.0 * fbm(p * 0.7 + warp * 2.8 + 70.0) - 1.0);
    float vein = pow(smoothstep(0.9, 1.0, ridge), 2.0);
    float grain = noise(uv * 520.0);
    vec3 col = mix(vec3(0.020, 0.040, 0.058), vec3(0.046, 0.080, 0.102), smoothstep(0.28, 0.72, cloud));
    col = mix(col, vec3(0.034, 0.070, 0.072), smoothstep(0.45, 0.75, layer) * 0.7);
    col = mix(col, vec3(0.17, 0.22, 0.23), vein * 0.4);
    col *= 0.88 + 0.24 * grain;
    rough = 0.5 + 0.2 * (cloud - 0.5) + 0.08 * grain;
    return vec4(col, cloud * 0.3 + layer * 0.25 + 0.06 * grain);
  }`;

/** Old ivory of the first player's edges: cream with a fine, long grain. */
export const BONE: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 p = uv * 7.0;
    float bend = fbm(p * 0.9) - 0.5;
    float grain = fbm(vec2(p.x * 1.2 + p.y * 0.6, (p.y - p.x * 0.4 + bend * 0.7) * 11.0));
    float age = fbm(p * 1.7 + 21.0);
    vec3 col = mix(vec3(0.80, 0.70, 0.52), vec3(0.62, 0.48, 0.30), smoothstep(0.42, 0.72, grain) * 0.55);
    col *= 0.86 + 0.24 * age;
    rough = 0.38 + 0.2 * (grain - 0.5);
    return vec4(col, grain * 0.4);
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

/** Distance from the outline of a cell, negative inside. */
const HEX = 'vec2 h = abs(vP); float hex = max(h.x, h.x * 0.5 + h.y * 0.8660254) - 0.5;';

/** Marks of this board, for `Field`. Shapes differ, so colour is never the only cue. */
export const CELL_MARKS = {
  /** A cell that can be played. */
  target: 'a = 1.0 - smoothstep(0.07, 0.105, r) + 0.1 * soft(r, 0.22);',
  /** The cell under the pointer, or picked. */
  aim: `${HEX} a = band(hex + 0.045, 0.02) + 0.3 * soft(min(hex + 0.05, 0.0), 0.16) * step(hex, 0.0);`,
  /** Under the stone that was played last. */
  arrived: `${HEX} a = band(hex + 0.03, 0.026) + 0.12 * soft(hex + 0.03, 0.07);`,
  /** Where a swapped stone came from: a broken outline. */
  departed: `${HEX}
    float turn = fract(atan(vP.y, vP.x) / 1.0471976);
    a = band(hex + 0.09, 0.018) * smoothstep(0.22, 0.27, abs(turn - 0.5) + 0.1);`,
  /** Two arrows chasing each other around a stone that may be taken over. */
  swap: `
    float angle = atan(vP.y, vP.x);
    float half_ = mod(angle + 3.1415927, 3.1415927);
    float body = band(r - 0.29, 0.03) * step(0.55, half_) * step(half_, 2.75);
    vec2 q = vP * (angle < 0.0 ? -1.0 : 1.0);
    vec2 tip = q - vec2(cos(0.55), sin(0.55)) * 0.29;
    vec2 way = vec2(sin(0.55), -cos(0.55));
    float forth = dot(tip, way);
    float wide = abs(dot(tip, vec2(way.y, -way.x)));
    float head = step(0.0, forth) * (1.0 - smoothstep(-0.008, 0.008, wide - 0.095 + forth * 0.75));
    a = max(body, head) + 0.12 * soft(r - 0.29, 0.08);`,
  /** Winning stones light their cells. */
  halo: `${HEX} a = 0.8 * band(hex + 0.03, 0.028) + 0.3 * soft(hex + 0.03, 0.1);`,
  /** The thread that runs over the winning stones, from one to the next. */
  thread: `
    float d = length(vec2(max(abs(vP.x) - 0.5, 0.0), vP.y));
    a = band(d, 0.045) + 0.22 * soft(d, 0.1);`,
  /** The mirror line of a swap. */
  axis: `
    float ends = 1.0 - smoothstep(0.7, 1.0, abs(vP.x) / (uSize.x * 0.5));
    float dash = smoothstep(0.2, 0.24, abs(fract(vP.x * 1.4) - 0.5));
    a = (band(vP.y, 0.028) * dash + 0.25 * soft(vP.y, 0.16)) * ends;`,
} as const;

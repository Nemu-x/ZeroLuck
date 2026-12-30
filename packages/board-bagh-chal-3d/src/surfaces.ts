import type { SurfaceSource } from '@zeroluck/board-kit-3d';

/** Half the world size that one copy of the stone covers. */
export const STONE_SPAN = 3.62;

/** Warm red-brown temple stone. Around the centre a lotus is cut into it, and beads run along the rim. */
export const STONE: SurfaceSource = /* glsl */ `
  float petals(vec2 p, float count, float inner, float outer, float turn) {
    float r = length(p);
    float sector = 6.2831853 / count;
    float a = mod(atan(p.y, p.x) + turn, sector) - sector * 0.5;
    float along = (r - inner) / (outer - inner);
    float rise = clamp(along, 0.0, 1.0);
    // Leaf shape: widest below the middle, drawn out to a point.
    float half_width = sector * 0.5 * (inner + (outer - inner) * 0.45) * pow(sin(3.14159 * pow(rise, 0.78)), 0.8) * 1.06;
    float d = abs(a) * r - half_width;
    float body = smoothstep(0.0, -0.03, d) * step(0.0, along) * step(along, 1.0);
    float rib = smoothstep(0.012, 0.0, abs(a) * r) * smoothstep(0.95, 0.6, along);
    float bowl = smoothstep(-0.13, 0.0, d);
    return body * (0.62 + 0.38 * max(bowl, rib));
  }
  vec4 surface(vec2 uv, out float rough) {
    vec2 at = (uv - 0.5) * 7.24;
    vec2 p = uv * 5.0;
    vec2 warp = vec2(fbm(p * 0.6 + 3.1), fbm(p * 0.6 + 41.7)) - 0.5;
    float cloud = fbm(p * 0.7 + warp * 2.0);
    float strata = fbm(vec2(p.x * 0.7 + warp.x, p.y * 3.4 + warp.y * 5.0) + 12.0);
    float grain = noise(uv * 520.0);
    float speck = smoothstep(0.80, 0.95, noise(uv * 190.0 + 7.0));

    float carved = petals(at, 8.0, 0.2, 0.68, 0.0);
    carved = max(carved, 0.85 * petals(at, 16.0, 0.6, 1.04, 0.19635) * step(carved, 0.01));
    float rim = max(abs(at.x), abs(at.y));
    vec2 bead = vec2(fract(at.x / 0.18) - 0.5, fract(at.y / 0.18) - 0.5);
    float side = abs(at.x) > abs(at.y) ? bead.y : bead.x;
    float beads = 1.0 - smoothstep(0.03, 0.062, length(vec2(side * 0.18, rim - 3.44)));
    float grooves = 1.0 - smoothstep(0.004, 0.016, abs(abs(rim - 3.44) - 0.095));
    float cut = max(carved, beads * step(rim, 3.55));

    vec3 col = mix(vec3(0.050, 0.034, 0.029), vec3(0.108, 0.079, 0.066), smoothstep(0.28, 0.72, cloud));
    col = mix(col, vec3(0.135, 0.092, 0.070), 0.45 * smoothstep(0.52, 0.72, strata));
    col *= 0.86 + 0.24 * grain;
    col += vec3(0.05, 0.035, 0.024) * speck * 0.35;
    col *= 1.0 + 0.75 * cut - 0.6 * grooves;
    float hollow = (1.0 - carved) * smoothstep(1.06, 1.0, length(at));
    col *= 1.0 - 0.42 * hollow;
    rough = 0.62 + 0.12 * (cloud - 0.5) + 0.1 * grain - 0.12 * cut;
    return vec4(col, cloud * 0.25 + 0.05 * grain + 1.5 * cut - 0.6 * grooves);
  }`;

/** Dark sal wood. A chain of cut petals follows the crown of the frame, as on Newar window frames. */
export const CARVED: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 p = vec2(uv.x * 8.0, uv.y);
    float bend = fbm(vec2(p.x * 0.5, p.y * 1.5)) - 0.5;
    float rings = fbm(vec2(p.x * 0.4 + 5.0, (p.y + bend * 0.4) * 15.0));
    float pores = noise(vec2(p.x * 10.0, (p.y + bend * 0.3) * 160.0));

    // The band lies on the flat top of the moulding, v 0.13 to 0.39.
    float v = (p.y - 0.255) / 0.105;
    float u = p.x / 0.25;
    float lobe = abs(fract(u) - 0.5) * 2.0;
    float arch = sqrt(max(0.0, 1.0 - lobe * lobe)) * 1.7 - 0.8;
    float inside = smoothstep(0.0, 0.16, arch - v) * smoothstep(-1.0, -0.82, v);
    float core = smoothstep(0.0, 0.2, arch * 0.62 - 0.36 - v) * smoothstep(-0.72, -0.5, v);
    float between = 1.0 - smoothstep(0.1, 0.2, length(vec2((lobe - 1.0) * 0.72, v - 0.62)));
    float carved = max(inside * (1.0 - 0.6 * core), between) * step(abs(v), 1.0);
    float band = step(abs(v), 1.0);
    float edge = 1.0 - smoothstep(0.03, 0.12, abs(abs(v) - 1.12));

    float dark = smoothstep(0.35, 0.72, rings);
    vec3 col = mix(vec3(0.058, 0.021, 0.0095), vec3(0.018, 0.0072, 0.0045), dark);
    col *= 0.75 + 0.4 * pores;
    col *= mix(1.0, 0.32 + 1.5 * carved, band);
    col *= 1.0 - 0.7 * edge;
    rough = 0.44 + 0.14 * dark - 0.1 * pores + 0.18 * band * (1.0 - carved);
    return vec4(col, 0.16 * rings + 0.08 * pores + 0.75 * carved * band - 0.4 * edge);
  }`;

/** A light, not a surface: every line of the board, lit steadily and by a wave from the centre. */
export const NET = /* glsl */ `
  vec2 g = vP / 1.5; vec2 m = abs(g);
  float inside = step(max(m.x, m.y), 2.03);
  float straight = min(abs(g.x - floor(g.x + 0.5)), abs(g.y - floor(g.y + 0.5)));
  float s = g.x + g.y; float t = g.x - g.y;
  float slant = min(abs(s - 2.0 * floor(s * 0.5 + 0.5)), abs(t - 2.0 * floor(t * 0.5 + 0.5))) * 0.7071;
  float d = min(straight, slant) * 1.5;
  float across = band(d, 0.022) + 0.32 * soft(d, 0.09) + 0.08 * soft(d, 0.26);
  a = across * inside * (uSteady + 1.5 * soft(length(vP) - uGrow, 0.5));`;

/** A tiger's own ground: an eight-sided ring like its foot, so it never looks like a goat's. */
export const DEN = /* glsl */ `
  vec2 m = abs(vP); float d = max(max(m.x, m.y), (m.x + m.y) * 0.7071);
  a = band(d - 0.6, 0.014) * 0.95 + 0.26 * soft(d - 0.57, 0.08);`;

/** The same ground with a second ring and light inside: the tiger that is picked up, or has won. */
export const DEN_SELECTED = /* glsl */ `
  vec2 m = abs(vP); float d = max(max(m.x, m.y), (m.x + m.y) * 0.7071);
  a = band(d - 0.6, 0.02) + 0.6 * band(d - 0.69, 0.008) + 0.42 * soft(max(d - 0.42, 0.0), 0.24);`;

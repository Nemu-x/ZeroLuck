import { type FieldStyle, type MenStyle, WORLD_STYLES, type WorldStyle } from '@zeroluck/engine';
import type { Studio } from './materials';
import type { FieldDress, MenDress } from './styles';

export type WorldName = WorldStyle;

export const isWorld = (style: FieldStyle | MenStyle): style is WorldName =>
  (WORLD_STYLES as readonly string[]).includes(style);

/** What a field has beyond its stone if it is a whole world. */
export interface World {
  readonly name: WorldName;
  /** What everything fades into. */
  readonly background: string;
  readonly room: Studio;
  /** Share of metal in the field. */
  readonly metalness: number;
  /** Light the field gives off, as a share of its colour. */
  readonly glow: number;
  readonly casing: {
    /** GLSL like that of a field, for the frame: x runs along it. */
    readonly ground: string;
    readonly metalness: number;
    readonly shine: number;
  };
  /** The frame is a round pipe instead of a moulding. */
  readonly pipe: boolean;
  /** Light given off by the metal. */
  readonly beam?: string;
}

const lamps = (key: string, side: string, back: string, power = 1): Studio['lamps'] => [
  { size: [9, 6], at: [-8, 7, 3], colour: key, power: 5 * power },
  { size: [2, 9], at: [10, 4, -1], colour: side, power: 4 * power },
  { size: [2, 9], at: [-10, 3.5, 1], colour: key, power: 2.6 * power },
  { size: [14, 1.6], at: [2, 2.4, -11], colour: back, power: 4 * power },
  { size: [6, 2], at: [1, 5, 10], colour: key, power: 2.4 * power },
];

export const WORLD_FIELDS: Readonly<Record<WorldName, FieldDress>> = {
  /** Riveted iron plates, copper pipes and gears that turn beside the board. */
  steampunk: {
    ground: /* glsl */ `
      vec3 ground(vec2 p, out float rough) {
        vec2 cell = floor(p / 1.25), f = fract(p / 1.25) - 0.5;
        vec2 rim = (0.5 - abs(f)) * 1.25;
        float seam = 1.0 - smoothstep(0.006, 0.02, min(rim.x, rim.y));
        float rivet = 1.0 - smoothstep(0.026, 0.036, length(rim - 0.1));
        float brushed = noise(vec2(p.x * 4.0, p.y * 150.0));
        float worn = fbm(p * 1.5 + 3.0), fine = fbm(p * 6.0);
        vec3 col = mix(vec3(0.075, 0.074, 0.076), vec3(0.165, 0.158, 0.146), hash(cell + 4.0) * 0.55 + worn * 0.5) * (0.74 + 0.46 * brushed);
        float rust = smoothstep(0.6, 0.78, worn + 0.25 * fine);
        col = mix(col, vec3(0.150, 0.062, 0.026) * (0.5 + 0.8 * fine), rust * 0.75);
        rough = mix(0.46, 0.85, rust) + 0.12 * (brushed - 0.5);
        col = mix(col, vec3(0.62, 0.38, 0.17), rivet);
        return col * (1.0 - 0.78 * seam);
      }`,
    frame: [1, 1, 1],
    metal: { color: '#d2793f', roughness: 0.27, shine: 1.9 },
    ink: '#d58a50',
    glass: '#ffb45e',
    world: {
      name: 'steampunk',
      background: '#1a120b',
      room: { room: [0.06, 0.05, 0.042], lamps: lamps('#fff0da', '#ffc98c', '#ffe2ba') },
      metalness: 0.55,
      glow: 0,
      casing: {
        ground: /* glsl */ `
          vec3 ground(vec2 p, out float rough) {
            float worn = fbm(p * vec2(9.0, 5.0));
            float band = 1.0 - smoothstep(0.035, 0.042, abs(fract(p.x * 4.0) - 0.5));
            rough = 0.26 + 0.34 * worn;
            vec3 brass = vec3(0.440, 0.245, 0.075) * (0.4 + 0.9 * worn);
            return mix(brass, vec3(0.560, 0.190, 0.075), band);
          }`,
        metalness: 1,
        shine: 1.9,
      },
      pipe: true,
    },
  },
  /** A nebula under glass among asteroids. */
  orbit: {
    ground: /* glsl */ `
      vec3 ground(vec2 p, out float rough) {
        vec2 warp = vec2(fbm(p * 0.45 + 3.0), fbm(p * 0.45 + 47.0));
        float blue = fbm(p * 0.75 + warp * 2.1 + 10.0);
        float red = fbm(p * 0.9 - warp * 2.0 + 30.0);
        vec3 col = vec3(0.006, 0.008, 0.018);
        col += vec3(0.022, 0.044, 0.150) * smoothstep(0.36, 0.78, blue);
        col += vec3(0.170, 0.060, 0.040) * smoothstep(0.50, 0.80, red) * 0.75;
        col += vec3(0.008, 0.070, 0.085) * smoothstep(0.45, 0.80, warp.x) * 0.5;
        vec2 cell = floor(p * 11.0), f = fract(p * 11.0) - 0.5;
        float chance = hash(cell + 5.0);
        vec2 off = (vec2(hash(cell + 1.0), hash(cell + 2.0)) - 0.5) * 0.7;
        float star = step(0.72, chance) * smoothstep(0.085 * chance, 0.0, length(f - off));
        rough = 0.3;
        return col + vec3(0.95, 0.90, 0.80) * star;
      }`,
    frame: [1, 1, 1],
    metal: { color: '#e9c988', roughness: 0.3, shine: 1.8 },
    ink: '#ffe3ac',
    glass: '#8fb4ff',
    world: {
      name: 'orbit',
      background: '#05060c',
      room: { room: [0.02, 0.026, 0.05], lamps: lamps('#fff3dc', '#8fa8ff', '#9db4ff', 0.9) },
      metalness: 0,
      glow: 0.6,
      casing: {
        ground: /* glsl */ `
          vec3 ground(vec2 p, out float rough) {
            float worn = fbm(p * vec2(6.0, 4.0));
            float tick = 1.0 - smoothstep(0.03, 0.05, abs(fract(p.x * 24.0) - 0.5));
            rough = 0.2 + 0.18 * worn;
            return vec3(0.640, 0.390, 0.120) * (0.75 + 0.4 * worn) * (1.0 - 0.8 * tick * step(0.16, p.y - floor(p.y / 0.37) * 0.37));
          }`,
        metalness: 1,
        shine: 2,
      },
      pipe: true,
      beam: '#8a6a34',
    },
  },
  /** A square in a city at night, with traffic on its lines. */
  city: {
    ground: /* glsl */ `
      vec3 ground(vec2 p, out float rough) {
        vec2 f = abs(fract(p * 2.4) - 0.5);
        float joint = smoothstep(0.468, 0.49, max(f.x, f.y));
        float grain = noise(p * 70.0);
        float wet = smoothstep(0.50, 0.64, fbm(p * 1.1 + 6.0));
        vec3 col = mix(vec3(0.058, 0.066, 0.078), vec3(0.092, 0.102, 0.116), hash(floor(p * 2.4) + 1.0)) * (0.78 + 0.36 * grain);
        rough = mix(0.68, 0.16, wet);
        return col * (1.0 - 0.45 * joint) * (1.0 - 0.4 * wet);
      }`,
    frame: [1, 1, 1],
    metal: { color: '#dfe7ec', roughness: 0.5, shine: 1 },
    ink: '#ffd23e',
    glass: '#59d3ff',
    world: {
      name: 'city',
      background: '#0b0f15',
      room: { room: [0.028, 0.036, 0.05], lamps: lamps('#ffe9cc', '#8fd0ff', '#ffc98c', 0.95) },
      metalness: 0,
      glow: 0,
      casing: {
        ground: /* glsl */ `
          vec3 ground(vec2 p, out float rough) {
            vec2 q = vec2(p.x * 72.0, p.y * 17.0);
            vec2 f = abs(fract(q) - 0.5);
            float pane = step(f.x, 0.33) * step(f.y, 0.3) * step(0.38, p.y - floor(p.y / 0.37) * 0.37 + 0.37 * step(0.37, p.y));
            float on = step(0.8, hash(floor(q) + 3.0));
            rough = mix(0.62, 0.2, pane);
            return mix(vec3(0.050, 0.056, 0.066), mix(vec3(0.02, 0.028, 0.038), vec3(0.62, 0.36, 0.14), on), pane);
          }`,
        metalness: 0,
        shine: 1,
      },
      pipe: false,
    },
  },
};

export const WORLD_MEN: Readonly<Record<WorldName, MenDress>> = {
  steampunk: {
    sides: [
      { color: '#e6b45a', roughness: 0.26, metalness: 1, shine: 2 },
      { color: '#22262b', roughness: 0.36, metalness: 0.85, shine: 1.4 },
    ],
    inlay: '#d0602f',
    beast: { color: '#c8622f', roughness: 0.3, metalness: 0.95, shine: 2 },
  },
  orbit: {
    sides: [
      { color: '#f4dfb4', roughness: 0.46 },
      { color: '#343a4d', roughness: 0.82 },
    ],
    inlay: '#8fb4ff',
    beast: { color: '#c9583a', roughness: 0.5, metalness: 0.1 },
  },
  city: {
    sides: [
      { color: '#eef3f6', roughness: 0.24 },
      { color: '#13161b', roughness: 0.28, metalness: 0.5, shine: 1.3 },
    ],
    inlay: '#ff7a3c',
    beast: { color: '#ff8a2a', roughness: 0.26, metalness: 0.4, shine: 1.4 },
  },
};

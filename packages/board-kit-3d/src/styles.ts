import type { FieldStyle, Look, MenStyle, Side } from '@zeroluck/engine';
import type { SurfaceSource } from './surfaces';
import { type World, WORLD_FIELDS, WORLD_MEN } from './worlds';

/** What every board wears unless the player chose something else. */
export const CLASSIC: Look = { field: 'classic', men: 'classic' };

export interface Metal {
  readonly color: string;
  readonly roughness: number;
  /** Strength of its reflections. */
  readonly shine: number;
}

/** What a field is made of, in any game. */
export interface FieldDress {
  /** GLSL defining `vec3 ground(vec2 p, out float rough)`: linear colour; one board is about 5 wide. */
  readonly ground: string;
  /** Linear tint of the wooden frame. */
  readonly frame: readonly [number, number, number];
  /** Lines, points and fillets. */
  readonly metal: Metal;
  /** Thin lines that a game paints instead of inlaying them. */
  readonly ink: string;
  /** Light caught in the edges of glass. */
  readonly glass: string;
  /** Set if the look changes the room and shapes too. */
  readonly world?: World;
}

const BRASS: Metal = { color: '#d6a75e', roughness: 0.34, shine: 2.1 };

export const FIELD_DRESSES: Readonly<Record<Exclude<FieldStyle, 'classic'>, FieldDress>> = {
  ...WORLD_FIELDS,
  /** Oiled cherry with a long, calm grain. */
  wood: {
    ground: /* glsl */ `
      vec3 ground(vec2 p, out float rough) {
        float bend = fbm(vec2(p.x * 0.35, p.y * 0.8) + 4.0) - 0.5;
        float rings = fbm(vec2(p.x * 0.22 + 5.0, (p.y + bend * 0.9) * 3.2));
        float pores = noise(vec2(p.x * 4.0, (p.y + bend * 0.5) * 70.0));
        float dark = smoothstep(0.32, 0.7, rings);
        rough = 0.42 + 0.14 * dark - 0.08 * pores;
        return mix(vec3(0.190, 0.070, 0.026), vec3(0.068, 0.022, 0.010), dark) * (0.78 + 0.36 * pores);
      }`,
    frame: [1.5, 1.2, 1],
    metal: BRASS,
    ink: '#0d0604',
    glass: '#ffc98a',
  },
  /** Pale grey marble with dark veins. */
  marble: {
    ground: /* glsl */ `
      vec3 ground(vec2 p, out float rough) {
        vec2 warp = vec2(fbm(p * 0.6 + 3.1), fbm(p * 0.6 + 41.7)) - 0.5;
        float cloud = fbm(p * 0.7 + warp * 2.4);
        float ridge = 1.0 - abs(2.0 * fbm(p * 0.45 + warp * 3.0 + 9.0) - 1.0);
        float vein = pow(smoothstep(0.84, 1.0, ridge), 2.2);
        float thin = 1.0 - abs(2.0 * fbm(p * 1.3 - warp * 2.4 + 60.0) - 1.0);
        vein += 0.35 * pow(smoothstep(0.92, 1.0, thin), 2.0);
        vec3 col = mix(vec3(0.150, 0.160, 0.176), vec3(0.245, 0.250, 0.252), smoothstep(0.28, 0.72, cloud));
        rough = 0.46 + 0.12 * (cloud - 0.5);
        return mix(col, vec3(0.055, 0.064, 0.080), clamp(vein * 0.62, 0.0, 1.0));
      }`,
    frame: [0.75, 0.9, 1.15],
    metal: { color: '#8a5f2c', roughness: 0.4, shine: 1.5 },
    ink: '#0b0d12',
    glass: '#e8f1ff',
  },
  /** Lapis lazuli: deep blue, clouded with calcite and dusted with pyrite. */
  lapis: {
    ground: /* glsl */ `
      vec3 ground(vec2 p, out float rough) {
        vec2 warp = vec2(fbm(p * 0.8 + 13.0), fbm(p * 0.8 + 57.0)) - 0.5;
        float cloud = fbm(p * 0.9 + warp * 2.8);
        float chalk = smoothstep(0.58, 0.78, fbm(p * 1.6 + warp * 3.4 + 30.0));
        float dust = smoothstep(0.80, 0.94, noise(p * 62.0)) * smoothstep(0.50, 0.68, fbm(p * 1.3 - warp * 2.0 + 80.0));
        vec3 col = mix(vec3(0.004, 0.012, 0.070), vec3(0.012, 0.045, 0.210), smoothstep(0.28, 0.72, cloud));
        col = mix(col, vec3(0.110, 0.170, 0.320), chalk * 0.4);
        rough = 0.42 + 0.14 * (cloud - 0.5) - 0.1 * dust;
        return mix(col, vec3(0.620, 0.400, 0.120), dust * 0.7);
      }`,
    frame: [1.1, 0.95, 0.9],
    metal: { color: '#e0b04f', roughness: 0.32, shine: 2.2 },
    ink: '#d8b468',
    glass: '#7fb0ff',
  },
  /** Malachite in its bands. */
  malachite: {
    ground: /* glsl */ `
      vec3 ground(vec2 p, out float rough) {
        vec2 warp = vec2(fbm(p * 0.5 + 19.0), fbm(p * 0.5 + 63.0)) - 0.5;
        float hill = fbm(p * 0.5 + warp * 1.8);
        float band = 0.5 + 0.5 * sin(hill * 62.0 + 2.0 * fbm(p * 2.0));
        float fine = 0.5 + 0.5 * sin(hill * 190.0);
        vec3 col = mix(vec3(0.007, 0.062, 0.040), vec3(0.018, 0.128, 0.076), smoothstep(0.1, 0.9, band));
        rough = 0.40 + 0.1 * band;
        return col * (0.82 + 0.3 * fine * band);
      }`,
    frame: [1, 0.95, 0.85],
    metal: { color: '#e2c27a', roughness: 0.36, shine: 2 },
    ink: '#d9c48c',
    glass: '#6fe0a8',
  },
  /** Volcanic glass with a violet sheen, and copper. */
  obsidian: {
    ground: /* glsl */ `
      vec3 ground(vec2 p, out float rough) {
        vec2 warp = vec2(fbm(p * 0.5 + 7.0), fbm(p * 0.5 + 33.0)) - 0.5;
        float flow = fbm(vec2(p.x * 0.5 + p.y * 0.3, p.y * 1.5) + warp * 2.6);
        float sheen = smoothstep(0.45, 0.75, flow);
        float star = smoothstep(0.93, 0.99, noise(p * 34.0));
        vec3 col = mix(vec3(0.030, 0.027, 0.046), vec3(0.086, 0.054, 0.132), sheen);
        rough = 0.30 + 0.1 * sheen;
        return col + vec3(0.10, 0.08, 0.14) * star;
      }`,
    frame: [0.55, 0.55, 0.75],
    metal: { color: '#d08058', roughness: 0.34, shine: 1.9 },
    ink: '#c98a68',
    glass: '#b48cff',
  },
};

/** How a side's men are coated. */
export interface Paint {
  readonly color: string;
  readonly roughness: number;
  readonly metalness?: number;
  /** Strength of reflections, as a share of what the game gives its men. */
  readonly shine?: number;
}

export interface MenDress {
  /** The pale side and the dark side. They stay pale and dark in every style. */
  readonly sides: readonly [Paint, Paint];
  /** Rings and tips in the dark men. */
  readonly inlay: string;
  /** The tigers of Bagh-Chal, whose black stripes need a bright coat. */
  readonly beast: Paint;
}

export const MEN_DRESSES: Readonly<Record<Exclude<MenStyle, 'classic'>, MenDress>> = {
  ...WORLD_MEN,
  porcelain: {
    sides: [
      { color: '#eef2f6', roughness: 0.2 },
      { color: '#0c2468', roughness: 0.2, shine: 1.2 },
    ],
    inlay: '#e3b758',
    beast: { color: '#3f74d8', roughness: 0.24, metalness: 0.1 },
  },
  metal: {
    sides: [
      { color: '#d9dde2', roughness: 0.3, metalness: 1, shine: 1.7 },
      { color: '#35302f', roughness: 0.36, metalness: 0.9, shine: 1.5 },
    ],
    inlay: '#d98250',
    beast: { color: '#d07a48', roughness: 0.34, metalness: 0.9, shine: 2 },
  },
  amber: {
    sides: [
      { color: '#f2ac3c', roughness: 0.2 },
      { color: '#3a0f08', roughness: 0.18, shine: 1.2 },
    ],
    inlay: '#e6bb62',
    beast: { color: '#c8401c', roughness: 0.24, metalness: 0.2 },
  },
  jade: {
    sides: [
      { color: '#d5e6cf', roughness: 0.28 },
      { color: '#07301f', roughness: 0.24, shine: 1.1 },
    ],
    inlay: '#e0bd6a',
    beast: { color: '#4fae74', roughness: 0.3, metalness: 0.1 },
  },
};

export interface Ground {
  /** Size of the surface in steps of the pattern. */
  readonly span?: readonly [number, number];
  /** Average luminance of a surface whose carving shows through any style. */
  readonly carved?: number;
  /** How strongly its light and dark parts differ. */
  readonly depth?: number;
}

/** The surface of a game in a chosen style. Classic leaves it as the game made it. */
export function groundOf(source: SurfaceSource, field: FieldStyle, { span = [5, 5], carved, depth = 0.85 }: Ground = {}): SurfaceSource {
  if (field === 'classic') return source;
  return laid(source, FIELD_DRESSES[field].ground, span, carved, depth);
}

/** Puts a style's GLSL in the place of a surface, or under its carving. */
export function laid(source: SurfaceSource, ground: string, span: readonly [number, number], carved?: number, depth = 0.85): SurfaceSource {
  const at = `uv * vec2(${span.map((n) => n.toFixed(2)).join(', ')})`;
  if (carved === undefined) {
    return `${ground}
    vec4 surface(vec2 uv, out float rough) {
      vec3 col = ground(${at}, rough);
      return vec4(col * (0.94 + 0.12 * noise(uv * 420.0)), 0.25 * fbm(uv * 9.0) + 0.05 * noise(uv * 420.0));
    }`;
  }
  return `${source.replace('vec4 surface(', 'vec4 carving(')}
    ${ground}
    vec4 surface(vec2 uv, out float rough) {
      float own;
      vec4 cut = carving(uv, own);
      vec3 col = ground(${at}, rough);
      rough = mix(own, rough, 0.6);
      float light = dot(cut.rgb, vec3(0.2126, 0.7152, 0.0722)) / ${carved.toFixed(4)};
      return vec4(col * clamp(pow(light, ${depth.toFixed(2)}), 0.06, 2.1), cut.a);
    }`;
}

/** The colours of one side's men laid over what the game would give them. */
export function paint<B extends { envMapIntensity?: number }>(base: B, men: MenStyle, who: Side | 'beast'): B {
  if (men === 'classic') return base;
  const dress = MEN_DRESSES[men];
  const { shine = 1, ...coat } = who === 'beast' ? dress.beast : dress.sides[who];
  return { ...base, metalness: 0, ...coat, envMapIntensity: (base.envMapIntensity ?? 1) * shine };
}

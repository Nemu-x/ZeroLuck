import type { Look, Quality, Side } from '@zeroluck/engine';
import {
  BackSide,
  BoxGeometry,
  type BufferGeometry,
  Color,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  type Texture,
  Vector2,
  type WebGLRenderer,
} from 'three';
import { asStreet, lineStrip } from './lines';
import { moulding } from './shapes';
import { extend, skin, type SkinName } from './skins';
import { CLASSIC, FIELD_DRESSES, type Ground, groundOf, laid, MEN_DRESSES, paint } from './styles';
import { bakeSurface, LEATHER, type SurfaceSource } from './surfaces';
import { tokenOf } from './tokens';
import { isWorld, type World } from './worlds';

/** Strength of the studio reflections. */
export const ENVIRONMENT = 0.62;

export interface Tier {
  /** Upper bound for the device pixel ratio. */
  readonly dpr: number;
  /** Shadow map size; 0 means painted contact shadows only. */
  readonly shadow: number;
  readonly texture: number;
  readonly normals: boolean;
  readonly clearcoat: boolean;
  readonly segments: number;
  readonly environment: number;
  readonly sparks: number;
  readonly eventLight: boolean;
  readonly bloom: boolean;
  /** Most frames per second while something moves. Null follows the screen. */
  readonly fps: number | null;
}

export const TIERS: Record<Quality, Tier> = {
  low: {
    dpr: 1.25,
    shadow: 0,
    texture: 512,
    normals: false,
    clearcoat: false,
    segments: 28,
    environment: 64,
    sparks: 0,
    eventLight: false,
    bloom: false,
    fps: 30,
  },
  medium: {
    dpr: 1.75,
    shadow: 1024,
    texture: 1024,
    normals: true,
    clearcoat: true,
    segments: 56,
    environment: 128,
    sparks: 36,
    eventLight: true,
    bloom: false,
    fps: null,
  },
  high: {
    dpr: 2,
    shadow: 2048,
    texture: 2048,
    normals: true,
    clearcoat: true,
    segments: 96,
    environment: 256,
    sparks: 72,
    eventLight: true,
    bloom: true,
    fps: null,
  },
};

/** A luminous rectangle around the board, facing it. */
export interface StudioLamp {
  readonly size: readonly [number, number];
  readonly at: readonly [number, number, number];
  readonly colour: string;
  readonly power: number;
}

/** What polished surfaces reflect. */
export interface Studio {
  /** Linear colour of the unlit room. */
  readonly room: readonly [number, number, number];
  readonly lamps: readonly StudioLamp[];
}

/** A photographer's dark room: one large softbox above, strips at the sides, a cool rim behind. */
export const DARK_ROOM: Studio = {
  room: [0.03, 0.04, 0.058],
  lamps: [
    { size: [9, 6], at: [-8, 7, 3], colour: '#fff4e6', power: 5 },
    { size: [9, 3], at: [3, 8, -7], colour: '#cfe2ff', power: 0.55 },
    { size: [2, 9], at: [10, 4, -1], colour: '#ffd9a8', power: 4.5 },
    { size: [2, 9], at: [-10, 3.5, 1], colour: '#a9cfff', power: 3.2 },
    { size: [14, 1.6], at: [2, 2.4, -11], colour: '#bfe0ff', power: 4 },
    { size: [6, 2], at: [1, 5, 10], colour: '#e6f1ff', power: 2.6 },
  ],
};

function studio(gl: WebGLRenderer, size: number, { room: shade, lamps }: Studio) {
  const room = new Scene();
  const spare: (BufferGeometry | Material)[] = [];
  const shell = new SphereGeometry(20, 24, 12);
  const dark = new MeshBasicMaterial({ color: new Color(...shade), side: BackSide });
  spare.push(shell, dark);
  room.add(new Mesh(shell, dark));
  for (const { size: [w, h], at, colour, power } of lamps) {
    const geometry = new PlaneGeometry(w, h);
    const material = new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power) });
    spare.push(geometry, material);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  }
  const generator = new PMREMGenerator(gl);
  const target = generator.fromScene(room, 0.03, 0.1, 100, { size });
  generator.dispose();
  for (const item of spare) item.dispose();
  return target;
}

export interface Dissolve {
  value: number;
}

/** Burns a material away along a noise front. Pieces share the program whether or not they burn. */
export function dissolvable<M extends MeshStandardMaterial>(material: M, amount: Dissolve): M {
  return extend(material, 'dissolve', (shader) => {
    shader.uniforms.uDissolve = amount;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vLocal;
        uniform float uDissolve;
        float cell(vec3 p) {
          p = fract(p * 0.3183 + 0.1); p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float cloud(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(cell(i), cell(i + vec3(1,0,0)), f.x), mix(cell(i + vec3(0,1,0)), cell(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(cell(i + vec3(0,0,1)), cell(i + vec3(1,0,1)), f.x), mix(cell(i + vec3(0,1,1)), cell(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        if (uDissolve > 0.0) {
          float n = 0.65 * cloud(vLocal * 11.0 + 20.0) + 0.35 * cloud(vLocal * 27.0 + 50.0);
          float front = n - uDissolve * 1.12 + 0.06;
          if (front < 0.0) discard;
          totalEmissiveRadiance += vec3(4.2, 1.15, 0.28) * exp(-front * 22.0);
        }`,
      );
  });
}

type Base = NonNullable<ConstructorParameters<typeof MeshStandardMaterial>[0]>;
type Coat = NonNullable<ConstructorParameters<typeof MeshPhysicalMaterial>[0]>;

/** Everything on the GPU that belongs to one mounted board, freed together. */
export class Workshop {
  readonly tier: Tier;
  readonly environment: Texture;
  /** The table top, once a board has asked for it. */
  tabletop: MeshStandardMaterial | null = null;
  private readonly owned: { dispose: () => void }[] = [];

  constructor(
    protected readonly gl: WebGLRenderer,
    quality: Quality,
    room: Studio = DARK_ROOM,
    readonly look: Look = CLASSIC,
  ) {
    this.tier = TIERS[quality];
    this.environment = this.own(studio(gl, this.tier.environment, this.world?.room ?? room)).texture;
  }

  own<T extends { dispose: () => void }>(item: T): T {
    this.owned.push(item);
    return item;
  }

  box(x: number, y: number, z: number) {
    return this.own(new BoxGeometry(x, y, z));
  }

  dispose() {
    for (const item of this.owned) item.dispose();
    this.owned.length = 0;
  }

  /** Clearcoat costs a second specular lobe, so the low tier falls back to the plain model. */
  solid(base: Base, coat?: Coat): MeshStandardMaterial {
    const { userData, ...settings } = base;
    const material = this.own(
      coat && this.tier.clearcoat
        ? new MeshPhysicalMaterial({ ...settings, ...coat })
        : new MeshStandardMaterial(settings),
    );
    const name = userData?.skin as SkinName | undefined;
    return name ? skin(material, name) : material;
  }

  /** An own reference to the environment lets one material dim or boost its reflections. */
  get reflective() {
    return { envMap: this.environment, envMapIntensity: ENVIRONMENT };
  }

  /** Material settings for a baked surface; `relief` scales its normals. */
  surface(source: SurfaceSource, relief: number, width = this.tier.texture, height = width) {
    const baked = this.own(bakeSurface(this.gl, source, this.tier.normals, width, height));
    return {
      map: baked.colour,
      roughnessMap: baked.roughness,
      roughness: 1,
      ...(baked.normal && {
        normalMap: baked.normal,
        normalScale: new Vector2(relief, relief),
      }),
    };
  }

  /** The style of the field, unless it is the game's own. */
  get dress() {
    return this.look.field === 'classic' ? null : FIELD_DRESSES[this.look.field];
  }

  /** The playing surface in the chosen style, or as the game made it. */
  ground(source: SurfaceSource, relief: number, ground?: Ground, width = this.tier.texture, height = width) {
    const surface = this.surface(groundOf(source, this.look.field, ground), relief, width, height);
    const { world } = this;
    if (!world) return surface;
    return {
      ...surface,
      metalness: world.metalness,
      ...(world.metalness > 0 && this.reflective),
      ...(world.glow > 0 && { emissive: new Color(1, 1, 1), emissiveMap: surface.map, emissiveIntensity: world.glow }),
    };
  }

  /** The wood of the frame, whose grain runs along a strip of four to one. */
  frame(source: SurfaceSource, relief: number) {
    const size = this.tier.texture;
    const { world } = this;
    if (world) {
      const { ground, metalness, shine } = world.casing;
      const made = this.surface(laid('', ground, [1, 1]), 0.12, size, size / 4);
      const lit = world.name === 'city' && { emissive: new Color(1, 1, 1), emissiveMap: made.map, emissiveIntensity: 0.9 };
      return { ...made, ...this.reflective, envMapIntensity: ENVIRONMENT * shine, metalness, ...lit };
    }
    const tint = this.dress && { color: new Color(...this.dress.frame) };
    return { ...this.surface(source, relief, size, size / 4), ...tint };
  }

  /** Settings of one side's men in the chosen style. */
  man<B extends { envMapIntensity?: number }>(who: Side | 'beast', base: B): B {
    const painted = paint(base, this.look.men, who);
    const { men } = this.look;
    return who === 'beast' || !isWorld(men) ? painted : { ...painted, userData: { skin: `${men}:${who}` } };
  }

  /** The colours of a side for what is not a man, without the pattern of a world. */
  livery<B extends { envMapIntensity?: number }>(who: Side, base: B): B {
    return paint(base, this.look.men, who);
  }

  /** `man` for the round men that `token` may give another shape. */
  roundMan<B extends { envMapIntensity?: number }>(who: Side, base: B): B {
    return isWorld(this.look.men) ? { ...this.man(who, base), vertexColors: true } : this.man(who, base);
  }

  /** The shape of a side's round men in one piece, unless the game's own is wanted. */
  token(who: Side, segments: number, scale = 1): BufferGeometry | null {
    const { men } = this.look;
    return isWorld(men) ? this.own(tokenOf(men, who, segments).scale(scale, scale, scale)) : null;
  }

  /** The world that the field belongs to, if any. */
  get world(): World | null {
    return this.dress?.world ?? null;
  }

  /** Profile of a frame, in the shape the field asks for. */
  moulding(width: number, top: number, bottom: number, radius: number, steps: number): readonly (readonly [number, number])[] {
    if (!this.world?.pipe) return moulding(width, top, bottom, radius, steps);
    const r = width / 2;
    const parts = steps * 4;
    const round = Array.from({ length: parts + 1 }, (_, i) => {
      const a = Math.PI * (1 - i / parts);
      return [r + Math.cos(a) * r, top + 0.05 - r * 0.62 + Math.sin(a) * r * 0.62] as const;
    });
    return [[0, -0.02], ...round, [width, bottom]];
  }

  /** What joins the points of a board: unit length along x. */
  lineShape() {
    return this.own(lineStrip(this.world?.name));
  }

  /** What those lines are made of, given the metal of the points. */
  lineLook(metal: MeshStandardMaterial): MeshStandardMaterial {
    return this.world?.name === 'city' ? asStreet(this.solid({ color: '#0c0e11', roughness: 0.6 })) : metal;
  }

  /** Metal let into the men. */
  trim<B extends { color: string }>(base: B): B {
    return this.look.men === 'classic' ? base : { ...base, color: MEN_DRESSES[this.look.men].inlay };
  }

  /** Leather table top that fades out at the rim, for `tableDisc`. */
  tableTop(colour: Color): MeshStandardMaterial {
    const { tier } = this;
    const leather = tier.normals
      ? this.own(bakeSurface(this.gl, LEATHER, true, tier.texture))
      : null;
    return (this.tabletop = this.own(
      new MeshStandardMaterial({
        color: colour,
        roughness: 0.66,
        ...(leather && { normalMap: leather.normal, normalScale: new Vector2(0.2, 0.2) }),
        vertexColors: true,
        transparent: true,
      }),
    ));
  }

  /** The brass that all boards share, or the metal of the chosen field. */
  polishedBrass() {
    const metal = this.dress?.metal;
    return this.solid({
      ...this.reflective,
      envMapIntensity: metal?.shine ?? 2.1,
      color: metal?.color ?? '#d6a75e',
      metalness: 1,
      roughness: metal?.roughness ?? 0.34,
      ...(this.world?.beam && { emissive: this.world.beam }),
    });
  }
}

export const otherSide = (side: Side): Side => (side === 0 ? 1 : 0);

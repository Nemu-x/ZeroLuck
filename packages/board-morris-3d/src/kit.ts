import type { Quality, Side } from '@zeroluck/engine';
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
import { bakeSurface } from './surfaces';

export const BACKGROUND = '#070a11';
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
  },
};

/** A photographer's dark room: one large softbox above, strips at the sides, a cool rim behind. */
function studio(gl: WebGLRenderer, size: number) {
  const room = new Scene();
  const spare: (BufferGeometry | Material)[] = [];
  const shell = new SphereGeometry(20, 24, 12);
  const dark = new MeshBasicMaterial({ color: new Color(0.03, 0.04, 0.058), side: BackSide });
  spare.push(shell, dark);
  room.add(new Mesh(shell, dark));
  const lamp = (
    w: number,
    h: number,
    at: [number, number, number],
    colour: string,
    power: number,
  ) => {
    const geometry = new PlaneGeometry(w, h);
    const material = new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power) });
    spare.push(geometry, material);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  lamp(9, 6, [-8, 7, 3], '#fff4e6', 5);
  lamp(9, 3, [3, 8, -7], '#cfe2ff', 0.55);
  lamp(2, 9, [10, 4, -1], '#ffd9a8', 4.5);
  lamp(2, 9, [-10, 3.5, 1], '#a9cfff', 3.2);
  lamp(14, 1.6, [2, 2.4, -11], '#bfe0ff', 4);
  lamp(6, 2, [1, 5, 10], '#e6f1ff', 2.6);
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
function dissolvable<M extends MeshStandardMaterial>(material: M, amount: Dissolve): M {
  material.onBeforeCompile = (shader) => {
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
  };
  material.customProgramCacheKey = () => 'dissolve';
  return material;
}

/** Materials of one player's pieces: `body`, plus the brass `inlay` of the second player. */
export interface PieceLook {
  readonly body: MeshStandardMaterial;
  readonly inlay: MeshStandardMaterial;
}

/** Everything on the GPU that belongs to one mounted board, freed together. */
export class Kit {
  readonly tier: Tier;
  readonly environment: Texture;
  readonly slate: MeshStandardMaterial;
  readonly wood: MeshStandardMaterial;
  readonly table: MeshStandardMaterial;
  readonly brass: MeshStandardMaterial;
  readonly recess: MeshStandardMaterial;
  readonly looks: readonly [PieceLook, PieceLook];
  readonly burning: readonly [PieceLook, PieceLook];
  readonly burn: readonly [Dissolve, Dissolve] = [{ value: 0 }, { value: 0 }];
  private readonly owned: { dispose: () => void }[] = [];

  constructor(gl: WebGLRenderer, quality: Quality) {
    const tier = (this.tier = TIERS[quality]);
    const environment = this.own(studio(gl, tier.environment));
    this.environment = environment.texture;

    const size = tier.texture;
    const surface = (name: 'slate' | 'walnut', height: number, relief: number) => {
      const baked = this.own(bakeSurface(gl, name, tier.normals, size, height));
      return {
        map: baked.colour,
        roughnessMap: baked.roughness,
        roughness: 1,
        ...(baked.normal && {
          normalMap: baked.normal,
          normalScale: new Vector2(relief, relief),
        }),
      };
    };
    this.slate = this.solid(surface('slate', size, 0.35));
    this.wood = this.solid(surface('walnut', size / 4, 0.3), {
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
    });
    const leather = tier.normals ? this.own(bakeSurface(gl, 'leather', true, size)) : null;
    this.table = this.own(
      new MeshStandardMaterial({
        color: new Color(0.0043, 0.0086, 0.0195),
        roughness: 0.66,
        ...(leather && { normalMap: leather.normal, normalScale: new Vector2(0.2, 0.2) }),
        vertexColors: true,
        transparent: true,
      }),
    );
    this.brass = this.solid({
      ...this.reflective,
      envMapIntensity: 2.1,
      color: '#d6a75e',
      metalness: 1,
      roughness: 0.34,
    });
    this.recess = this.solid({ color: '#04060a', roughness: 0.75 });
    const still = { value: 0 };
    this.looks = [this.ivory(still), this.onyx(still)];
    this.burning = [this.ivory(this.burn[0]), this.onyx(this.burn[1])];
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
  private solid(
    base: ConstructorParameters<typeof MeshStandardMaterial>[0],
    coat?: ConstructorParameters<typeof MeshPhysicalMaterial>[0],
  ): MeshStandardMaterial {
    return this.own(
      coat && this.tier.clearcoat
        ? new MeshPhysicalMaterial({ ...base, ...coat })
        : new MeshStandardMaterial(base),
    );
  }

  /** An own reference to the environment lets a losing side dim its reflections. */
  private get reflective() {
    return { envMap: this.environment, envMapIntensity: ENVIRONMENT };
  }

  private ivory(burn: Dissolve): PieceLook {
    const body = dissolvable(
      this.solid(
        { ...this.reflective, color: '#efe1c4', roughness: 0.38, vertexColors: true },
        { clearcoat: 0.5, clearcoatRoughness: 0.25 },
      ),
      burn,
    );
    return { body, inlay: body };
  }

  private onyx(burn: Dissolve): PieceLook {
    return {
      body: dissolvable(
        this.solid(
          { ...this.reflective, color: '#0b0e15', roughness: 0.34 },
          { clearcoat: 1, clearcoatRoughness: 0.08 },
        ),
        burn,
      ),
      inlay: dissolvable(this.solid({ ...this.reflective, color: '#d3a35a', metalness: 1, roughness: 0.25 }), burn),
    };
  }
}

export const otherSide = (side: Side): Side => (side === 0 ? 1 : 0);

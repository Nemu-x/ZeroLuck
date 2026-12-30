import { type Studio, Workshop } from '@zeroluck/board-kit-3d';
import type { Look, Quality } from '@zeroluck/engine';
import { Color, type MeshStandardMaterial, type WebGLRenderer } from 'three';
import { CARVED, STONE } from './surfaces';

export const BACKGROUND = '#0d0805';
export const FIRE = new Color('#FFB257');

/** The last hour of sun through a door on the left, dusk behind, lamplight on the right. */
const EVENING: Studio = {
  room: [0.05, 0.034, 0.03],
  lamps: [
    { size: [9, 6], at: [-8, 6, 3], colour: '#ffdfb4', power: 5 },
    { size: [9, 3], at: [3, 8, -7], colour: '#c9b4e6', power: 0.6 },
    { size: [2, 9], at: [10, 3.5, -1], colour: '#ff9b4a', power: 5 },
    { size: [2, 9], at: [-10, 3, -3], colour: '#ffc98a', power: 3.5 },
    { size: [14, 2.4], at: [2, 3.4, -11], colour: '#9d9ae6', power: 4.6 },
    { size: [6, 2], at: [1, 5, 10], colour: '#ffe9cf', power: 2.6 },
  ],
};

/** Stripes, eyes and nose in black enamel over the gold, and pale inlay on muzzle and paws. */
const COAT = /* glsl */ `
  float bands(float w, float width) {
    float e = max(fwidth(w), 0.02);
    return smoothstep(1.0 - width - e, 1.0 - width + e, abs(fract(w) - 0.5) * 2.0);
  }
  float spot(vec3 p, vec3 at, vec3 size) {
    float d = length((p - at) / size);
    return 1.0 - smoothstep(0.85, 1.0, d);
  }
  float inkOf(vec3 p) {
    vec3 q = vec3(abs(p.x), p.yz);
    float head = smoothstep(0.23, 0.26, p.z) * smoothstep(0.36, 0.4, p.y);
    float tail = max(smoothstep(-0.53, -0.56, p.z), smoothstep(0.31, 0.33, p.x) * step(p.z, -0.2));
    float flank = bands(p.z * 6.6 + q.x * 1.5 + 0.22 * sin(p.y * 19.0 + p.z * 8.0), mix(0.24, 0.5, smoothstep(0.1, 0.42, p.y)));
    flank *= smoothstep(0.07, 0.13, p.y);
    float ring = max(bands((p.x + p.y * 1.2 - p.z * 0.6) * 5.4, 0.42), step(length(p - vec3(0.32, 0.6, -0.31)), 0.085));
    float brow = bands(p.z * 9.5 + q.x * 3.2, 0.42) * smoothstep(0.17, 0.12, q.x) * smoothstep(0.64, 0.66, p.y);
    float cheek = bands(p.y * 10.0 - q.x * 3.0, 0.42) * smoothstep(0.165, 0.185, q.x) * smoothstep(0.66, 0.62, p.y);
    float face = max(brow, cheek);
    face = max(face, spot(q, vec3(0.095, 0.575, 0.535), vec3(0.052, 0.036, 0.07)));
    face = max(face, spot(p, vec3(0.0, 0.565, 0.6), vec3(0.045, 0.032, 0.05)));
    return clamp(mix(mix(flank, ring, tail), face, head), 0.0, 1.0);
  }
  float paleOf(vec3 p) {
    vec3 q = vec3(abs(p.x), p.yz);
    float muzzle = spot(q, vec3(0.045, 0.45, 0.56), vec3(0.095, 0.085, 0.13));
    float paw = smoothstep(0.47, 0.5, p.z) * smoothstep(0.14, 0.11, p.y);
    float ear = spot(q, vec3(0.165, 0.725, 0.36), vec3(0.055, 0.06, 0.05));
    return max(max(muzzle, paw), ear);
  }`;

function striped(material: MeshStandardMaterial): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLocal;\n${COAT}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float ink = inkOf(vLocal);
        float pale = paleOf(vLocal) * (1.0 - ink);
        float shine = max(diffuseColor.r, 0.0001) / 0.74;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.66, 0.42) * shine, pale);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.007, 0.006), ink);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor *= (1.0 - ink) * (1.0 - 0.6 * pale);',
      );
  };
  material.customProgramCacheKey = () => 'tiger';
  return material;
}

export class Kit extends Workshop {
  readonly stone: MeshStandardMaterial;
  readonly wood: MeshStandardMaterial;
  readonly table: MeshStandardMaterial;
  readonly brass: MeshStandardMaterial;
  readonly recess: MeshStandardMaterial;
  /** Blackened bronze: a lamp must look dead until it is lit. */
  readonly bronze: MeshStandardMaterial;
  /** Fur of each side, then the smaller parts: horns and foot, or the tiger's foot. */
  readonly goat: readonly [MeshStandardMaterial, MeshStandardMaterial];
  readonly tiger: readonly [MeshStandardMaterial, MeshStandardMaterial];
  /** A goat that was taken. */
  readonly prey: readonly [MeshStandardMaterial, MeshStandardMaterial];

  constructor(gl: WebGLRenderer, quality: Quality, look: Look) {
    super(gl, quality, EVENING, look);
    this.stone = this.solid(this.ground(STONE, 0.8, { carved: 0.075 }));
    this.wood = this.solid(this.frame(CARVED, 0.75), {
      clearcoat: 0.3,
      clearcoatRoughness: 0.35,
    });
    this.table = this.tableTop(new Color(0.0135, 0.0068, 0.0038));
    this.brass = this.polishedBrass();
    this.recess = this.solid({ color: '#080403', roughness: 0.8 });
    const metal = { ...this.reflective, envMapIntensity: 1.5, metalness: 1 };
    this.bronze = this.solid({ ...metal, color: '#3a2415', roughness: 0.55, envMapIntensity: 0.9 });
    this.goat = [
      this.solid(
        this.man(0, { ...this.reflective, color: '#efe6d6', roughness: 0.46 }),
        { clearcoat: 0.35, clearcoatRoughness: 0.3 },
      ),
      this.solid({ ...metal, color: '#b98a4a', roughness: 0.36 }),
    ];
    this.tiger = [
      striped(this.solid(this.man('beast', { ...metal, color: '#e08c33', metalness: 0.82, roughness: 0.36 }))),
      this.solid({ ...metal, color: '#4b2c1a', roughness: 0.42 }),
    ];
    this.prey = [
      this.solid({ ...this.reflective, color: '#8d7f70', roughness: 0.62, envMapIntensity: 0.4 }),
      this.solid({ ...metal, color: '#6d5230', roughness: 0.5, envMapIntensity: 0.8 }),
    ];
  }
}

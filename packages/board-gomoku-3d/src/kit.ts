import { type Studio, Workshop } from '@zeroluck/board-kit-3d';
import type { Look, Quality } from '@zeroluck/engine';
import { Color, type MeshStandardMaterial, ShaderMaterial, type WebGLRenderer } from 'three';
import { FIELD, GAP } from './layout';
import { KAYA, MULBERRY, RULING } from './surfaces';

export const BACKGROUND = '#070a0a';

/** A quiet room in the morning: paper screens on two sides, darkness above the rest. */
const SCREENS: Studio = {
  room: [0.045, 0.042, 0.045],
  lamps: [
    { size: [8, 7], at: [-8, 7, -2], colour: '#fff6ea', power: 5 },
    { size: [10, 3], at: [2, 4, -10], colour: '#dfe9ff', power: 3 },
    { size: [2, 8], at: [10, 4, 1], colour: '#ffe2bd', power: 3 },
    { size: [6, 2], at: [1, 5, 10], colour: '#fff3e4', power: 1.6 },
  ],
};

export class Kit extends Workshop {
  readonly wood: MeshStandardMaterial;
  readonly side: MeshStandardMaterial;
  readonly bowl: MeshStandardMaterial;
  readonly table: MeshStandardMaterial;
  readonly brass: MeshStandardMaterial;
  readonly ebony: MeshStandardMaterial;
  readonly ruling: ShaderMaterial;
  /** Slate, and shell with its ring. */
  readonly slate: MeshStandardMaterial;
  readonly shell: MeshStandardMaterial;
  readonly ring: MeshStandardMaterial;

  constructor(gl: WebGLRenderer, quality: Quality, look: Look) {
    super(gl, quality, SCREENS, look);
    const size = this.tier.texture;
    const kaya = this.ground(KAYA, 0.35);
    const oil = { clearcoat: 0.35, clearcoatRoughness: 0.28 };
    this.wood = this.solid({ ...kaya, ...this.reflective }, oil);
    this.side = this.solid({ ...kaya, ...this.reflective, color: '#a97c5c' }, oil);
    this.bowl = this.solid(this.surface(MULBERRY, 0.3, size / 2, size / 4), {
      clearcoat: 0.6,
      clearcoatRoughness: 0.16,
    });
    this.table = this.tableTop(new Color(0.0034, 0.0062, 0.0058));
    this.table.roughness = 0.84;
    // Satin, so that a long thin edge does not flare.
    this.brass = this.polishedBrass();
    this.brass.roughness = 0.55;
    this.brass.envMapIntensity = 1.1;
    this.ebony = this.solid({ color: '#0d0807', roughness: 0.4 });
    this.ruling = this.own(
      new ShaderMaterial({
        vertexShader: RULING.vertex,
        fragmentShader: RULING.fragment,
        uniforms: { uGap: { value: GAP }, uField: { value: FIELD }, uInk: { value: new Color(this.dress?.ink ?? '#0d0806') } },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.slate = this.solid(
      this.roundMan(1, { ...this.reflective, color: '#090a0e', roughness: 0.34, envMapIntensity: 0.5 }),
      { clearcoat: 0.7, clearcoatRoughness: 0.14 },
    );
    this.shell = this.solid(
      this.roundMan(0, { ...this.reflective, color: '#ddd5c6', roughness: 0.34, envMapIntensity: 0.48 }),
      { clearcoat: 0.6, clearcoatRoughness: 0.14 },
    );
    this.ring = this.solid(this.trim({ ...this.reflective, color: '#8a5a22', metalness: 0.9, roughness: 0.35 }));
  }
}

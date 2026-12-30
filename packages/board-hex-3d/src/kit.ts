import { Workshop } from '@zeroluck/board-kit-3d';
import type { Quality } from '@zeroluck/engine';
import { Color, type MeshStandardMaterial, type WebGLRenderer } from 'three';
import { SCENERY, type Theme } from './common/scenery';
import { BONE, SHALE, WALNUT } from './surfaces';

/** Materials of one player's stones and edges. */
export interface Look {
  readonly body: MeshStandardMaterial;
  readonly inlay: MeshStandardMaterial;
}

export class Kit extends Workshop {
  readonly shale: MeshStandardMaterial;
  readonly wood: MeshStandardMaterial;
  readonly table: MeshStandardMaterial;
  readonly brass: MeshStandardMaterial;
  readonly recess: MeshStandardMaterial;
  readonly looks: readonly [Look, Look];
  /** The owned edges, which do not carry the stones' vertex colours. */
  readonly edges: readonly [Look, Look];
  readonly ghosts: readonly [MeshStandardMaterial, MeshStandardMaterial];

  constructor(gl: WebGLRenderer, quality: Quality, theme: Theme) {
    const scenery = SCENERY[theme];
    super(gl, quality, scenery.room);
    const size = this.tier.texture;
    this.shale = this.solid({ ...this.surface(SHALE, 0.4), vertexColors: true });
    this.wood = this.solid(this.surface(WALNUT, 0.3, size, size / 4), {
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
    });
    this.table = this.tableTop(new Color(...scenery.table));
    this.brass = this.polishedBrass();
    this.recess = this.solid({ color: '#04060a', roughness: 0.75 });
    const ivory = { ...this.reflective, color: '#efe1c4', roughness: 0.38, vertexColors: true };
    const onyx = { ...this.reflective, color: '#0b0e15', roughness: 0.34 };
    const satin = { clearcoat: 0.5, clearcoatRoughness: 0.25 };
    const gloss = { clearcoat: 1, clearcoatRoughness: 0.08 };
    const metal = () =>
      this.solid({
        ...this.reflective,
        envMapIntensity: 1.6,
        color: '#d3a35a',
        metalness: 1,
        roughness: 0.28,
      });
    this.looks = [
      { body: this.solid(ivory, satin), inlay: metal() },
      { body: this.solid(onyx, gloss), inlay: metal() },
    ];
    this.edges = [
      {
        body: this.solid({ ...this.reflective, ...this.surface(BONE, 0.3, size / 2) }, satin),
        inlay: metal(),
      },
      { body: this.solid(onyx, gloss), inlay: metal() },
    ];
    const clear = { transparent: true, opacity: 0.72 };
    this.ghosts = [
      this.solid({ ...ivory, ...clear }),
      this.solid({ ...onyx, ...clear }),
    ];
  }
}

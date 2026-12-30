import { SCENERY, type Theme, WALNUT, Workshop } from '@zeroluck/board-kit-3d';
import type { Look, Quality } from '@zeroluck/engine';
import { Color, type MeshStandardMaterial, type WebGLRenderer } from 'three';
import { BONE, SHALE } from './surfaces';

/** Materials of one player's stones and edges. */
export interface Coat {
  readonly body: MeshStandardMaterial;
  readonly inlay: MeshStandardMaterial;
}

export class Kit extends Workshop {
  readonly shale: MeshStandardMaterial;
  readonly wood: MeshStandardMaterial;
  readonly table: MeshStandardMaterial;
  readonly brass: MeshStandardMaterial;
  readonly recess: MeshStandardMaterial;
  readonly looks: readonly [Coat, Coat];
  /** The owned edges, which do not carry the stones' vertex colours. */
  readonly edges: readonly [Coat, Coat];
  readonly ghosts: readonly [MeshStandardMaterial, MeshStandardMaterial];

  constructor(gl: WebGLRenderer, quality: Quality, theme: Theme, look: Look) {
    const scenery = SCENERY[theme];
    super(gl, quality, scenery.room, look);
    const size = this.tier.texture;
    this.shale = this.solid({ ...this.ground(SHALE, 0.4), vertexColors: true });
    this.wood = this.solid(this.frame(WALNUT, 0.3), {
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
    });
    this.table = this.tableTop(new Color(...scenery.table));
    this.brass = this.polishedBrass();
    this.recess = this.solid({ color: '#04060a', roughness: 0.75 });
    const ivory = this.roundMan(0, { ...this.reflective, color: '#efe1c4', roughness: 0.38, vertexColors: true });
    const onyx = this.roundMan(1, { ...this.reflective, color: '#0b0e15', roughness: 0.34 });
    const satin = { clearcoat: 0.5, clearcoatRoughness: 0.25 };
    const gloss = { clearcoat: 1, clearcoatRoughness: 0.08 };
    const metal = () =>
      this.solid(
        this.trim({
          ...this.reflective,
          envMapIntensity: 1.6,
          color: '#d3a35a',
          metalness: 1,
          roughness: 0.28,
        }),
      );
    this.looks = [
      { body: this.solid(ivory, satin), inlay: metal() },
      { body: this.solid(onyx, gloss), inlay: metal() },
    ];
    const bar = this.livery(1, { ...this.reflective, color: '#0b0e15', roughness: 0.34 });
    this.edges = [
      {
        body: this.solid(
          look.men === 'classic'
            ? { ...this.reflective, ...this.surface(BONE, 0.3, size / 2) }
            : this.livery(0, { ...this.reflective, color: '#efe1c4', roughness: 0.38 }),
          satin,
        ),
        inlay: metal(),
      },
      { body: this.solid(bar, gloss), inlay: metal() },
    ];
    const clear = { transparent: true, opacity: 0.72 };
    this.ghosts = [
      this.solid({ ...ivory, ...clear }),
      this.solid({ ...onyx, ...clear }),
    ];
  }
}

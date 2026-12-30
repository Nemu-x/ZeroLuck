import { type Dissolve, dissolvable, Workshop } from '@zeroluck/board-kit-3d';
import type { Quality } from '@zeroluck/engine';
import { Color, type MeshStandardMaterial, type WebGLRenderer } from 'three';
import { SLATE, WALNUT } from './surfaces';

export const BACKGROUND = '#070a11';

/** Materials of one player's pieces: `body`, plus the brass `inlay` of the second player. */
export interface PieceLook {
  readonly body: MeshStandardMaterial;
  readonly inlay: MeshStandardMaterial;
}

export class Kit extends Workshop {
  readonly slate: MeshStandardMaterial;
  readonly wood: MeshStandardMaterial;
  readonly table: MeshStandardMaterial;
  readonly brass: MeshStandardMaterial;
  readonly recess: MeshStandardMaterial;
  readonly looks: readonly [PieceLook, PieceLook];
  readonly burning: readonly [PieceLook, PieceLook];
  readonly burn: readonly [Dissolve, Dissolve] = [{ value: 0 }, { value: 0 }];

  constructor(gl: WebGLRenderer, quality: Quality) {
    super(gl, quality);
    const size = this.tier.texture;
    this.slate = this.solid(this.surface(SLATE, 0.35));
    this.wood = this.solid(this.surface(WALNUT, 0.3, size, size / 4), {
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
    });
    this.table = this.tableTop(new Color(0.0043, 0.0086, 0.0195));
    this.brass = this.polishedBrass();
    this.recess = this.solid({ color: '#04060a', roughness: 0.75 });
    const still = { value: 0 };
    this.looks = [this.ivory(still), this.onyx(still)];
    this.burning = [this.ivory(this.burn[0]), this.onyx(this.burn[1])];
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

import { type Dissolve, dissolvable, type SurfaceSource, WALNUT, Workshop } from '@zeroluck/board-kit-3d';
import type { Look, Quality } from '@zeroluck/engine';
import { Color, type MeshStandardMaterial, type WebGLRenderer } from 'three';

export const BACKGROUND = '#070a11';

/** What sets the boards of the family apart. */
export interface Dress {
  readonly stone: SurfaceSource;
  /** Tint of the walnut; none leaves it as it is. */
  readonly wood?: Color;
  /** Metal of lines and points instead of the brass that all boards share. */
  readonly metal?: { readonly color: string; readonly roughness: number; readonly shine: number };
  /** Ring in the second player's pieces. */
  readonly inlay: string;
}

/** Materials of one player's pieces: `body`, plus the brass `inlay` of the second player. */
export interface PieceLook {
  readonly body: MeshStandardMaterial;
  readonly inlay: MeshStandardMaterial;
}

export class Kit extends Workshop {
  readonly stone: MeshStandardMaterial;
  readonly wood: MeshStandardMaterial;
  readonly table: MeshStandardMaterial;
  readonly metal: MeshStandardMaterial;
  readonly recess: MeshStandardMaterial;
  readonly looks: readonly [PieceLook, PieceLook];
  readonly burning: readonly [PieceLook, PieceLook];
  readonly burn: readonly [Dissolve, Dissolve] = [{ value: 0 }, { value: 0 }];

  constructor(
    gl: WebGLRenderer,
    quality: Quality,
    private readonly native: Dress,
    look: Look,
  ) {
    super(gl, quality, undefined, look);
    const classic = this.dress === null;
    this.stone = this.solid(this.ground(native.stone, 0.35));
    this.wood = this.solid({ ...this.frame(WALNUT, 0.3), ...(classic && native.wood && { color: native.wood }) }, {
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
    });
    this.table = this.tableTop(new Color(0.0043, 0.0086, 0.0195));
    this.metal = this.polishedBrass();
    if (classic && native.metal) {
      this.metal.color.set(native.metal.color);
      this.metal.roughness = native.metal.roughness;
      this.metal.envMapIntensity = native.metal.shine;
    }
    this.recess = this.solid({ color: '#04060a', roughness: 0.75 });
    const still = { value: 0 };
    this.looks = [this.ivory(still), this.onyx(still)];
    this.burning = [this.ivory(this.burn[0]), this.onyx(this.burn[1])];
  }

  private ivory(burn: Dissolve): PieceLook {
    const body = dissolvable(
      this.solid(
        this.roundMan(0, { ...this.reflective, color: '#efe1c4', roughness: 0.38, vertexColors: true }),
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
          this.roundMan(1, { ...this.reflective, color: '#0b0e15', roughness: 0.34 }),
          { clearcoat: 1, clearcoatRoughness: 0.08 },
        ),
        burn,
      ),
      inlay: dissolvable(this.solid(this.trim({ ...this.reflective, color: this.native.inlay, metalness: 1, roughness: 0.25 })), burn),
    };
  }
}

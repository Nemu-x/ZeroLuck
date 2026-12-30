import { burnable, SCENERY, type Theme, WALNUT, Workshop } from '@zeroluck/board-kit-3d';
import type { Look, Quality } from '@zeroluck/engine';
import { Color, type MeshStandardMaterial, type WebGLRenderer } from 'three';
import { ROSSO } from './surfaces';

/** Materials of one player's men. */
export interface Coat {
  readonly body: MeshStandardMaterial;
  readonly inlay: MeshStandardMaterial;
}

export class Kit extends Workshop {
  readonly marble: MeshStandardMaterial;
  /** The same stone, paler, for the strong points. */
  readonly rose: MeshStandardMaterial;
  readonly wood: MeshStandardMaterial;
  readonly table: MeshStandardMaterial;
  readonly brass: MeshStandardMaterial;
  readonly recess: MeshStandardMaterial;
  readonly looks: readonly [Coat, Coat];
  readonly ghosts: readonly [MeshStandardMaterial, MeshStandardMaterial];

  constructor(gl: WebGLRenderer, quality: Quality, theme: Theme, look: Look) {
    const scenery = SCENERY[theme];
    super(gl, quality, scenery.room, look);
    const size = this.tier.texture;
    const stone = this.ground(ROSSO, 0.3, { span: [9, 5.2] }, size, size / 2);
    const polish = { clearcoat: 0.35, clearcoatRoughness: 0.3 };
    this.marble = this.solid(stone, polish);
    this.rose = this.solid({ ...stone, color: this.dress ? new Color(1.45, 1.45, 1.45) : new Color(1.9, 2.3, 2.3) }, polish);
    this.wood = this.solid(this.frame(WALNUT, 0.3), {
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
    });
    this.table = this.tableTop(new Color(...scenery.table));
    this.brass = this.polishedBrass();
    this.recess = this.solid({ color: '#0a0403', roughness: 0.75 });
    const ivory = this.roundMan(0, { ...this.reflective, color: '#efe1c4', roughness: 0.38, vertexColors: true });
    const onyx = this.roundMan(1, { ...this.reflective, color: '#0b0e15', roughness: 0.34 });
    const metal = this.trim({ ...this.reflective, envMapIntensity: 1.6, color: '#d3a35a', metalness: 1 });
    const body = burnable(this.solid(ivory, { clearcoat: 0.5, clearcoatRoughness: 0.25 }));
    this.looks = [
      { body, inlay: body },
      {
        body: burnable(this.solid(onyx, { clearcoat: 1, clearcoatRoughness: 0.08 })),
        inlay: burnable(this.solid({ ...metal, roughness: 0.28 })),
      },
    ];
    this.ghosts = [
      this.solid({ ...ivory, transparent: true, opacity: 0.5 }),
      this.solid({ ...onyx, transparent: true, opacity: 0.72 }),
    ];
  }
}

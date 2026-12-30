import { Workshop } from '@zeroluck/board-kit-3d';
import type { Quality } from '@zeroluck/engine';
import { Color, type MeshStandardMaterial, type WebGLRenderer } from 'three';
import { burnable } from './common/herd';
import { SCENERY, type Theme } from './common/scenery';
import { OAK, SLATE, WALNUT } from './surfaces';

export class Kit extends Workshop {
  readonly oak: MeshStandardMaterial;
  readonly slate: MeshStandardMaterial;
  readonly wood: MeshStandardMaterial;
  readonly table: MeshStandardMaterial;
  readonly brass: MeshStandardMaterial;
  readonly onyx: MeshStandardMaterial;
  readonly tip: MeshStandardMaterial;
  readonly ivory: MeshStandardMaterial;
  readonly gold: MeshStandardMaterial;
  readonly gem: MeshStandardMaterial;

  constructor(gl: WebGLRenderer, quality: Quality, theme: Theme) {
    const scenery = SCENERY[theme];
    super(gl, quality, scenery.room);
    const size = this.tier.texture;
    this.oak = this.solid(this.surface(OAK, 0.4), { clearcoat: 0.25, clearcoatRoughness: 0.4 });
    this.slate = this.solid(this.surface(SLATE, 0.3, size / 4));
    this.wood = this.solid(this.surface(WALNUT, 0.3, size, size / 4), {
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
    });
    this.table = this.tableTop(new Color(...scenery.table));
    this.brass = this.polishedBrass();
    const metal = { ...this.reflective, color: '#d3a35a', metalness: 1, roughness: 0.27 };
    this.onyx = burnable(
      this.solid(
        { ...this.reflective, color: '#0b0e15', roughness: 0.34 },
        { clearcoat: 1, clearcoatRoughness: 0.08 },
      ),
    );
    this.tip = burnable(this.solid(metal));
    this.ivory = burnable(
      this.solid(
        { ...this.reflective, color: '#efe1c4', roughness: 0.38, vertexColors: true },
        { clearcoat: 0.5, clearcoatRoughness: 0.25 },
      ),
    );
    this.gold = burnable(
      this.solid({ ...metal, envMapIntensity: 2.9, color: '#f2c063', roughness: 0.4 }),
    );
    this.gem = burnable(
      this.solid(
        { ...this.reflective, envMapIntensity: 1.3, color: '#8c0f1c', roughness: 0.16 },
        { clearcoat: 1, clearcoatRoughness: 0.04 },
      ),
    );
  }
}

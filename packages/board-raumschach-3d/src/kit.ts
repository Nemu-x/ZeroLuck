import { burnable, SCENERY, type Theme, Workshop } from '@zeroluck/board-kit-3d';
import type { Look, Quality } from '@zeroluck/engine';
import { Color, MeshBasicMaterial, type MeshStandardMaterial, type WebGLRenderer } from 'three';
import { PLATE } from './surfaces';

/** Lets `aTrim` turn parts of a piece into polished metal, so that a piece is one draw call. */
function trimmed(material: MeshStandardMaterial): MeshStandardMaterial {
  const burn = burnable(material).onBeforeCompile;
  material.onBeforeCompile = (shader, gl) => {
    burn(shader, gl);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTrim;\nvarying float vTrim;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrim = aTrim;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTrim;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nif (vTrim > 0.5) diffuseColor.rgb = vColor.rgb;',
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.36, vTrim);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.8, vTrim);');
  };
  material.customProgramCacheKey = () => 'burnable-trimmed';
  return material;
}

export class Kit extends Workshop {
  readonly glass: MeshStandardMaterial;
  readonly body: MeshStandardMaterial;
  /** Light caught in the edges of the plates; each plate tints its own. */
  readonly edge: MeshBasicMaterial;
  readonly table: MeshStandardMaterial;
  readonly brass: MeshStandardMaterial;
  /** White, Black. */
  readonly sides: readonly [MeshStandardMaterial, MeshStandardMaterial];

  constructor(gl: WebGLRenderer, quality: Quality, theme: Theme, look: Look) {
    const scenery = SCENERY[theme];
    super(gl, quality, scenery.room, look);
    const size = this.tier.texture;
    this.glass = this.solid(
      { ...this.ground(PLATE, 0.25, { carved: 0.17, depth: 1.3 }, size), ...this.reflective },
      // Rough enough that the light of an event does not leave a hot spot on every plate.
      { clearcoat: 0.45, clearcoatRoughness: 0.42 },
    );
    this.body = this.solid(
      { ...this.reflective, color: '#0f2027', roughness: 0.3 },
      { clearcoat: 1, clearcoatRoughness: 0.1 },
    );
    this.edge = this.own(new MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    this.table = this.tableTop(new Color(...scenery.table));
    this.brass = this.polishedBrass();
    this.sides = [
      trimmed(
        this.solid(
          this.man(0, { ...this.reflective, color: '#f0e3c8', roughness: 0.38, vertexColors: true }),
          { clearcoat: 0.5, clearcoatRoughness: 0.25 },
        ),
      ),
      trimmed(
        this.solid(
          this.man(1, { ...this.reflective, envMapIntensity: 1.15, color: '#262b36', roughness: 0.32, vertexColors: true }),
          { clearcoat: 1, clearcoatRoughness: 0.1 },
        ),
      ),
    ];
  }
}

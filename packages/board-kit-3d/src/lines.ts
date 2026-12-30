import { type BufferGeometry, Float32BufferAttribute } from 'three';
import type { MeshStandardMaterial } from 'three';
import { finish, inlayStrip } from './shapes';
import { extend } from './skins';
import type { WorldName } from './worlds';

/** Unit-length line along x with the given cross-section, from -z to +z. */
function extrusion(outline: readonly (readonly [number, number])[]): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  outline.forEach(([z, y]) => position.push(-0.5, y, z, 0.5, y, z));
  for (let i = 0; i + 1 < outline.length; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  return finish(position, index);
}

/** What the points of a board are joined by: inlay, copper pipes, or streets. */
export function lineStrip(world: WorldName | undefined): BufferGeometry {
  if (world === 'steampunk') {
    return extrusion(Array.from({ length: 9 }, (_, i) => [-Math.cos((i / 8) * Math.PI) * 0.05, 0.001 + Math.sin((i / 8) * Math.PI) * 0.05] as const));
  }
  if (world === 'city') {
    const street = extrusion([[-0.125, 0.004], [0.125, 0.004]]);
    street.setAttribute('uv', new Float32BufferAttribute([-0.5, -1, 0.5, -1, -0.5, 1, 0.5, 1], 2));
    return street;
  }
  return inlayStrip();
}

/** Asphalt with white edges and a dashed yellow line, for instances of `lineStrip`. */
export const asStreet = (material: MeshStandardMaterial) =>
  extend(material, 'street', (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStreet;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vStreet = uv;
        #ifdef USE_INSTANCING
          vStreet.x *= length(instanceMatrix[0].xyz);
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStreet;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float across = abs(vStreet.y);
        float kerb = smoothstep(0.80, 0.84, across) * (1.0 - smoothstep(0.92, 0.96, across));
        float dash = (1.0 - smoothstep(0.10, 0.14, across)) * smoothstep(0.24, 0.27, abs(fract(vStreet.x * 4.6) - 0.5));
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.52, 0.56, 0.60), kerb), vec3(0.95, 0.60, 0.06), dash);`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.55, 0.33, 0.03) * dash;');
  });

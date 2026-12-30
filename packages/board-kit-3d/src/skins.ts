import type { Side } from '@zeroluck/engine';
import type { MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three';
import type { WorldName } from './worlds';

/** Adds to what a material does to its shader, instead of replacing it. */
export function extend<M extends MeshStandardMaterial>(
  material: M,
  key: string,
  patch: (shader: WebGLProgramParametersWithUniforms) => void,
): M {
  const before = material.onBeforeCompile;
  const own = Object.hasOwn(material, 'onBeforeCompile');
  const name = own ? `${material.customProgramCacheKey()}+${key}` : key;
  material.onBeforeCompile = (shader, gl) => {
    if (own) before.call(material, shader, gl);
    patch(shader);
  };
  material.customProgramCacheKey = () => name;
  return material;
}

/** The same shader for a clone, which three does not copy. */
export function alike<M extends MeshStandardMaterial>(copy: M, material: M): M {
  copy.onBeforeCompile = material.onBeforeCompile;
  copy.customProgramCacheKey = material.customProgramCacheKey;
  return copy;
}

/**
 * Vertex colours that tell a skin which part of a token it covers: its body, a cap
 * of another stuff, or its trim.
 */
export const PART = { body: [1, 0, 1], cap: [0, 0, 1], trim: [0, 1, 0] } as const;
export type PartName = keyof typeof PART;

/**
 * GLSL over the object: `p` the place, `c` colour, `r` roughness, `m` metalness, `e` light,
 * `token` whether it is a token of this world rather than a figure, `cap` and `trim` its parts.
 */
const SKINS: Record<WorldName, readonly [string, string]> = {
  steampunk: [
    `float worn = skinCloud(p * 9.0);
    c *= 0.62 + 0.62 * worn; r = 0.2 + 0.3 * worn;
    c = mix(c, vec3(0.90, 0.78, 0.55), cap); m *= 1.0 - cap; r = mix(r, 0.22, cap);`,
    `float worn = skinCloud(p * 11.0);
    c *= 0.6 + 0.8 * worn; r = 0.28 + 0.24 * worn;
    c = mix(c, vec3(0.60, 0.15, 0.05), trim); m = mix(m, 1.0, trim); r = mix(r, 0.26, trim);`,
  ],
  orbit: [
    `float haze = skinCloud(p * vec3(5.0, 14.0, 5.0));
    float band = smoothstep(0.3, 0.7, 0.5 + 0.5 * sin(p.y * mix(17.0, 46.0, token) + p.x * 3.0 * token + haze * 3.4));
    c = mix(c, c * vec3(0.86, 0.60, 0.38), band * 0.8);
    c = mix(c, vec3(0.86, 0.72, 0.46) * (0.55 + 0.5 * step(0.5, fract(length(p.xz) * 17.0))), trim);`,
    `float dust = skinCloud(p * 8.0);
    vec3 q = p * 7.5, i = floor(q); float near = 1.0;
    for (int n = 0; n < 8; n++) {
      vec3 g = i + vec3(n & 1, (n >> 1) & 1, (n >> 2) & 1);
      vec3 o = vec3(skinCell(g + 0.3), skinCell(g + 5.1), skinCell(g + 9.7));
      near = min(near, length(g + o * 0.7 - q) / (0.42 + 0.35 * skinCell(g + 2.9)));
    }
    c *= 0.55 + 0.85 * dust;
    c *= 1.0 - 0.55 * (1.0 - smoothstep(0.45, 0.72, near)) + 0.6 * smoothstep(0.72, 0.84, near) * (1.0 - smoothstep(0.86, 1.0, near));`,
  ],
  city: [
    `c = mix(c, vec3(0.012, 0.016, 0.022), cap); r = mix(r, 0.1, cap);
    float seam = (1.0 - token) * (1.0 - smoothstep(0.009, 0.015, abs(p.y - 0.1)));
    float lit = max(trim, seam);
    c *= 1.0 - lit; e = vec3(0.10, 0.62, 1.0) * 1.15 * lit;`,
    `float seam = (1.0 - token) * (1.0 - smoothstep(0.009, 0.015, abs(p.y - 0.1)));
    float lit = max(trim, seam);
    c *= 1.0 - lit; e = vec3(1.0, 0.24, 0.05) * 1.25 * lit;`,
  ],
};

export type SkinName = `${WorldName}:${Side}`;

/** Covers a man with the pattern of a world. */
export function skin<M extends MeshStandardMaterial>(material: M, name: SkinName): M {
  const [world, side] = name.split(':') as [WorldName, string];
  const code = SKINS[world][Number(side) as Side];
  return extend(material, `skin:${name}`, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vSkin;
        float skinCell(vec3 p) {
          p = fract(p * 0.3183 + 0.1); p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float skinCloud(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(skinCell(i), skinCell(i + vec3(1,0,0)), f.x), mix(skinCell(i + vec3(0,1,0)), skinCell(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(skinCell(i + vec3(0,0,1)), skinCell(i + vec3(1,0,1)), f.x), mix(skinCell(i + vec3(0,1,1)), skinCell(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float skinRough = roughness, skinMetal = metalness;
        vec3 skinLight = vec3(0.0);
        {
          vec3 p = vSkin;
          float token = 0.0, cap = 0.0, trim = 0.0;
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
            token = step(0.9, vColor.b) * step(vColor.g, 0.1);
            cap = token * step(vColor.r, 0.5);
            trim = step(0.9, vColor.g) * step(vColor.r + vColor.b, 0.1);
            token = max(token, trim);
          #endif
          vec3 c = mix(diffuseColor.rgb, diffuse, token), e = vec3(0.0);
          float r = roughness, m = metalness;
          ${code}
          diffuseColor.rgb = c; skinRough = r; skinMetal = m; skinLight = e;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = skinRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = skinMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += skinLight;');
  });
}

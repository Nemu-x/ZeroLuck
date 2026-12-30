import {
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MirroredRepeatWrapping,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';

const NOISE = /* glsl */ `
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0, amp = 0.5;
    for (int i = 0; i < 6; i++) {
      sum += amp * noise(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3;
      amp *= 0.5;
    }
    return sum;
  }
`;

/**
 * GLSL defining `vec4 surface(vec2 uv, out float rough)`: linear colour in rgb,
 * height in a. `hash`, `noise` and `fbm` are available to it.
 */
export type SurfaceSource = string;

/** Nothing but a fine relief, for the table under every board. */
export const LEATHER: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    rough = 0.66;
    return vec4(vec3(0.0), fbm(uv * 95.0) * 0.55);
  }`;

export interface Baked {
  /** Linear colour, with the height in alpha. */
  readonly colour: Texture;
  /** Roughness, in green as three reads it. */
  readonly roughness: Texture;
  readonly normal: Texture | null;
  readonly dispose: () => void;
}

/**
 * Draws a procedural surface once on the GPU, which takes a frame instead of
 * seconds of JS. Normals come from the finished height, so the expensive noise
 * is compiled and evaluated only once.
 */
export function bakeSurface(
  gl: WebGLRenderer,
  source: SurfaceSource,
  normals: boolean,
  width: number,
  height = width,
): Baked {
  const target = (count: number) =>
    new WebGLRenderTarget(width, height, {
      count,
      type: HalfFloatType,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      wrapS: MirroredRepeatWrapping,
      wrapT: MirroredRepeatWrapping,
      anisotropy: Math.min(8, gl.capabilities.getMaxAnisotropy()),
    });
  const quad = new Mesh(new PlaneGeometry(2, 2));
  const camera = new OrthographicCamera();
  const draw = (into: WebGLRenderTarget, fragmentShader: string, uniforms = {}) => {
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms,
      vertexShader:
        'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `in vec2 vUv;\n${fragmentShader}`,
    });
    quad.material = material;
    const previous = gl.getRenderTarget();
    gl.setRenderTarget(into);
    gl.render(quad, camera);
    gl.setRenderTarget(previous);
    material.dispose();
  };

  const base = target(2);
  draw(
    base,
    `layout(location = 0) out vec4 outColour;
    layout(location = 1) out vec4 outRough;
    ${NOISE}
    ${source}
    void main() {
      float rough;
      outColour = surface(vUv, rough);
      outRough = vec4(0.0, rough, 0.0, 1.0);
    }`,
  );
  const [colour, roughness] = base.textures as [Texture, Texture];
  const relief = normals ? target(1) : null;
  if (relief) {
    draw(
      relief,
      `layout(location = 0) out vec4 outNormal;
      uniform sampler2D tSurface;
      void main() {
        ivec2 at = ivec2(gl_FragCoord.xy);
        ivec2 last = textureSize(tSurface, 0) - 1;
        float h = texelFetch(tSurface, at, 0).a;
        float dx = texelFetch(tSurface, min(at + ivec2(1, 0), last), 0).a - h;
        float dy = texelFetch(tSurface, min(at + ivec2(0, 1), last), 0).a - h;
        outNormal = vec4(normalize(vec3(-dx * 5.0, -dy * 5.0, 1.0)) * 0.5 + 0.5, 1.0);
      }`,
      { tSurface: { value: colour } },
    );
  }
  quad.geometry.dispose();
  return {
    colour,
    roughness,
    normal: relief?.texture ?? null,
    dispose: () => {
      base.dispose();
      relief?.dispose();
    },
  };
}

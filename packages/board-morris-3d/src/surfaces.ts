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

/** Each surface returns linear colour in rgb and height in a, and writes `rough`. */
const SURFACES = {
  slate: /* glsl */ `
    vec4 surface(vec2 uv, out float rough) {
      vec2 p = uv * 5.0;
      vec2 warp = vec2(fbm(p * 0.7 + 3.1), fbm(p * 0.7 + 41.7)) - 0.5;
      float cloud = fbm(p * 0.8 + warp * 2.4);
      float ridge = 1.0 - abs(2.0 * fbm(p * 0.55 + warp * 3.2 + 9.0) - 1.0);
      float vein = pow(smoothstep(0.86, 1.0, ridge), 2.5) * smoothstep(0.42, 0.62, cloud);
      float thin = 1.0 - abs(2.0 * fbm(p * 1.5 - warp * 2.6 + 60.0) - 1.0);
      vein += 0.35 * pow(smoothstep(0.93, 1.0, thin), 2.0);
      float grain = noise(uv * 420.0);
      vec3 col = mix(vec3(0.0070, 0.0145, 0.0290), vec3(0.021, 0.038, 0.066), smoothstep(0.25, 0.75, cloud));
      col = mix(col, vec3(0.10, 0.17, 0.23), vein * 0.34);
      col *= 0.92 + 0.16 * grain;
      rough = 0.47 + 0.16 * (cloud - 0.5) + 0.06 * grain - 0.12 * vein;
      return vec4(col, cloud * 0.35 + 0.05 * grain + 0.1 * fbm(uv * 60.0));
    }`,
  walnut: /* glsl */ `
    vec4 surface(vec2 uv, out float rough) {
      vec2 p = vec2(uv.x * 8.0, uv.y);
      float bend = fbm(vec2(p.x * 0.5, p.y * 1.5)) - 0.5;
      float rings = fbm(vec2(p.x * 0.35 + 5.0, (p.y + bend * 0.45) * 13.0));
      float pores = noise(vec2(p.x * 9.0, (p.y + bend * 0.3) * 150.0));
      float dark = smoothstep(0.35, 0.72, rings);
      vec3 col = mix(vec3(0.060, 0.030, 0.017), vec3(0.016, 0.009, 0.007), dark);
      col *= 0.72 + 0.4 * pores;
      rough = 0.40 + 0.15 * dark - 0.1 * pores;
      return vec4(col, 0.25 * rings + 0.12 * pores);
    }`,
  leather: /* glsl */ `
    vec4 surface(vec2 uv, out float rough) {
      rough = 0.66;
      return vec4(vec3(0.0), fbm(uv * 95.0) * 0.55);
    }`,
} as const;

interface Baked {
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
  name: keyof typeof SURFACES,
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
    ${SURFACES[name]}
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

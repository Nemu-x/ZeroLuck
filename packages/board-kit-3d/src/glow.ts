import {
  AdditiveBlending,
  Color,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';

export const JADE = new Color('#63E6B3');
export const EMBER = new Color('#FF7A4D');
export const PALE = new Color('#FFE9C4');

const VERTEX = /* glsl */ `
  uniform vec2 uSize;
  varying vec2 vP;
  void main() {
    vP = (uv - 0.5) * uSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x * uSize.x, 0.0, -position.y * uSize.y, 1.0);
  }`;

const wrap = (body: string) => /* glsl */ `
  uniform vec2 uSize;
  uniform vec3 uColour;
  uniform float uAlpha;
  uniform float uGrow;
  uniform float uOrigin;
  uniform float uSteady;
  varying vec2 vP;
  float band(float d, float w) {
    float aa = fwidth(d) * 0.75 + 1e-4;
    return 1.0 - smoothstep(w - aa, w + aa, abs(d));
  }
  float soft(float d, float w) { return exp(-d * d / (w * w)); }
  void main() {
    float a = 0.0;
    float r = length(vP);
    ${body}
    gl_FragColor = vec4(uColour, clamp(a * uAlpha, 0.0, 1.0));
    #include <colorspace_fragment>
  }`;

/**
 * Signed-distance marks drawn on the board. Shapes differ, so colour is never the only cue.
 * Sized for pieces about 0.8 across. A board may pass its own bodies to `Glow` as well.
 */
export const MARKS = {
  /** An empty point that can be moved to: the eyelet lights up. */
  target: 'a = 0.62 * (1.0 - smoothstep(0.085, 0.13, r)) + 0.2 * soft(r, 0.25);',
  /** One of the player's own pieces that can move. */
  movable: 'a = band(r - 0.475, 0.014) * 0.9 + 0.28 * soft(r - 0.45, 0.075);',
  /** Picked up: double ring. */
  selected:
    'a = band(r - 0.47, 0.02) + 0.6 * band(r - 0.555, 0.008) + 0.42 * soft(max(r - 0.3, 0.0), 0.24);',
  /** A piece that may be captured: a broken ring with pointers, like a gunsight. */
  capturable: `
    float q = abs(fract(atan(vP.y, vP.x) / 1.5707963) - 0.5);
    float arc = smoothstep(0.16, 0.18, 0.5 - q);
    a = band(r - 0.5, 0.026) * arc;
    vec2 m = abs(vP); float ax = min(m.x, m.y); float ay = max(m.x, m.y);
    a = max(a, band(ax, 0.02) * step(0.45, ay) * step(ay, 0.6));
    a += 0.2 * soft(r - 0.48, 0.1);`,
  /** The piece that moved last. */
  arrived: 'a = 0.75 * band(r - 0.485, 0.009) + 0.12 * soft(r - 0.46, 0.08);',
  /** Where it came from. */
  departed: 'a = 0.8 * band(r - 0.255, 0.009) + 0.1 * soft(r - 0.24, 0.07);',
  /** Where a piece was taken: a small cross. */
  taken: `
    vec2 d = abs(vec2(vP.x + vP.y, vP.x - vP.y)) * 0.7071;
    a = 0.85 * max(band(d.x, 0.011) * step(d.y, 0.25) * step(0.19, r), band(d.y, 0.011) * step(d.x, 0.25) * step(0.19, r));`,
  /** Expanding ring. */
  wave: 'a = soft(r - uGrow, 0.03 + 0.05 * uGrow) * (1.0 - smoothstep(0.75, 1.0, r * 2.0 / uSize.x));',
  /** Light pooled under a piece of the winner. */
  halo: 'a = band(r - 0.47, 0.012) + 0.6 * soft(max(r - 0.32, 0.0), 0.2);',
  /** Contact shadow. */
  contact: 'a = 0.85 * (1.0 - smoothstep(0.27, 0.56, r));',
  /** Light running along an inlaid line, outward from `uOrigin`. */
  line: `
    float end = max(0.0, abs(vP.x) - uSize.x * 0.5 + 0.35);
    float gone = abs(vP.x - uOrigin);
    float lit = 1.0 - smoothstep(uGrow - 0.5, uGrow, gone);
    float head = soft(gone - uGrow + 0.3, 0.28);
    float across = band(vP.y, 0.024) + 0.42 * soft(vP.y, 0.1) + 0.13 * soft(vP.y, 0.26);
    a = across * soft(end, 0.2) * (lit * uSteady + head * 1.3);`,
} as const;

export type MarkKind = keyof typeof MARKS;

/** `light` adds to the board, `paint` covers it (for bright surfaces), `shadow` is paint below both. */
export type GlowMode = 'light' | 'paint' | 'shadow';

const plane = /* @__PURE__ */ new PlaneGeometry(1, 1);

/** One flat, camera-independent glow. All glows share a quad; each kind shares a program. */
export class Glow extends Mesh<PlaneGeometry, ShaderMaterial> {
  constructor(
    body: string,
    colour: Color,
    gain: number,
    size: [number, number] = [1.6, 1.6],
    mode: GlowMode = 'light',
  ) {
    super(
      plane,
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: wrap(body),
        transparent: true,
        depthWrite: false,
        // Written as display colours; with bloom the output pass maps the whole frame.
        toneMapped: false,
        blending: mode === 'light' ? AdditiveBlending : NormalBlending,
        uniforms: {
          uSize: { value: size },
          uColour: { value: colour.clone().multiplyScalar(gain) },
          uAlpha: { value: 0 },
          uGrow: { value: 0 },
          uOrigin: { value: 0 },
          uSteady: { value: 1 },
        },
      }),
    );
    // The shader lays the quad flat, so the default bounds do not apply.
    this.frustumCulled = false;
    this.renderOrder = mode === 'shadow' ? 1 : 2;
    this.visible = false;
  }

  set(name: 'uAlpha' | 'uGrow' | 'uOrigin' | 'uSteady', value: number) {
    (this.material.uniforms[name] as { value: number }).value = value;
    if (name === 'uAlpha') this.visible = value > 0.002;
  }

  tint(colour: Color, gain: number) {
    const value = (this.material.uniforms.uColour as { value: Color }).value;
    value.copy(colour).multiplyScalar(gain);
  }

  get alpha(): number {
    return (this.material.uniforms.uAlpha as { value: number }).value;
  }

  /** Spans two points; `origin` is where the light starts. */
  static line(
    from: Vector3,
    to: Vector3,
    origin: Vector3,
    colour: Color,
    gain: number,
    mode: GlowMode = 'light',
  ) {
    const along = to.clone().sub(from);
    const length = along.length();
    const glow = new Glow(MARKS.line, colour, gain, [length + 0.7, 1.2], mode);
    glow.position.copy(from).add(to).multiplyScalar(0.5);
    glow.rotation.y = Math.atan2(-along.z, along.x);
    glow.set('uOrigin', origin.clone().sub(glow.position).dot(along.normalize()));
    return glow;
  }

  override dispose() {
    super.dispose();
    this.removeFromParent();
    this.material.dispose();
  }
}

/** Frees the shared quad. three uploads it again if another board needs it. */
export const disposeGlowPlane = () => plane.dispose();

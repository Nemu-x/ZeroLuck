import {
  AdditiveBlending,
  type Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  type Vector3,
} from 'three';
import type { GlowMode } from './glow';
import { outCubic, type Ticker } from './ticker';

const VERTEX = /* glsl */ `
  attribute vec4 aPlace;
  attribute float aAlpha;
  uniform vec2 uSize;
  varying vec2 vP;
  varying float vAlpha;
  void main() {
    vP = position.xy * uSize;
    vAlpha = aAlpha;
    float c = cos(aPlace.w), s = sin(aPlace.w);
    vec3 at = aPlace.xyz + vec3(vP.x * c - vP.y * s, 0.0, -vP.x * s - vP.y * c);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
    if (aAlpha < 0.002) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  }`;

const wrap = (body: string) => /* glsl */ `
  uniform vec2 uSize;
  uniform vec3 uColour;
  uniform float uGrow;
  varying vec2 vP;
  varying float vAlpha;
  float band(float d, float w) {
    float aa = fwidth(d) * 0.75 + 1e-4;
    return 1.0 - smoothstep(w - aa, w + aa, abs(d));
  }
  float soft(float d, float w) { return exp(-d * d / (w * w)); }
  void main() {
    float a = 0.0;
    float r = length(vP);
    ${body}
    gl_FragColor = vec4(uColour, clamp(a * vAlpha, 0.0, 1.0));
    #include <colorspace_fragment>
  }`;

/** How bright an instance should be, and when it starts to change. */
export interface Shine {
  readonly alpha: number;
  readonly delay?: number;
}

/**
 * Many flat marks of one kind in a single draw call. Takes the same bodies as
 * the kit's `Glow`, except those that use `uOrigin` or `uSteady`.
 */
export class Field extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private readonly place: InstancedBufferAttribute;
  private readonly alpha: InstancedBufferAttribute;
  private readonly goal: Float32Array;

  constructor(
    readonly slots: number,
    body: string,
    colour: Color,
    gain: number,
    size: readonly [number, number] = [1.6, 1.6],
    mode: GlowMode = 'light',
  ) {
    const geometry = new InstancedBufferGeometry();
    const corners = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
    geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = slots;
    const place = new InstancedBufferAttribute(new Float32Array(slots * 4), 4);
    const alpha = new InstancedBufferAttribute(new Float32Array(slots), 1);
    geometry.setAttribute('aPlace', place);
    geometry.setAttribute('aAlpha', alpha);
    super(
      geometry,
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: wrap(body),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: mode === 'light' ? AdditiveBlending : NormalBlending,
        uniforms: {
          uSize: { value: [...size] },
          uColour: { value: colour.clone().multiplyScalar(gain) },
          uGrow: { value: 0 },
        },
      }),
    );
    this.place = place;
    this.alpha = alpha;
    this.goal = new Float32Array(slots);
    this.frustumCulled = false;
    this.renderOrder = mode === 'shadow' ? 1 : 2;
    this.visible = false;
  }

  put(index: number, at: Vector3, angle = 0) {
    this.place.setXYZW(index, at.x, at.y, at.z, angle);
    this.place.needsUpdate = true;
  }

  set size(size: readonly [number, number]) {
    (this.material.uniforms.uSize as { value: number[] }).value = [...size];
  }

  set colour(colour: Color) {
    (this.material.uniforms.uColour as { value: Color }).value.copy(colour);
  }

  set grow(value: number) {
    (this.material.uniforms.uGrow as { value: number }).value = value;
  }

  /** Sets one instance at once. */
  light(index: number, alpha: number) {
    this.goal[index] = alpha;
    this.alpha.setX(index, alpha);
    this.alpha.needsUpdate = true;
    this.visible = this.goal.some((a) => a > 0.002);
  }

  /** Fades until exactly the wanted instances shine. */
  show(ticker: Ticker, wanted: ReadonlyMap<number, Shine>, seconds = 0.26) {
    const key = `field:${this.id}`;
    let last = 0;
    let changed = false;
    const from = Float32Array.from(this.alpha.array);
    const delays = new Float32Array(this.slots);
    for (let i = 0; i < this.slots; i++) {
      const { alpha = 0, delay = 0 } = wanted.get(i) ?? {};
      if (Math.abs(alpha - (this.goal[i] as number)) > 1e-4) changed = true;
      this.goal[i] = alpha;
      delays[i] = delay;
      last = Math.max(last, delay);
    }
    if (!changed) return;
    this.visible = true;
    const whole = last + seconds;
    ticker.run(key, {
      duration: whole,
      apply: (t) => {
        for (let i = 0; i < this.slots; i++) {
          const k = Math.min(1, Math.max(0, (t * whole - (delays[i] as number)) / (seconds || 1)));
          const start = from[i] as number;
          this.alpha.array[i] = start + ((this.goal[i] as number) - start) * outCubic(t === 1 ? 1 : k);
        }
        this.alpha.needsUpdate = true;
      },
      done: () => {
        this.visible = wanted.size > 0;
      },
    });
  }

  override dispose() {
    super.dispose();
    this.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

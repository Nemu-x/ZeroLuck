import type { Shine, Ticker } from '@zeroluck/board-kit-3d';
import { outCubic } from '@zeroluck/board-kit-3d';
import {
  type Color,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  type Vector3,
} from 'three';

/** Top of the arc from `a` to `b`: what the control point of the curve adds to their middle. */
export const swing = (a: Vector3, b: Vector3) => 0.35 + 0.32 * a.distanceTo(b);

/** The arc that beams and moving pieces share. */
export function along(a: Vector3, b: Vector3, t: number, into: Vector3): Vector3 {
  const lift = 2 * t * (1 - t) * swing(a, b);
  into.lerpVectors(a, b, t);
  into.y += lift;
  return into;
}

const VERTEX = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute float aSwing;
  attribute float aAlpha;
  uniform float uWidth;
  varying float vAcross;
  varying float vAlong;
  varying float vAlpha;
  vec3 at(float t) {
    vec3 p = mix(aFrom, aTo, t);
    p.y += 2.0 * t * (1.0 - t) * aSwing;
    return p;
  }
  void main() {
    float t = position.x;
    vec4 here = modelViewMatrix * vec4(at(t), 1.0);
    vec3 way = (modelViewMatrix * vec4(at(t + 0.02) - at(t - 0.02), 0.0)).xyz;
    vec3 side = normalize(cross(way, here.xyz));
    here.xyz += side * position.y * uWidth;
    vAcross = position.y;
    vAlong = t * distance(aFrom, aTo);
    vAlpha = aAlpha * smoothstep(0.0, 0.16, t);
    gl_Position = aAlpha < 0.002 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * here;
  }`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColour;
  uniform float uDots;
  varying float vAcross;
  varying float vAlong;
  varying float vAlpha;
  void main() {
    float d = abs(vAcross);
    if (uDots > 0.0) d = length(vec2(vAcross, (fract(vAlong * uDots) - 0.5) / uDots * 9.0));
    float aa = fwidth(vAcross) + 1e-3;
    float core = 1.0 - smoothstep(0.34 - aa, 0.34 + aa, d);
    // A dark sheath keeps the light readable on pale tables and pale pieces.
    float sheath = 0.42 * (1.0 - smoothstep(0.34, 1.0, d));
    float alpha = max(core, sheath);
    gl_FragColor = vec4(mix(vec3(0.0, 0.03, 0.025), uColour, core / max(alpha, 1e-3)), alpha * vAlpha);
    #include <colorspace_fragment>
  }`;

/** Arcs of light from cell to cell, all of one colour in a single draw call. */
export class Beams extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private readonly ends: readonly [InstancedBufferAttribute, InstancedBufferAttribute];
  private readonly swings: InstancedBufferAttribute;
  private readonly alpha: InstancedBufferAttribute;
  private goal: readonly number[] = [];

  constructor(
    readonly slots: number,
    steps: number,
    colour: Color,
    width: number,
    dots = 0,
  ) {
    const geometry = new InstancedBufferGeometry();
    const position: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= steps; i++) {
      position.push(i / steps, -1, 0, i / steps, 1, 0);
      if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    const attribute = (size: number) =>
      new InstancedBufferAttribute(new Float32Array(slots * size), size);
    const [from, to, swings, alpha] = [attribute(3), attribute(3), attribute(1), attribute(1)];
    geometry.setAttribute('aFrom', from);
    geometry.setAttribute('aTo', to);
    geometry.setAttribute('aSwing', swings);
    geometry.setAttribute('aAlpha', alpha);
    geometry.instanceCount = 0;
    super(
      geometry,
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        // Seen through plates and pieces: a way that disappears on its way explains nothing.
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        side: 2,
        uniforms: {
          uColour: { value: colour },
          uWidth: { value: width },
          uDots: { value: dots },
        },
      }),
    );
    this.ends = [from, to];
    this.swings = swings;
    this.alpha = alpha;
    this.frustumCulled = false;
    this.renderOrder = 4;
    this.visible = false;
  }

  /** Lays the arcs anew, all of them dark. */
  lay(arcs: readonly (readonly [Vector3, Vector3])[]) {
    const count = Math.min(this.slots, arcs.length);
    arcs.slice(0, count).forEach(([a, b], i) => {
      this.ends[0].setXYZ(i, a.x, a.y, a.z);
      this.ends[1].setXYZ(i, b.x, b.y, b.z);
      this.swings.setX(i, swing(a, b));
      this.alpha.setX(i, 0);
    });
    for (const attribute of [...this.ends, this.swings, this.alpha]) attribute.needsUpdate = true;
    this.geometry.instanceCount = count;
    this.goal = [];
    this.visible = false;
  }

  /** Fades every arc to its own brightness; arcs that are not listed go dark. */
  show(ticker: Ticker, wanted: readonly Shine[], seconds: number) {
    const count = this.geometry.instanceCount;
    const goal = Array.from({ length: count }, (_, i) => wanted[i]?.alpha ?? 0);
    if (goal.length === this.goal.length && goal.every((a, i) => a === this.goal[i])) return;
    this.goal = goal;
    const from = Array.from({ length: count }, (_, i) => this.alpha.getX(i));
    const last = Math.max(0, ...wanted.map(({ delay = 0 }) => delay));
    const whole = last + seconds;
    this.visible = true;
    ticker.run(`beams:${this.id}`, {
      duration: whole,
      apply: (t) => {
        goal.forEach((to, i) => {
          const k = t === 1 ? 1 : (t * whole - (wanted[i]?.delay ?? 0)) / (seconds || 1);
          const start = from[i] as number;
          this.alpha.setX(i, start + (to - start) * outCubic(Math.min(1, Math.max(0, k))));
        });
        this.alpha.needsUpdate = true;
      },
      done: () => {
        this.visible = goal.some((a) => a > 0);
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

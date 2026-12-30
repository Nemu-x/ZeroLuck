import {
  type BufferGeometry,
  Color,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshDepthMaterial,
  type MeshStandardMaterial,
  Quaternion,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { Field } from './field';
import { MARKS } from './glow';
import { inOut, outCubic, type Ticker } from './ticker';

const BURN = /* glsl */ `
  varying vec3 vLocal;
  varying float vBurn;
  float cell(vec3 p) {
    p = fract(p * 0.3183 + 0.1); p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float cloud(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(cell(i), cell(i + vec3(1,0,0)), f.x), mix(cell(i + vec3(0,1,0)), cell(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(cell(i + vec3(0,0,1)), cell(i + vec3(1,0,1)), f.x), mix(cell(i + vec3(0,1,1)), cell(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float burnFront() {
    float n = 0.65 * cloud(vLocal * 11.0 + 20.0) + 0.35 * cloud(vLocal * 27.0 + 50.0);
    return n - vBurn * 1.12 + 0.06;
  }`;

function patch(shader: WebGLProgramParametersWithUniforms, glow: boolean) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aBurn;\nvarying vec3 vLocal;\nvarying float vBurn;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;\nvBurn = aBurn;');
  const [chunk, light] = glow
    ? ['#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(4.2, 1.15, 0.28) * exp(-front * 22.0);']
    : ['#include <map_fragment>', ''];
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${BURN}`)
    .replace(
      chunk,
      `${chunk}
      if (vBurn > 0.0) {
        float front = burnFront();
        if (front < 0.0) discard;
        ${light}
      }`,
    );
}

/** Like the kit's `dissolvable`, but every instance of a `Herd` burns on its own. */
export function burnable<M extends MeshStandardMaterial>(material: M): M {
  material.onBeforeCompile = (shader) => patch(shader, true);
  material.customProgramCacheKey = () => 'burnable';
  return material;
}

/** One piece of a herd. `floor` is where it stands; `lift` and `hop` raise it from there. */
export class Actor {
  readonly floor = new Vector3();
  readonly lean = new Vector3();
  lift = 0;
  hop = 0;
  size = 1;
  /** 0 whole, 1 gone. */
  burn = 0;
  /** Where `lift` is heading. */
  raised = false;

  constructor(
    readonly herd: Herd,
    readonly slot: number,
    readonly turn: number,
  ) {}

  settle() {
    this.herd.write(this);
  }

  dispose() {
    this.herd.release(this);
  }
}

export interface Part {
  readonly geometry: BufferGeometry;
  readonly material: Material;
}

const matrix = new Matrix4();
const spin = new Quaternion();
const euler = new Euler();
const place = new Vector3();
const scale = new Vector3();

/** All pieces of one look: one draw call per part, and one for their contact shadows. */
export class Herd extends Group {
  private readonly meshes: readonly InstancedMesh[];
  private readonly poses: InstancedBufferAttribute;
  private readonly burns: InstancedBufferAttribute;
  private readonly shades: Field;
  private readonly depth = new MeshDepthMaterial();
  private readonly used = new Set<number>();

  constructor(
    parts: readonly Part[],
    private readonly capacity: number,
    shadows: boolean,
    shade = 1.3,
  ) {
    super();
    this.poses = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    this.poses.setUsage(DynamicDrawUsage);
    this.burns = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.depth.onBeforeCompile = (shader) => patch(shader, false);
    this.depth.customProgramCacheKey = () => 'burnable-depth';
    this.meshes = parts.map(({ geometry, material }) => {
      geometry.setAttribute('aBurn', this.burns);
      const mesh = new InstancedMesh(geometry, material, 0);
      mesh.instanceMatrix = this.poses;
      mesh.castShadow = mesh.receiveShadow = shadows;
      mesh.customDepthMaterial = this.depth;
      mesh.frustumCulled = false;
      return mesh;
    });
    this.shades = new Field(capacity, MARKS.contact, new Color(0, 0, 0), 1, [shade, shade], 'shadow');
    this.add(...this.meshes, this.shades);
  }

  /** Takes a piece out of the box. It shows once it has settled. */
  enter(turn = 0): Actor {
    let slot = 0;
    while (this.used.has(slot)) slot++;
    if (slot >= this.capacity) throw new Error('too many pieces');
    this.used.add(slot);
    const actor = new Actor(this, slot, turn);
    this.fit();
    return actor;
  }

  release({ slot }: Actor) {
    if (!this.used.delete(slot)) return;
    this.shades.light(slot, 0);
    this.poses.array.fill(0, slot * 16, slot * 16 + 16);
    this.poses.needsUpdate = true;
    this.fit();
  }

  private fit() {
    const count = Math.max(-1, ...this.used) + 1;
    for (const mesh of this.meshes) {
      mesh.count = count;
      mesh.visible = count > 0;
    }
  }

  write({ slot, floor, lean, turn, lift, hop, size, burn }: Actor) {
    if (!this.used.has(slot)) return;
    const height = lift + hop;
    place.copy(floor).setY(floor.y + height);
    // Leaning happens in the board's frame, turning in the piece's own.
    spin.setFromEuler(euler.set(lean.x, lean.y, lean.z)).multiply(QUARTER.setFromAxisAngle(UP, turn));
    matrix.compose(place, spin, scale.setScalar(size));
    matrix.toArray(this.poses.array, slot * 16);
    this.poses.needsUpdate = true;
    if (this.burns.getX(slot) !== burn) {
      this.burns.setX(slot, burn);
      this.burns.needsUpdate = true;
    }
    this.shades.put(slot, place.setY(floor.y + 0.004));
    this.shades.light(slot, size > 0.05 ? (0.95 / (1 + height * 5)) * (1 - burn) : 0);
  }

  override dispose() {
    this.removeFromParent();
    this.shades.dispose();
    this.depth.dispose();
    for (const mesh of this.meshes) mesh.dispose();
  }
}

const UP = new Vector3(0, 1, 0);
const QUARTER = new Quaternion();

const keyOf = (actor: Actor) => `${actor.herd.id}:${actor.slot}`;

/** Key of one of a piece's tweens. */
export const motionKey = (what: 'go' | 'lift' | 'hop' | 'burn', actor: Actor) =>
  `${what}:${keyOf(actor)}`;

export function stopMotion(ticker: Ticker, actor: Actor) {
  for (const what of ['go', 'lift', 'hop', 'burn'] as const) ticker.stop(motionKey(what, actor));
}

/** Lifts a piece off the board, or puts it back. `seconds` is 0 with reduced motion. */
export function raise(ticker: Ticker, actor: Actor, raised: boolean, seconds: number) {
  if (actor.raised === raised) return;
  actor.raised = raised;
  const from = actor.lift;
  const to = raised ? 0.3 : 0;
  ticker.run(motionKey('lift', actor), {
    duration: seconds,
    ease: raised ? outCubic : inOut,
    apply: (t) => {
      actor.lift = from + (to - from) * t;
      actor.settle();
    },
  });
}

export function hop(ticker: Ticker, actor: Actor, height: number, seconds: number, delay: number) {
  ticker.run(motionKey('hop', actor), {
    duration: seconds,
    delay,
    apply: (t) => {
      actor.hop = height * Math.sin(Math.PI * t ** 0.8);
      actor.settle();
    },
  });
}

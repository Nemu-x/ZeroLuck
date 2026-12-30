import type { BoardProps, Look, Quality } from '@zeroluck/engine';
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HalfFloatType,
  type Material,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type PerspectiveCamera,
  PointLight,
  Points,
  type Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { frameCamera, type Framing, ORBIT_LIMIT, type Orbit } from './camera';
import { disposeGlowPlane, Glow, type GlowMode, JADE, MARKS } from './glow';
import { ENVIRONMENT, type Workshop } from './materials';
import { paced } from './pace';
import { beforeToneMapping } from './scenery';
import { cornerPiece, type Surroundings, surroundingsOf } from './surroundings';
import { inOut, linear, outCubic, Ticker } from './ticker';
import type { Token } from './token';

/** What a stage draws from. `any` keeps it usable for every game's view and move. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyStageProps = Omit<BoardProps<any, any>, 'onPoint'>;

export interface StageHost {
  readonly gl: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly quality: Quality;
  readonly look: Look;
  readonly requestFrame: () => void;
}

export interface StageLight {
  readonly colour: string;
  readonly power: number;
  readonly at: readonly [number, number, number];
  /** Linear colour of the event sparks. */
  readonly sparks: readonly [number, number, number];
}

/** A mark that should be on the board now. */
export interface Mark {
  readonly body: string;
  readonly colour: Color;
  readonly at: Vector3;
  readonly delay: number;
  readonly alpha: number;
  readonly gain?: number;
  readonly size?: readonly [number, number];
  readonly mode?: GlowMode;
}

/** Light along a straight line of the board, spreading from `origin`. */
export interface LightLine {
  readonly from: Vector3;
  readonly to: Vector3;
  readonly origin: Vector3;
}

/** Frames per second of what moves around a board on its own. */
const AMBIENT_FPS = 30;

export const clamp = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * What every board's scene has in common. React hands a stage props; the stage
 * works out what changed, animates that, and requests frames only while
 * something moves. Subclasses build their board, then call `finish`.
 */
export abstract class BoardStage<P extends AnyStageProps, K extends Workshop = Workshop> {
  protected readonly ticker: Ticker;
  protected readonly root = new Group();
  protected readonly eventLight: PointLight | null;
  protected props: P | null = null;
  protected aspect = 1;
  private sparks: Points<BufferGeometry, ShaderMaterial> | null = null;
  private composer: EffectComposer | null = null;
  private readonly marks = new Map<string, { readonly glow: Glow; alpha: number }>();
  private readonly lines = new Map<string, Glow>();
  private table: Mesh | null = null;
  private surroundings: Surroundings | null = null;
  private time = 12;
  private readonly breath: ReturnType<typeof paced>;
  private orbit: Orbit = { azimuth: 0, tilt: 0 };
  private wanted: Orbit = { azimuth: 0, tilt: 0 };

  constructor(
    protected readonly host: StageHost,
    protected readonly kit: K,
    private readonly light: StageLight,
  ) {
    this.ticker = new Ticker(host.requestFrame);
    this.breath = paced(host.requestFrame, AMBIENT_FPS);
    const { tier } = kit;
    host.scene.environment = kit.environment;
    host.scene.environmentIntensity = ENVIRONMENT;

    const key = new DirectionalLight(light.colour, light.power);
    key.position.set(...light.at);
    if (tier.shadow) {
      key.castShadow = true;
      key.shadow.mapSize.setScalar(tier.shadow);
      key.shadow.radius = tier.shadow > 1024 ? 5 : 3;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.015;
      const eye = key.shadow.camera;
      eye.left = eye.bottom = -7;
      eye.right = eye.top = 7;
      eye.near = 1;
      eye.far = 22;
    }
    this.root.add(key);
    this.eventLight = tier.eventLight ? new PointLight(JADE, 0, 6, 1.6) : null;
    if (this.eventLight) this.root.add(this.eventLight);
  }

  abstract update(props: P): void;

  /** The point a tap at this place in the viewport means. */
  abstract pick(x: number, y: number, width: number, height: number): number | null;

  /** What the camera must show at the current aspect. */
  protected abstract framing(): Framing;

  /** Called when the viewport changes shape, before the camera moves. */
  protected rearrange() {}

  /** Shows what a press or hover on `point` would do. Boards may ignore it. */
  preview(point: number | null) {
    void point;
  }

  /** Where a point is in the viewport, if the board knows. */
  locate(point: number, width: number, height: number): readonly [number, number] | null {
    void [point, width, height];
    return null;
  }

  // Construction

  protected finish() {
    const { tier } = this.kit;
    this.settle();
    if (tier.sparks) this.sparks = this.buildSparks(tier.sparks);
    if (tier.bloom) this.composer = this.buildComposer();
    this.host.scene.add(this.root);
  }

  /** Puts the board into the world of its field instead of on the leather table. */
  private settle() {
    const { kit, table, host } = this;
    if (!kit.world || !table) return;
    const { background, name } = kit.world;
    const horizon = beforeToneMapping(background, host.gl.toneMappingExposure);
    if (kit.tier.bloom) host.scene.background = horizon;
    table.visible = false;
    this.surroundings = surroundingsOf(name, { kit, floor: table.position.y, horizon });
    this.surroundings.pose?.(this.time);
    this.root.add(this.surroundings.group);
  }

  /** What a world puts on the corners of a rectangular frame. `middle` is that of the frame's timber. */
  protected corners(x: number, z: number, y: number, radius: number, parent: Object3D = this.root) {
    const { world } = this.kit;
    if (!world) return;
    const piece = cornerPiece(world.name, this.kit, radius);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const copy = piece.clone();
      // A pipe is higher than the moulding it replaces.
      copy.position.set(sx * x, y + (world.pipe ? 0.07 : 0), sz * z);
      parent.add(copy);
    }
  }

  /** Glows may exceed white only where bloom can turn the excess into light. */
  protected gain(wanted: number) {
    return this.kit.tier.bloom ? wanted : 1;
  }

  protected add(
    geometry: BufferGeometry,
    material: Material,
    parent: Object3D = this.root,
    { cast = false, receive = true, y = 0 } = {},
  ) {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.position.y = y;
    if (material === this.kit.tabletop) this.table = mesh;
    parent.add(mesh);
    return mesh;
  }

  private buildSparks(count: number) {
    const seeds: number[] = [];
    for (let i = 0; i < count; i++) {
      const f = (n: number) => {
        const v = Math.sin((i + 1) * n) * 43758.5453;
        return v - Math.floor(v);
      };
      seeds.push(f(12.9898), f(78.233), f(37.719), f(4.898));
    }
    const geometry = this.kit.own(new BufferGeometry());
    geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('seed', new Float32BufferAttribute(seeds, 4));
    const material = this.kit.own(
      new ShaderMaterial({
        toneMapped: false,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: {
          uT: { value: 0 },
          uPixel: { value: 1 },
          uGain: { value: this.gain(3.4) },
          uTint: { value: new Color(...this.light.sparks) },
        },
        vertexShader: /* glsl */ `
          attribute vec4 seed;
          uniform float uT, uPixel;
          varying float vLife;
          void main() {
            float t = clamp((uT - seed.w * 0.45) / 0.55, 0.0, 1.0);
            float a = seed.x * 6.2832 + t * (seed.y - 0.5) * 2.0;
            float r = 0.12 + 0.24 * sqrt(seed.y) + t * 0.45 * seed.z;
            vec3 p = vec3(cos(a) * r, 0.15 + seed.z * 0.2 + t * (0.5 + seed.y * 1.1), sin(a) * r);
            vLife = t > 0.0 ? (1.0 - t) * smoothstep(0.0, 0.12, t) : 0.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = uPixel * (0.4 + seed.z) * vLife;
          }`,
        fragmentShader: /* glsl */ `
          varying float vLife;
          uniform float uGain;
          uniform vec3 uTint;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float a = exp(-d * d * 5.0) * vLife * 1.6;
            gl_FragColor = vec4(uTint * uGain, a);
            #include <colorspace_fragment>
          }`,
      }),
    );
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    points.visible = false;
    points.renderOrder = 3;
    this.root.add(points);
    return points;
  }

  private buildComposer() {
    const { gl, scene, camera } = this.host;
    const composer = new EffectComposer(
      gl,
      new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }),
    );
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.32, 0.55, 1));
    composer.addPass(new OutputPass());
    return composer;
  }

  // Frame loop and camera

  tick(delta: number) {
    this.ticker.tick(delta);
    // The low tier is for devices that should not draw without need.
    if (!this.surroundings?.pose || !this.props || this.props.reducedMotion || !this.kit.tier.sparks) return;
    this.time += Math.min(delta, 0.1);
    this.surroundings.pose(this.time);
    this.breath.request();
  }

  render() {
    if (this.composer) this.composer.render();
    else this.host.gl.render(this.host.scene, this.host.camera);
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.aspect = width / height;
    this.composer?.setPixelRatio(this.host.gl.getPixelRatio());
    this.composer?.setSize(width, height);
    if (this.sparks) {
      const pixel = this.sparks.material.uniforms.uPixel as { value: number };
      pixel.value = this.host.gl.getPixelRatio() * Math.min(width, height) * 0.024;
    }
    this.rearrange();
    this.aim();
  }

  private aim() {
    frameCamera(this.host.camera, this.aspect, this.framing(), this.orbit);
    this.host.requestFrame();
  }

  /** Turns the view by a drag, in fractions of the viewport. */
  turn(dx: number, dy: number) {
    this.wanted = {
      azimuth: clamp(this.wanted.azimuth - dx * 1.6, ORBIT_LIMIT.azimuth),
      tilt: clamp(this.wanted.tilt + dy * 1.1, ORBIT_LIMIT.tilt),
    };
    const from = this.orbit;
    const to = this.wanted;
    this.ticker.run('orbit', {
      duration: this.motion(0.28),
      ease: outCubic,
      apply: (t) => {
        this.orbit = {
          azimuth: mix(from.azimuth, to.azimuth, t),
          tilt: mix(from.tilt, to.tilt, t),
        };
        this.aim();
      },
    });
  }

  /** Viewport position of a place in the world. */
  protected toScreen(at: Vector3, width: number, height: number): readonly [number, number] {
    const v = at.clone().project(this.host.camera);
    return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height];
  }

  /**
   * The point nearest to a screen position, so every point owns all the space
   * around it. `height` is that of a piece standing there: its top counts too.
   */
  protected nearest(
    count: number,
    foot: (point: number) => Vector3,
    height: (point: number) => number,
    reach: number,
    [x, y, width, tall]: readonly [number, number, number, number],
  ): number | null {
    let best: number | null = null;
    let closest = Infinity;
    for (let p = 0; p < count; p++) {
      const at = foot(p);
      const [bx, by] = this.toScreen(at, width, tall);
      at.y += height(p);
      const [px, py] = this.toScreen(at, width, tall);
      const [ex, ey] = this.toScreen(at.setX(at.x + reach), width, tall);
      const limit = Math.max(24, Math.hypot(ex - px, ey - py));
      const distance = Math.min(Math.hypot(x - px, y - py), Math.hypot(x - bx, y - by));
      if (distance < limit && distance < closest) {
        closest = distance;
        best = p;
      }
    }
    return best;
  }

  // Motion

  /** Movement time; reduced motion turns it into a cut. */
  protected motion(seconds: number) {
    return this.props?.reducedMotion ? 0 : seconds;
  }

  /** Stops leftovers of an event that belongs to a position no longer shown. */
  protected quiet() {
    this.ticker.stop('sparks');
    if (this.sparks) this.sparks.visible = false;
    if (this.eventLight) this.eventLight.intensity = 0;
    this.ticker.stop('light');
  }

  /** A ring of light spreading over the board from one spot. `floor` is the height of that board. */
  protected wave(
    at: Vector3,
    colour: Color,
    alpha: number,
    reach: number,
    duration: number,
    mode: GlowMode = 'light',
    floor = 0,
  ) {
    const wave = new Glow(MARKS.wave, colour, this.gain(1.6), [reach * 2, reach * 2], mode);
    wave.position.copy(at).setY(floor + 0.019);
    this.root.add(wave);
    const key = `wave:${wave.id}`;
    this.ticker.run(key, {
      duration,
      ease: outCubic,
      apply: (t) => {
        wave.set('uGrow', mix(0.36, reach * 0.95, t));
        wave.set('uAlpha', alpha * (1 - t));
      },
      done: () => wave.dispose(),
    });
  }

  protected flash(
    at: Vector3,
    colour: Color,
    power: number,
    duration: number,
    delay = 0,
    floor = 0,
  ) {
    const light = this.eventLight;
    if (!light) return;
    this.ticker.run('light', {
      duration,
      delay,
      apply: (t) => {
        light.position.copy(at).setY(floor + 1.7);
        light.color.copy(colour);
        light.intensity = power * Math.sin(Math.PI * t ** 0.5);
      },
    });
  }

  protected scatter(at: Vector3, delay = 0.1) {
    const { sparks } = this;
    if (!sparks) return;
    const time = sparks.material.uniforms.uT as { value: number };
    sparks.position.copy(at);
    this.ticker.run('sparks', {
      duration: 1.35,
      delay,
      apply: (t) => {
        sparks.visible = t < 1;
        time.value = t;
      },
    });
  }

  /** Lifts a token off the board, or puts it back. */
  protected raise(id: number, token: Token, raised: boolean) {
    if (token.raised === raised) return;
    token.raised = raised;
    const up = raised ? 0.3 : 0;
    const from = token.lift;
    this.ticker.run(`lift:${id}`, {
      duration: this.motion(up ? 0.3 : 0.24),
      ease: up ? outCubic : inOut,
      apply: (t) => {
        token.lift = mix(from, up, t);
        token.settle();
      },
    });
  }

  protected jumpInPlace(
    id: number,
    token: Token,
    height: number,
    duration: number,
    delay: number,
  ) {
    this.ticker.run(`hop:${id}`, {
      duration,
      delay,
      apply: (t) => {
        token.hop = height * Math.sin(Math.PI * t ** 0.8);
        token.settle();
      },
    });
  }

  /** Dims the material of a side that lost, or restores it. */
  protected dim(look: MeshStandardMaterial, lost: boolean, duration: number, delay: number) {
    const from = look.envMapIntensity;
    const shade = look.color.clone();
    const full = (look.userData.full ??= look.color.clone()) as Color;
    const bright = (look.userData.bright ??= from) as number;
    const to = lost ? full.clone().multiplyScalar(0.5) : full;
    this.ticker.run(`look:${look.uuid}`, {
      duration,
      delay,
      apply: (t) => {
        look.envMapIntensity = mix(from, lost ? (bright * 0.36) / 0.62 : bright, t);
        look.color.lerpColors(shade, to, t);
      },
    });
  }

  protected fadeColour(key: string, colour: Color, to: Color, duration: number) {
    const from = colour.clone();
    this.ticker.run(key, { duration, apply: (t) => colour.lerpColors(from, to, t) });
  }

  // Marks and lines

  protected clearMarks() {
    for (const [key, { glow }] of this.marks) {
      glow.dispose();
      this.ticker.stop(`mark:${key}`);
    }
    this.marks.clear();
  }

  /** Fades marks in and out until exactly the wanted ones are shown. Keys give them identity. */
  protected showMarks(wanted: ReadonlyMap<string, Mark>) {
    for (const [key, { glow }] of this.marks) {
      if (wanted.has(key)) continue;
      this.marks.delete(key);
      const from = glow.alpha;
      this.ticker.stop(`mark:${key}`);
      this.ticker.run(`fade:${glow.id}`, {
        duration: 0.16,
        apply: (t) => glow.set('uAlpha', from * (1 - t)),
        done: () => glow.dispose(),
      });
    }
    for (const [key, want] of wanted) {
      const { body, colour, at, delay, alpha, gain = 1.35, size, mode } = want;
      let shown = this.marks.get(key);
      if (shown?.alpha === alpha) continue;
      const wait = shown ? 0 : delay;
      if (!shown) {
        const glow = new Glow(body, colour, this.gain(gain), size && [...size], mode);
        glow.position.copy(at);
        this.root.add(glow);
        shown = { glow, alpha };
        this.marks.set(key, shown);
      }
      shown.alpha = alpha;
      const { glow } = shown;
      const from = glow.alpha;
      this.ticker.run(`mark:${key}`, {
        duration: 0.26,
        delay: wait,
        ease: outCubic,
        apply: (t) => glow.set('uAlpha', mix(from, alpha, t)),
      });
    }
  }

  /**
   * Shows exactly these lines and returns the keys of the new ones. `live` keeps
   * and fades old ones; `play` lets the light run, starting after `wait`.
   */
  protected showLines(
    wanted: ReadonlyMap<string, LightLine>,
    colour: Color,
    { live, play, wait }: { live: boolean; play: boolean; wait: number },
    {
      mode,
      height = 0.0205,
      strength = 1,
    }: { readonly mode?: GlowMode; readonly height?: number; readonly strength?: number } = {},
  ): string[] {
    for (const key of [...this.lines.keys()]) {
      if (wanted.has(key) && live) continue;
      const glow = this.lines.get(key) as Glow;
      this.lines.delete(key);
      const from = glow.alpha;
      this.ticker.stop(key);
      this.ticker.run(`fade:${glow.id}`, {
        duration: live ? 0.4 : 0,
        apply: (t) => glow.set('uAlpha', from * (1 - t)),
        done: () => glow.dispose(),
      });
    }
    const fresh: string[] = [];
    for (const [key, { from, to, origin }] of wanted) {
      if (this.lines.has(key)) continue;
      fresh.push(key);
      const glow = Glow.line(from, to, origin, colour, this.gain(1.9), mode);
      glow.position.y = height;
      this.root.add(glow);
      this.lines.set(key, glow);
      const reach = from.distanceTo(to) + 1.4;
      this.ticker.run(key, {
        duration: play ? 0.95 : 0,
        delay: play ? wait : 0,
        ease: linear,
        apply: (t) => {
          glow.set('uGrow', mix(0.2, reach, inOut(Math.min(1, t * 1.25))));
          glow.set('uSteady', mix(1.5, 0.62, t));
          glow.set('uAlpha', strength * Math.min(1, t * 8));
        },
      });
    }
    return fresh;
  }

  dispose() {
    this.breath.stop();
    this.ticker.clear();
    this.eventLight?.dispose();
    this.root.traverse((o) => {
      if (o instanceof DirectionalLight) o.dispose();
      if (o instanceof Glow) o.material.dispose();
    });
    if (this.composer) {
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.dispose();
    }
    this.root.removeFromParent();
    this.host.scene.environment = null;
    this.kit.dispose();
    disposeGlowPlane();
  }
}

import type { MorrisBoardProps, Quality, Side } from '@zeroluck/engine';
import {
  AdditiveBlending,
  type BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HalfFloatType,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  BufferGeometry as Geometry,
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
import { type Change, diffViews, movePieces, type Piece } from './diff';
import { disposeGlowPlane, EMBER, Glow, JADE, type MarkKind, PALE } from './glow';
import { ENVIRONMENT, Kit, otherSide, type PieceLook } from './kit';
import {
  areNeighbours,
  type Arrangement,
  arrangementFor,
  EDGES,
  FRAME,
  frameCamera,
  millsWithin,
  ORBIT_LIMIT,
  type Orbit,
  pointPosition,
  SLAB,
  TABLE_Y,
  TRAY_CENTRE,
  TRAY_HALF_LENGTH,
  TRAY_HALF_WIDTH,
  TRAY_Y,
  trayPosition,
  traySign,
} from './layout';
import {
  disc,
  eyelet,
  inlayStrip,
  ivoryPiece,
  mitredFrame,
  moulding,
  onyxInlay,
  onyxPiece,
  slimRing,
  tableDisc,
} from './shapes';
import { inOut, linear, outCubic, Ticker } from './ticker';

export type StageProps = Omit<MorrisBoardProps, 'onPoint'>;

/** Size of the winner's token on the medallion. */
const CROWN = 1.3;
const clamp = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A piece in the scene. `floor` is where it stands; `lift` and `hop` raise it from there. */
class Token {
  readonly group = new Group();
  readonly body = new Group();
  readonly floor = new Vector3();
  readonly shade = new Glow('contact', new Color(0, 0, 0), 1, [1.3, 1.3]);
  lift = 0;
  hop = 0;
  /** Where `lift` is heading. */
  raised = false;

  constructor(
    readonly side: Side,
    turn: number,
    scale = 1,
  ) {
    this.body.rotation.y = turn;
    this.group.scale.setScalar(scale);
    this.shade.set('uAlpha', 1);
    this.shade.position.y = 0.004;
    this.group.add(this.body, this.shade);
  }

  settle() {
    const height = this.lift + this.hop;
    this.group.position.copy(this.floor);
    this.body.position.y = height;
    this.shade.set('uAlpha', 0.95 / (1 + height * 5));
    this.shade.scale.setScalar(1 + height * 0.35);
  }

  wear(look: PieceLook) {
    this.body.children.forEach((child, i) => {
      (child as Mesh).material = i === 0 ? look.body : look.inlay;
    });
  }

  dispose() {
    this.group.removeFromParent();
    this.shade.dispose();
  }
}

interface Mark {
  readonly glow: Glow;
  alpha: number;
}

/**
 * The whole scene as one object. React hands it props; it works out what
 * changed, animates that, and requests frames only while something moves.
 */
export class Stage {
  private readonly kit: Kit;
  private readonly ticker: Ticker;
  private readonly root = new Group();
  private readonly trays: readonly [Group, Group];
  private readonly lamps: readonly [MeshBasicMaterial, MeshBasicMaterial];
  private readonly shapes: readonly [readonly BufferGeometry[], readonly BufferGeometry[]];
  private readonly net: Glow;
  private readonly eventLight: PointLight | null;
  private readonly sparks: Points<BufferGeometry, ShaderMaterial> | null;
  private readonly composer: EffectComposer | null;
  private readonly marks = new Map<string, Mark>();
  private readonly millGlows = new Map<string, Glow>();
  private readonly tokens = new Map<number, Token>();
  private readonly ghosts = new Set<Token>();
  private crown: Token | null = null;
  /** Whose tray lamp is on. */
  private lit: Side | null = null;
  private pieces: readonly Piece[] = [];
  private props: StageProps | null = null;
  private arrangement: Arrangement = 'rows';
  private aspect = 1;
  private orbit: Orbit = { azimuth: 0, tilt: 0 };
  private wanted: Orbit = { azimuth: 0, tilt: 0 };

  constructor(
    private readonly gl: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    quality: Quality,
    private readonly requestFrame: () => void,
  ) {
    this.kit = new Kit(gl, quality);
    this.ticker = new Ticker(requestFrame);
    const { kit } = this;
    const { tier } = kit;

    scene.environment = kit.environment;
    scene.environmentIntensity = ENVIRONMENT;

    const key = new DirectionalLight('#fff3e4', 2.5);
    key.position.set(-6, 9.5, 1.2);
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

    const body = kit.own(ivoryPiece(tier.segments));
    this.shapes = [[body], [kit.own(onyxPiece()), kit.own(onyxInlay(tier.segments))]];

    this.buildBoard();
    const lamp = () => kit.own(new MeshBasicMaterial({ color: '#0a1211', toneMapped: false }));
    this.lamps = [lamp(), lamp()];
    this.trays = [this.buildTray(this.lamps[0]), this.buildTray(this.lamps[1])];
    this.net = this.glow('net', JADE, 1.7, [7, 7]);
    this.net.position.y = 0.021;
    this.root.add(this.net, ...this.trays);

    this.sparks = tier.sparks ? this.buildSparks(tier.sparks) : null;
    this.composer = tier.bloom ? this.buildComposer() : null;
    scene.add(this.root);
  }

  // Construction

  /** Glows may exceed white only where bloom can turn the excess into light. */
  private gain(wanted: number) {
    return this.kit.tier.bloom ? wanted : 1;
  }

  private glow(kind: MarkKind, colour: Color, gain: number, size?: [number, number]) {
    return new Glow(kind, colour, this.gain(gain), size);
  }

  private add(
    geometry: BufferGeometry,
    material: Material,
    parent: Object3D,
    { cast = false, receive = true, y = 0 } = {},
  ) {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.position.y = y;
    parent.add(mesh);
    return mesh;
  }

  private buildBoard() {
    const { kit, root } = this;
    const { segments } = kit.tier;
    const steps = kit.tier.normals ? 4 : 2;

    this.add(kit.own(tableDisc(13)), kit.table, root, { y: TABLE_Y });
    const slab = kit.own(new PlaneGeometry(SLAB * 2, SLAB * 2).rotateX(-Math.PI / 2));
    this.add(slab, kit.slate, root);
    const frame = moulding(FRAME, 0.075, TABLE_Y, 0.035, steps);
    this.add(kit.own(mitredFrame(SLAB, SLAB, frame)), kit.wood, root, { cast: true });
    const fillet = [
      [-0.055, 0.001],
      [-0.045, 0.012],
      [-0.012, 0.012],
      [0, 0.001],
    ] as const;
    this.add(kit.own(mitredFrame(SLAB, SLAB, fillet)), kit.brass, root);

    const place = new Object3D();
    const strip = kit.own(inlayStrip());
    const lines = new InstancedMesh(strip, kit.brass, EDGES.length);
    const grooves = new InstancedMesh(strip, kit.recess, EDGES.length);
    EDGES.forEach(([a, b], i) => {
      const from = pointPosition(a, false);
      const along = pointPosition(b, false).sub(from);
      place.position.copy(from).addScaledVector(along, 0.5);
      place.rotation.y = Math.atan2(-along.z, along.x);
      place.scale.set(along.length() - 0.34, 1, 1);
      place.updateMatrix();
      lines.setMatrixAt(i, place.matrix);
      place.scale.set(along.length() - 0.3, 0.35, 1.75);
      place.updateMatrix();
      grooves.setMatrixAt(i, place.matrix);
    });
    const rings = new InstancedMesh(kit.own(eyelet(segments)), kit.brass, 24);
    const wells = new InstancedMesh(kit.own(disc(0.2, segments)), kit.recess, 24);
    place.rotation.set(0, 0, 0);
    place.scale.setScalar(1);
    for (let p = 0; p < 24; p++) {
      place.position.copy(pointPosition(p, false));
      place.updateMatrix();
      rings.setMatrixAt(p, place.matrix);
      place.position.y = 0.0025;
      place.updateMatrix();
      wells.setMatrixAt(p, place.matrix);
    }
    for (const mesh of [lines, grooves, rings, wells]) {
      mesh.receiveShadow = true;
      kit.own(mesh);
      root.add(mesh);
    }
    this.buildMedallion();
  }

  /** The emblem in the empty middle: a zero, struck through, as in "no luck". */
  private buildMedallion() {
    const { kit, root } = this;
    const { segments } = kit.tier;
    for (const radius of [0.62, 0.56]) {
      this.add(kit.own(slimRing(radius, segments)), kit.brass, root);
    }
    const zero = this.add(kit.own(eyelet(segments)), kit.brass, root);
    zero.scale.set(1.25, 1, 1.75);
    const strip = kit.own(inlayStrip());
    const slash = this.add(strip, kit.brass, root);
    slash.scale.set(0.74, 1, 0.8);
    slash.rotation.y = Math.PI / 3.1;
    const ticks = kit.own(new InstancedMesh(strip, kit.brass, 24));
    const place = new Object3D();
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const long = i % 6 === 0;
      const radius = long ? 0.7 : 0.665;
      place.scale.set(long ? 0.12 : 0.05, 0.8, 0.45);
      place.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      place.rotation.y = -angle;
      place.updateMatrix();
      ticks.setMatrixAt(i, place.matrix);
    }
    root.add(ticks);
  }

  /** Built along x, with its lamp on the +z side that faces away from the board. */
  private buildTray(lamp: MeshBasicMaterial) {
    const { kit } = this;
    const tray = new Group();
    const [hx, hz] = [TRAY_HALF_LENGTH, TRAY_HALF_WIDTH - 0.04];
    const steps = kit.tier.normals ? 3 : 2;
    const floor = new PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2);
    // Same scale of stone as on the board, instead of one stretched copy.
    const uv = floor.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 0.3 + (uv.getY(i) * hz) / hx);
    this.add(kit.own(floor), kit.slate, tray);
    const rim = moulding(0.15, 0.1, TABLE_Y - TRAY_Y, 0.03, steps);
    this.add(kit.own(mitredFrame(hx, hz, rim)), kit.wood, tray, { cast: true });
    const wells = new InstancedMesh(kit.own(slimRing(0.33, kit.tier.segments)), kit.brass, 9);
    const place = new Object3D();
    for (let i = 0; i < 9; i++) {
      place.position.copy(trayPosition(0, i, 'rows', false)).setY(0).setZ(0);
      place.updateMatrix();
      wells.setMatrixAt(i, place.matrix);
    }
    wells.receiveShadow = true;
    kit.own(wells);
    tray.add(wells);
    const light = this.add(kit.box(1.5, 0.012, 0.035), lamp, tray, { receive: false, y: 0.1 });
    light.position.z = hz + 0.075;
    return tray;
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
    const geometry = this.kit.own(new Geometry());
    geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('seed', new Float32BufferAttribute(seeds, 4));
    const material = this.kit.own(
      new ShaderMaterial({
        toneMapped: false,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uT: { value: 0 }, uPixel: { value: 1 }, uGain: { value: this.gain(3.4) } },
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
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float a = exp(-d * d * 5.0) * vLife * 1.6;
            gl_FragColor = vec4(vec3(1.0, 0.38, 0.12) * uGain, a);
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
    const composer = new EffectComposer(
      this.gl,
      new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }),
    );
    composer.addPass(new RenderPass(this.scene, this.camera));
    composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.32, 0.55, 1));
    composer.addPass(new OutputPass());
    return composer;
  }

  // Frame loop and camera

  tick(delta: number) {
    this.ticker.tick(delta);
  }

  render() {
    if (this.composer) this.composer.render();
    else this.gl.render(this.scene, this.camera);
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.aspect = width / height;
    this.composer?.setPixelRatio(this.gl.getPixelRatio());
    this.composer?.setSize(width, height);
    if (this.sparks) {
      const pixel = this.sparks.material.uniforms.uPixel as { value: number };
      pixel.value = this.gl.getPixelRatio() * Math.min(width, height) * 0.024;
    }
    const arrangement = arrangementFor(this.aspect);
    if (arrangement !== this.arrangement) {
      this.arrangement = arrangement;
      if (this.props) this.reposition();
    }
    this.aim();
  }

  private aim() {
    frameCamera(this.camera, this.aspect, this.arrangement, this.orbit);
    this.requestFrame();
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
      duration: this.props?.reducedMotion ? 0 : 0.28,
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

  /** The point nearest to a screen position, so every point owns all the space around it. */
  pick(x: number, y: number, width: number, height: number): number | null {
    if (!this.props) return null;
    let best: number | null = null;
    let nearest = Infinity;
    const v = new Vector3();
    const screen = (from: Vector3) => {
      v.copy(from).project(this.camera);
      return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height] as const;
    };
    for (let p = 0; p < 24; p++) {
      const at = pointPosition(p, this.props.flipped);
      const [bx, by] = screen(at);
      if (this.props.view.points[p]) at.y = 0.14;
      const [px, py] = screen(at);
      const [ex, ey] = screen(at.setX(at.x + 0.62));
      const reach = Math.max(24, Math.hypot(ex - px, ey - py));
      const distance = Math.min(Math.hypot(x - px, y - py), Math.hypot(x - bx, y - by));
      if (distance < reach && distance < nearest) {
        nearest = distance;
        best = p;
      }
    }
    return best;
  }

  // Props to motion

  update(props: StageProps) {
    const before = this.props;
    this.props = props;
    const change = before ? diffViews(before.view, props.view, props.lastMove) : 'snap';
    const live = before !== null && change !== 'snap';
    this.pieces = movePieces(this.pieces, props.view, change);
    this.syncTokens(change);
    if (change === 'snap') this.quiet();
    const cut = change !== 'none' && props.reducedMotion;
    if (change === 'snap' || cut || before?.flipped !== props.flipped) this.reposition();

    const moving = live && change !== 'none' && !props.reducedMotion;
    let wait = 0;
    if (live && change !== 'none') {
      if (change.type === 'capture') wait = moving ? 0.75 : 0;
      else wait = moving ? this.travel(change) : 0;
    }

    this.syncSelection();
    this.syncMarks(wait);
    this.syncMills(before, live, wait);
    this.syncLamps(before === null);
    this.syncWinner(before, live, wait);
  }

  /** Movement time; reduced motion turns it into a cut. */
  private motion(seconds: number) {
    return this.props?.reducedMotion ? 0 : seconds;
  }

  /** Stops leftovers of an event that belongs to a position no longer shown. */
  private quiet() {
    for (const ghost of this.ghosts) ghost.dispose();
    this.ghosts.clear();
    this.ticker.stop('burn');
    this.ticker.stop('sparks');
    if (this.sparks) this.sparks.visible = false;
    if (this.eventLight) this.eventLight.intensity = 0;
    this.ticker.stop('light');
  }

  private makeToken(side: Side, turn: number, scale?: number) {
    const token = new Token(side, turn, scale);
    for (const geometry of this.shapes[side]) {
      const mesh = new Mesh(geometry, this.kit.recess);
      mesh.castShadow = mesh.receiveShadow = this.kit.tier.shadow > 0;
      token.body.add(mesh);
    }
    token.wear(this.kit.looks[side]);
    this.root.add(token.group);
    return token;
  }

  private syncTokens(change: Change) {
    const alive = new Set(this.pieces.map((p) => p.id));
    for (const [id, token] of [...this.tokens]) {
      if (alive.has(id)) continue;
      this.tokens.delete(id);
      for (const key of ['go', 'lift', 'hop']) this.ticker.stop(`${key}:${id}`);
      if (typeof change === 'object' && change.type === 'capture') this.burn(token);
      else token.dispose();
    }
    this.pieces.forEach((piece, i) => {
      if (this.tokens.has(piece.id)) return;
      // Hand-placed pieces are never perfectly square to the board.
      const turn = Math.sin(i * 7.3) * 0.06 + (piece.side === 1 ? Math.PI / 6 : 0);
      this.tokens.set(piece.id, this.makeToken(piece.side, turn));
    });
  }

  private spotOf(piece: Piece) {
    const flipped = this.props?.flipped ?? false;
    return piece.spot.on === 'board'
      ? pointPosition(piece.spot.point, flipped)
      : trayPosition(piece.side, piece.spot.index, this.arrangement, flipped);
  }

  private tokenAt(point: number) {
    const piece = this.pieces.find((p) => p.spot.on === 'board' && p.spot.point === point);
    return piece && { id: piece.id, token: this.tokens.get(piece.id) as Token };
  }

  /** Puts everything where it belongs, without motion. */
  private reposition() {
    const flipped = this.props?.flipped ?? false;
    for (const piece of this.pieces) {
      const token = this.tokens.get(piece.id);
      if (!token) continue;
      this.ticker.stop(`go:${piece.id}`);
      this.ticker.stop(`hop:${piece.id}`);
      token.hop = 0;
      token.body.rotation.x = token.body.rotation.z = 0;
      token.floor.copy(this.spotOf(piece));
      token.settle();
    }
    for (const side of [0, 1] as const) {
      const sign = traySign(side, flipped);
      const tray = this.trays[side];
      const rows = this.arrangement === 'rows';
      tray.position.set(rows ? 0 : sign * TRAY_CENTRE, TRAY_Y, rows ? sign * TRAY_CENTRE : 0);
      tray.rotation.y = rows ? (sign > 0 ? 0 : Math.PI) : (sign * Math.PI) / 2;
    }
    for (const mark of this.marks.values()) mark.glow.dispose();
    for (const key of this.marks.keys()) this.ticker.stop(`mark:${key}`);
    this.marks.clear();
    if (this.props) {
      this.syncMarks(0);
      this.syncMills(null, false, 0);
    }
  }

  /** Carries the moved piece and returns the seconds until it lands. */
  private travel(change: Extract<Change, { to: number }>): number {
    const moved = this.tokenAt(change.to);
    if (!moved) return 0;
    const { id, token } = moved;
    const from = token.floor.clone();
    const to = pointPosition(change.to, this.props?.flipped ?? false);
    const step = change.type === 'slide' && areNeighbours(change.from, change.to);
    const way = to.clone().sub(from).setY(0);
    const distance = way.length();
    way.normalize();
    const duration = step ? 0.42 + distance * 0.06 : 0.62 + distance * 0.025;
    const arc = step ? 0.05 : 0.75 + distance * 0.06;
    const lift = token.lift;
    token.raised = false;
    const tilt = step ? 0.05 : 0.2;
    this.ticker.stop(`lift:${id}`);
    this.ticker.run(`go:${id}`, {
      duration,
      apply: (t) => {
        const s = inOut(Math.min(1, t * 1.06));
        token.floor.lerpVectors(from, to, s);
        token.lift = lift * (1 - inOut(t)) + arc * Math.sin(Math.PI * t ** 0.85) ** (step ? 1 : 1.25);
        const lean = Math.sin(t * Math.PI * 2) * tilt * (1 - t);
        token.body.rotation.x = way.z * lean;
        token.body.rotation.z = -way.x * lean;
        token.settle();
      },
      done: () => {
        token.lift = 0;
        token.settle();
        if (!step) this.wave(to, PALE, 0.22, 0.95, 0.42);
      },
    });
    return duration;
  }

  /** A ring of light spreading over the board from one spot. */
  private wave(at: Vector3, colour: Color, alpha: number, reach: number, duration: number) {
    const wave = this.glow('wave', colour, 1.6, [reach * 2, reach * 2]);
    wave.position.copy(at).setY(0.019);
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

  private flash(at: Vector3, colour: Color, power: number, duration: number, delay = 0) {
    const light = this.eventLight;
    if (!light) return;
    this.ticker.run('light', {
      duration,
      delay,
      apply: (t) => {
        light.position.copy(at).setY(1.7);
        light.color.copy(colour);
        light.intensity = power * Math.sin(Math.PI * t ** 0.5);
      },
    });
  }

  /** A captured piece rises, tips over and burns away. */
  private burn(token: Token) {
    for (const ghost of this.ghosts) ghost.dispose();
    this.ghosts.clear();
    if (this.props?.reducedMotion) {
      token.dispose();
      return;
    }
    this.ghosts.add(token);
    token.wear(this.kit.burning[token.side]);
    const amount = this.kit.burn[token.side];
    amount.value = 0;
    const at = token.floor.clone();
    const start = token.lift;
    this.ticker.run('burn', {
      duration: 0.95,
      apply: (t) => {
        token.lift = mix(start, 0.62, outCubic(t));
        token.body.rotation.x = 0.5 * t * t;
        token.body.rotation.z = -0.32 * t * t;
        token.settle();
        amount.value = Math.max(0, (t - 0.14) / 0.86);
        token.shade.set('uAlpha', token.shade.alpha * (1 - t));
        if (t > 0.6) for (const mesh of token.body.children) mesh.castShadow = false;
      },
      done: () => {
        this.ghosts.delete(token);
        token.dispose();
      },
    });
    this.wave(at, EMBER, 0.6, 1.5, 0.7);
    this.flash(at, EMBER, 5, 0.95);
    const { sparks } = this;
    if (sparks) {
      const time = sparks.material.uniforms.uT as { value: number };
      sparks.position.copy(at);
      this.ticker.run('sparks', {
        duration: 1.35,
        delay: 0.1,
        apply: (t) => {
          sparks.visible = t < 1;
          time.value = t;
        },
      });
    }
  }

  private syncSelection() {
    const selected = this.props?.selected ?? null;
    for (const piece of this.pieces) {
      const token = this.tokens.get(piece.id);
      if (!token) continue;
      const raised = piece.spot.on === 'board' && piece.spot.point === selected;
      if (token.raised === raised) continue;
      token.raised = raised;
      const up = raised ? 0.3 : 0;
      const from = token.lift;
      this.ticker.run(`lift:${piece.id}`, {
        duration: this.motion(up ? 0.3 : 0.24),
        ease: up ? outCubic : inOut,
        apply: (t) => {
          token.lift = mix(from, up, t);
          token.settle();
        },
      });
    }
  }

  private syncMarks(wait: number) {
    const { props } = this;
    if (!props) return;
    const { view, lastMove } = props;
    const wanted = new Map<
      string,
      { kind: MarkKind; point: number; delay: number; alpha: number }
    >();
    const want = (kind: MarkKind, point: number, delay: number, alpha = 1) =>
      wanted.set(`${kind}:${point}`, { kind, point, delay, alpha });

    if (lastMove?.type === 'capture') want('taken', lastMove.at, wait);
    else if (lastMove && props.selected !== lastMove.to) want('arrived', lastMove.to, wait * 0.9);
    if (lastMove?.type === 'slide') want('departed', lastMove.from, wait * 0.5);
    if (props.showHints) {
      for (const p of props.targets) {
        if (p === props.selected) continue;
        const kind = !view.points[p] ? 'target' : view.capturing ? 'capturable' : 'movable';
        // With a piece in hand the question is where to go; other pieces step back.
        const quiet = kind === 'movable' && props.selected !== null;
        want(kind, p, wait * 0.8, quiet ? 0.3 : 1);
        // A mark for input wins over a memory of the last move.
        for (const old of ['arrived', 'departed', 'taken']) wanted.delete(`${old}:${p}`);
      }
    }
    if (props.selected !== null) want('selected', props.selected, 0);
    if (props.winner !== null) {
      view.points.forEach((v, p) => {
        if (v - 1 === props.winner) want('halo', p, wait + this.motion(0.5));
      });
    }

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
    for (const [key, { kind, point, delay, alpha }] of wanted) {
      const shown = this.marks.get(key);
      if (shown) {
        if (shown.alpha !== alpha) this.fadeMark(key, shown, alpha, 0);
        continue;
      }
      const colour =
        kind === 'capturable'
          ? EMBER
          : kind === 'arrived' || kind === 'departed' || kind === 'taken'
            ? PALE
            : JADE;
      const glow = this.glow(kind, colour, 1.35);
      glow.position.copy(pointPosition(point, props.flipped)).setY(0.02);
      this.root.add(glow);
      const mark = { glow, alpha };
      this.marks.set(key, mark);
      this.fadeMark(key, mark, alpha, delay);
    }
  }

  private fadeMark(key: string, mark: Mark, alpha: number, delay: number) {
    const from = mark.glow.alpha;
    mark.alpha = alpha;
    this.ticker.run(`mark:${key}`, {
      duration: 0.26,
      delay,
      ease: outCubic,
      apply: (t) => mark.glow.set('uAlpha', mix(from, alpha, t)),
    });
  }

  private syncMills(before: StageProps | null, live: boolean, wait: number) {
    const { props } = this;
    if (!props) return;
    const mills = millsWithin(props.closedMill);
    const wanted = new Set(mills.map((m) => `mill:${m.join()}`));
    for (const key of [...this.millGlows.keys()]) {
      if (wanted.has(key) && live) continue;
      const glow = this.millGlows.get(key) as Glow;
      this.millGlows.delete(key);
      const from = glow.alpha;
      this.ticker.stop(key);
      this.ticker.run(`fade:${glow.id}`, {
        duration: live ? 0.4 : 0,
        apply: (t) => glow.set('uAlpha', from * (1 - t)),
        done: () => glow.dispose(),
      });
    }
    const { lastMove } = props;
    const hit = lastMove && 'to' in lastMove ? lastMove.to : null;
    for (const mill of mills) {
      const key = `mill:${mill.join()}`;
      if (this.millGlows.has(key)) continue;
      const [a, , c] = mill.map((p) => pointPosition(p, props.flipped)) as [
        Vector3,
        Vector3,
        Vector3,
      ];
      const origin = pointPosition(hit ?? mill[1], props.flipped);
      const glow = Glow.line(a, c, origin, JADE, this.gain(1.9));
      glow.position.y = 0.0205;
      this.root.add(glow);
      this.millGlows.set(key, glow);
      const reach = a.distanceTo(c) + 1.4;
      const play = live && before !== null && !props.reducedMotion;
      this.ticker.run(key, {
        duration: play ? 0.95 : 0,
        delay: play ? wait : 0,
        ease: linear,
        apply: (t) => {
          glow.set('uGrow', mix(0.2, reach, inOut(Math.min(1, t * 1.25))));
          glow.set('uSteady', mix(1.5, 0.62, t));
          glow.set('uAlpha', Math.min(1, t * 8));
        },
      });
      if (play) {
        for (const p of mill) {
          const gone = pointPosition(p, props.flipped).distanceTo(origin);
          this.hop(p, 0.24, 0.5, wait + 0.06 + gone * 0.1);
        }
        this.flash(origin, JADE, 3.5, 1.1, wait);
      }
    }
  }

  private hop(point: number, height: number, duration: number, delay: number) {
    const found = this.tokenAt(point);
    if (!found) return;
    const { id, token } = found;
    this.ticker.run(`hop:${id}`, {
      duration,
      delay,
      apply: (t) => {
        token.hop = height * Math.sin(Math.PI * t ** 0.8);
        token.settle();
      },
    });
  }

  private syncLamps(first: boolean) {
    const { props } = this;
    if (!props) return;
    const on = props.winner ?? props.player;
    if (on === this.lit) return;
    this.lit = on;
    for (const side of [0, 1] as const) {
      const { color } = this.lamps[side];
      const from = color.clone();
      const to = side === on ? JADE.clone().multiplyScalar(this.gain(1.7)) : new Color('#0a1211');
      this.ticker.run(`lamp:${side}`, {
        duration: first ? 0 : 0.35,
        apply: (t) => color.lerpColors(from, to, t),
      });
    }
  }

  private syncWinner(before: StageProps | null, live: boolean, wait: number) {
    const { props, kit } = this;
    if (!props) return;
    const { winner } = props;
    if (winner === (before?.winner ?? null)) return;
    const play = live && winner !== null && !props.reducedMotion;
    const start = play ? wait + 0.15 : 0;

    for (const side of [0, 1] as const) {
      const lost = winner === otherSide(side);
      for (const material of new Set(Object.values(kit.looks[side]) as Material[])) {
        const look = material as PieceLook['body'];
        const from = look.envMapIntensity;
        const shade = look.color.clone();
        const full = (look.userData.full ??= look.color.clone()) as Color;
        const to = lost ? full.clone().multiplyScalar(0.5) : full;
        this.ticker.run(`look:${look.uuid}`, {
          duration: live ? 0.6 : 0,
          delay: start,
          apply: (t) => {
            look.envMapIntensity = mix(from, lost ? 0.36 : ENVIRONMENT, t);
            look.color.lerpColors(shade, to, t);
          },
        });
      }
    }

    this.crown?.dispose();
    this.crown = null;
    this.ticker.stop('crown');
    if (winner === null) {
      const from = this.net.alpha;
      this.ticker.run('net', {
        duration: live ? 0.3 : 0,
        apply: (t) => this.net.set('uAlpha', from * (1 - t)),
      });
      return;
    }

    this.ticker.run('net', {
      duration: play ? 1.7 : 0,
      delay: start,
      apply: (t) => {
        this.net.set('uAlpha', Math.min(1, t * 6));
        this.net.set('uGrow', mix(-0.6, 5, t));
        this.net.set('uSteady', 0.2 * inOut(t));
      },
    });
    const crown = this.makeToken(winner, winner === 1 ? Math.PI / 6 : 0, CROWN);
    this.crown = crown;
    this.ticker.run('crown', {
      duration: play ? 1.05 : 0,
      delay: start,
      apply: (t) => {
        crown.group.visible = true;
        crown.lift = 1.9 * (1 - t) ** 2 * (1 + 0.6 * t);
        crown.body.rotation.y = (winner === 1 ? Math.PI / 6 : 0) + 2.4 * (1 - outCubic(t));
        crown.group.scale.setScalar(CROWN * outCubic(Math.min(1, t * 3)));
        crown.settle();
      },
      done: () => {
        if (play) this.wave(new Vector3(), JADE, 0.55, 2.6, 0.8);
      },
    });
    crown.group.visible = !play;
    if (play) {
      this.flash(new Vector3(), JADE, 5, 1.9, start);
      props.view.points.forEach((v, p) => {
        if (v - 1 !== winner) return;
        const far = pointPosition(p, false).length();
        this.hop(p, 0.42, 0.62, start + 0.12 + far * 0.17);
      });
    }
  }

  dispose() {
    this.ticker.clear();
    for (const token of [...this.tokens.values(), ...this.ghosts]) token.dispose();
    this.crown?.dispose();
    this.net.dispose();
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
    this.scene.environment = null;
    this.kit.dispose();
    disposeGlowPlane();
  }
}

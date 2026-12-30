import {
  type Actor,
  beforeToneMapping,
  BoardStage,
  EMBER,
  Field,
  Herd,
  hop,
  inOut,
  JADE,
  mitredFrame,
  mix,
  motionKey,
  outCubic,
  PALE,
  raise,
  SCENERY,
  type Shine,
  slimRing,
  type StageHost,
  stopMotion,
  tableDisc,
  type Theme,
} from '@zeroluck/board-kit-3d';
import type { Side, TaflBoardProps, TaflMove } from '@zeroluck/engine';
import {
  type BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Vector3,
} from 'three';
import { type Change, diffViews, KING } from './diff';
import { Kit } from './kit';
import {
  CORNERS,
  FRAME,
  framing,
  HALF,
  ROYAL,
  SCALE,
  SQUARES,
  squarePosition,
  TABLE_Y,
  THRONE,
  toWorld,
} from './layout';
import {
  attackerBody,
  attackerTip,
  crown,
  defenderBody,
  jewel,
  kingBody,
  loopedSquare,
  ribbon,
  squareLine,
} from './shapes';
import { SQUARE_MARKS } from './surfaces';

export type StageProps = Omit<TaflBoardProps, 'onPoint'>;

export const EXPOSURE = 1.12;

const FLOOR = 0.014;
/** Seconds between the men of one capture. */
const STAGGER = 0.13;
const BURN = 0.95;

type Marks = Map<number, Shine>;
type MarkName = Exclude<keyof typeof SQUARE_MARKS, 'path'>;

const sideOf = (value: number): Side => (value === 1 ? 0 : 1);

export class Stage extends BoardStage<StageProps, Kit> {
  /** Scaled board; a flipped board is the same one turned round. */
  private readonly turntable = new Group();
  /** Attackers, defenders, king. */
  private readonly herds: readonly [Herd, Herd, Herd];
  private readonly lamps: readonly [MeshBasicMaterial, MeshBasicMaterial];
  private readonly fields: Record<MarkName, Field>;
  private readonly path: Field;
  private readonly men = new Map<number, Actor>();
  private readonly ghosts = new Set<Actor>();
  private lit: Side | null = null;
  private hovered: number | null = null;

  constructor(host: StageHost, theme: Theme) {
    super(host, new Kit(host.gl, host.quality, theme, host.look), {
      colour: '#fff3e4',
      power: 2.5,
      at: [-6, 9.5, 1.2],
      sparks: [1, 0.38, 0.12],
    });
    const { kit } = this;
    const { tier } = kit;
    this.turntable.scale.setScalar(SCALE);
    this.root.add(this.turntable);
    if (tier.bloom) {
      host.scene.background = beforeToneMapping(SCENERY[theme].background, EXPOSURE);
    }

    const segments = Math.min(56, tier.segments);
    const part = (geometry: BufferGeometry, material: Material) => ({
      geometry: kit.own(geometry),
      material,
    });
    const shadows = tier.shadow > 0;
    this.herds = [
      new Herd([part(attackerBody(), kit.onyx), part(attackerTip(), kit.tip)], 24, shadows, 1.35),
      new Herd([part(defenderBody(segments), kit.ivory)], 12, shadows, 1.2),
      new Herd(
        [
          part(kingBody(segments), kit.ivory),
          part(crown(), kit.gold),
          part(jewel(segments), kit.gem),
        ],
        1,
        shadows,
        1.5,
      ),
    ];

    const lamp = () => kit.own(new MeshBasicMaterial({ color: '#0a1211', toneMapped: false }));
    this.lamps = [lamp(), lamp()];
    this.buildBoard();

    const field = (kind: MarkName, colour: Color, gain: number) => {
      const made = new Field(SQUARES, SQUARE_MARKS[kind], colour, this.gain(gain));
      for (let p = 0; p < SQUARES; p++) made.put(p, squarePosition(p).setY(FLOOR));
      return made;
    };
    this.fields = {
      target: field('target', JADE, 1.35),
      goal: field('goal', JADE, 1.1),
      movable: field('movable', JADE, 1.2),
      selected: field('selected', JADE, 1.4),
      aim: field('aim', JADE, 1.2),
      arrived: field('arrived', PALE, 1.35),
      departed: field('departed', PALE, 1.3),
      taken: field('taken', EMBER, 1.5),
      halo: field('halo', JADE, 1.5),
    };
    this.path = new Field(1, SQUARE_MARKS.path, PALE, this.gain(1.1), [1, 0.4]);
    this.turntable.add(...this.herds, ...Object.values(this.fields), this.path);
    this.finish();
  }

  private get flipped() {
    return this.props?.flipped ?? false;
  }

  private world(square: number) {
    return toWorld(squarePosition(square), this.flipped);
  }

  protected framing() {
    return framing(this.aspect);
  }

  pick(x: number, y: number, width: number, height: number): number | null {
    const view = this.props?.view;
    return this.nearest(
      SQUARES,
      (p) => this.world(p),
      (p) => (view?.squares[p] ? 0.3 * SCALE : 0),
      0.6 * SCALE,
      [x, y, width, height],
    );
  }

  override locate(point: number, width: number, height: number) {
    return this.toScreen(this.world(point), width, height);
  }

  override preview(square: number | null) {
    if (square === this.hovered) return;
    this.hovered = square;
    this.syncAim();
    this.host.requestFrame();
  }

  // Props to motion

  update(props: StageProps) {
    const before = this.props;
    this.props = props;
    this.turntable.rotation.y = props.flipped ? Math.PI : 0;
    const change = before ? diffViews(before.view, props.view, props.lastMove) : 'snap';
    const live = before !== null && change !== 'snap';
    const play = live && change !== 'none' && !props.reducedMotion;
    const wait = this.syncMen(change, play);
    this.syncSelection();
    this.syncMarks(wait);
    this.syncAim();
    this.syncLamps(before === null);
    this.syncWinner(before, live, play, wait);
    this.host.requestFrame();
  }

  protected override quiet() {
    super.quiet();
    this.ticker.stop('strike');
    this.ticker.stop('cheer');
    for (const ghost of this.ghosts) this.discard(ghost);
    this.ghosts.clear();
  }

  private discard(actor: Actor) {
    stopMotion(this.ticker, actor);
    actor.dispose();
  }

  private rest(actor: Actor, square: number) {
    stopMotion(this.ticker, actor);
    actor.floor.copy(squarePosition(square));
    actor.lean.set(0, 0, 0);
    actor.lift = actor.hop = 0;
    actor.raised = false;
    actor.settle();
  }

  /** Brings the men in line with the view and returns the seconds until the move is over. */
  private syncMen(change: Change, play: boolean): number {
    if (change === 'none') return 0;
    if (change === 'snap') {
      this.quiet();
      for (const actor of this.men.values()) this.discard(actor);
      this.men.clear();
      this.props?.view.squares.forEach((value, square) => {
        if (!value) return;
        // Hand-placed men are never perfectly square to the board.
        const actor = this.herds[(value - 1) as 0 | 1 | 2].enter(Math.sin(square * 7.3) * 0.05);
        this.men.set(square, actor);
        this.rest(actor, square);
      });
      return 0;
    }
    const { from, to, captured } = change;
    const taken = captured.flatMap((square) => {
      const actor = this.men.get(square);
      this.men.delete(square);
      return actor ? [actor] : [];
    });
    const mover = this.men.get(from);
    this.men.delete(from);
    if (mover) this.men.set(to, mover);
    if (!play) {
      for (const actor of taken) this.discard(actor);
      if (mover) this.rest(mover, to);
      return 0;
    }
    const landed = mover ? this.slide(mover, to) : 0;
    if (taken.length === 0) return landed;
    this.strike(squarePosition(to), taken, landed);
    return landed + (taken.length - 1) * STAGGER + 0.45;
  }

  /** Pushes a man along its rank or file, close to the wood. */
  private slide(actor: Actor, square: number): number {
    const from = actor.floor.clone();
    const to = squarePosition(square);
    const way = to.clone().sub(from);
    const distance = way.length();
    way.normalize();
    const seconds = 0.36 + 0.065 * distance;
    const lift = actor.lift;
    stopMotion(this.ticker, actor);
    actor.raised = false;
    actor.hop = 0;
    this.ticker.run(motionKey('go', actor), {
      duration: seconds,
      apply: (t) => {
        actor.floor.lerpVectors(from, to, inOut(t));
        actor.lift = Math.max(lift * (1 - inOut(Math.min(1, t * 1.15))), 0.05 * Math.sin(Math.PI * t));
        // Leans back when pushed off, forward when stopped.
        const lean = -Math.sin(t * Math.PI * 2) * 0.07 * Math.min(1, distance / 3);
        actor.lean.set(way.z * lean, 0, -way.x * lean);
        actor.settle();
      },
      done: () => this.rest(actor, square),
    });
    return seconds;
  }

  /** Captured men go one after another, starting next to the man that took them. */
  private strike(at: Vector3, taken: readonly Actor[], delay: number) {
    const first = toWorld((taken[0] as Actor).floor, this.flipped);
    this.ticker.run('strike', {
      duration: 0.01,
      delay,
      apply: () => undefined,
      done: () => this.wave(toWorld(at, this.flipped), EMBER, 0.5, 1.5 * SCALE, 0.55),
    });
    this.flash(first, EMBER, 5 + taken.length, BURN + taken.length * STAGGER, delay);
    this.scatter(first, delay + 0.1);
    taken.forEach((actor, i) => {
      const spin = i % 2 ? 1 : -1;
      const start = actor.lift;
      this.ghosts.add(actor);
      stopMotion(this.ticker, actor);
      this.ticker.run(motionKey('burn', actor), {
        duration: BURN,
        delay: Math.max(0, delay - 0.05) + i * STAGGER,
        apply: (t) => {
          actor.lift = mix(start, 0.62, outCubic(t));
          actor.lean.set(0.4 * t * t, 0, 0.35 * spin * t * t);
          actor.burn = Math.max(0, (t - 0.12) / 0.88);
          actor.settle();
        },
        done: () => {
          this.ghosts.delete(actor);
          actor.dispose();
        },
      });
    });
  }

  private syncSelection() {
    const selected = this.props?.selected ?? null;
    for (const [square, actor] of this.men) {
      raise(this.ticker, actor, square === selected, this.motion(square === selected ? 0.3 : 0.24));
    }
  }

  private syncMarks(wait: number) {
    const { view, lastMove, targets, showHints, selected, winner } = this.props as StageProps;
    const marks: Record<Exclude<MarkName, 'aim' | 'halo'>, Marks> = {
      target: new Map(),
      goal: new Map(),
      movable: new Map(),
      selected: new Map(),
      arrived: new Map(),
      departed: new Map(),
      taken: new Map(),
    };
    if (lastMove) {
      if (selected !== lastMove.to && winner === null) {
        marks.arrived.set(lastMove.to, { alpha: 0.95, delay: wait * 0.8 });
      }
      marks.departed.set(lastMove.from, { alpha: 0.85, delay: wait * 0.3 });
      for (const p of lastMove.captured) marks.taken.set(p, { alpha: 0.8, delay: wait });
    }
    if (showHints) {
      for (const p of targets) {
        if (p === selected) continue;
        if (view.squares[p]) {
          // With a man in hand the question is where to go; the others step back.
          marks.movable.set(p, { alpha: selected === null ? 0.8 : 0.22, delay: wait * 0.8 });
          continue;
        }
        const corner = CORNERS.some((c) => c === p);
        (corner ? marks.goal : marks.target).set(p, { alpha: 1, delay: wait * 0.8 });
        marks.departed.delete(p);
        marks.taken.delete(p);
      }
    }
    if (selected !== null) marks.selected.set(selected, { alpha: 1 });
    for (const [kind, wanted] of Object.entries(marks)) {
      this.fields[kind as keyof typeof marks].show(this.ticker, wanted);
    }
    // A picked man has places of his own to show; the old move would only confuse.
    this.syncPath(selected === null && winner === null ? lastMove : null, wait);
  }

  private syncPath(move: TaflMove | null, wait: number) {
    if (!move) {
      this.path.show(this.ticker, new Map());
      return;
    }
    const [a, b] = [squarePosition(move.from), squarePosition(move.to)];
    const length = a.distanceTo(b);
    const way = b.clone().sub(a).normalize();
    // From the ring at the start to the foot of the man.
    const [from, to] = [a.clone().addScaledVector(way, 0.3), b.clone().addScaledVector(way, -0.5)];
    this.path.size = [Math.max(0.01, length - 0.8), 0.4];
    this.path.put(0, from.add(to).multiplyScalar(0.5).setY(FLOOR), Math.atan2(-way.z, way.x));
    this.path.light(0, 0);
    this.path.show(this.ticker, new Map([[0, { alpha: 0.6, delay: wait * 0.6 }]]));
  }

  private syncAim() {
    const { hovered, props } = this;
    const show = hovered !== null && props?.winner === null && hovered !== props.selected;
    this.fields.aim.show(this.ticker, new Map(show ? [[hovered, { alpha: 1 }]] : []), 0.09);
  }

  private syncLamps(first: boolean) {
    const { winner, player } = this.props as StageProps;
    const on = winner ?? player;
    if (on === this.lit) return;
    this.lit = on;
    for (const side of [0, 1] as const) {
      const to = side === on ? JADE.clone().multiplyScalar(this.gain(1.7)) : new Color('#0a1211');
      this.fadeColour(`lamp:${side}`, this.lamps[side].color, to, first ? 0 : 0.35);
    }
  }

  private syncWinner(before: StageProps | null, live: boolean, play: boolean, wait: number) {
    const { kit } = this;
    const { winner, view, lastMove } = this.props as StageProps;
    if (winner === (before?.winner ?? null) && live && !play) return;
    const start = play ? wait + 0.2 : 0;
    const looks: readonly [MeshStandardMaterial[], MeshStandardMaterial[]] = [
      [kit.onyx, kit.tip],
      [kit.ivory, kit.gold, kit.gem],
    ];
    if (winner !== (before?.winner ?? null)) {
      for (const side of [0, 1] as const) {
        for (const look of looks[side]) {
          this.dim(look, winner !== null && winner !== side, play ? 0.7 : 0, start);
        }
      }
    }
    const halo: Marks = new Map();
    if (winner !== null) {
      // The news spreads from where the game was decided.
      const king = view.squares.indexOf(KING);
      const heart = squarePosition(winner === 1 && king >= 0 ? king : (lastMove?.to ?? THRONE));
      const won = view.squares.flatMap((v, p) => (v && sideOf(v) === winner ? [p] : []));
      for (const square of won) {
        const delay = start + squarePosition(square).distanceTo(heart) * 0.09;
        halo.set(square, { alpha: 1, delay: play ? delay : 0 });
        const man = this.men.get(square);
        if (!play || !man) continue;
        const tall = view.squares[square] === KING;
        hop(this.ticker, man, tall ? 0.55 : 0.4, tall ? 0.85 : 0.55, delay);
      }
      if (play) {
        const at = toWorld(heart, this.flipped);
        this.flash(at, JADE, 7, 1.8, start);
        this.ticker.run('cheer', {
          duration: 0.01,
          delay: start,
          apply: () => undefined,
          done: () => this.wave(at, JADE, 0.5, 4.5 * SCALE, 1.2),
        });
      }
    }
    this.fields.halo.show(this.ticker, halo, 0.35);
  }

  // Construction

  private buildBoard() {
    const { kit, root, turntable } = this;
    const { segments, normals } = kit.tier;

    this.add(kit.own(tableDisc(13)), kit.table, root, { y: TABLE_Y });
    const slab = kit.own(new PlaneGeometry(HALF * 2, HALF * 2).rotateX(-Math.PI / 2));
    this.add(slab, kit.oak, turntable);
    this.corners(HALF + FRAME / 2, HALF + FRAME / 2, 0.14, FRAME * 0.72, turntable);
    const frame = kit.moulding(FRAME, 0.11, TABLE_Y / SCALE, 0.045, normals ? 4 : 2);
    this.add(kit.own(mitredFrame(HALF, HALF, frame)), kit.wood, turntable, { cast: true });
    const fillet = [
      [-0.06, 0.001],
      [-0.048, 0.014],
      [-0.012, 0.014],
      [0, 0.001],
    ] as const;
    this.add(kit.own(mitredFrame(HALF, HALF, fillet)), kit.brass, turntable);

    this.repeat(new PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), kit.slate, ROYAL, 0.004);
    this.repeat(ribbon(squareLine(0.435), 4, 0.018, 0.012), kit.brass, ROYAL);
    const steps = normals ? 96 : 56;
    this.repeat(ribbon(loopedSquare(0.2), steps, 0.02, 0.014), kit.brass, CORNERS, 0.004);
    // The throne has a ring of its own, wide enough to show around a king.
    this.repeat(ribbon(loopedSquare(0.15), steps, 0.018, 0.014), kit.brass, [THRONE], 0.004);
    this.repeat(slimRing(0.37, segments), kit.brass, [THRONE], 0.005);

    const bar = kit.box(2.4, 0.014, 0.05);
    for (const side of [0, 1] as const) {
      const light = new Mesh(bar, this.lamps[side]);
      light.position.set(0, 0.11, (side === 0 ? 1 : -1) * (HALF + FRAME * 0.6));
      turntable.add(light);
    }
  }

  private repeat(
    geometry: BufferGeometry,
    material: Material,
    squares: readonly number[],
    y = 0.002,
  ) {
    const mesh = this.kit.own(new InstancedMesh(this.kit.own(geometry), material, squares.length));
    const place = new Object3D();
    squares.forEach((square, i) => {
      place.position.copy(squarePosition(square)).setY(y);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
    });
    mesh.receiveShadow = true;
    this.turntable.add(mesh);
  }

  override dispose() {
    for (const herd of this.herds) herd.dispose();
    for (const field of [...Object.values(this.fields), this.path]) field.dispose();
    super.dispose();
  }
}

import {
  type Actor,
  beforeToneMapping,
  BoardStage,
  disc,
  EMBER,
  Field,
  Herd,
  hop,
  inlay,
  inOut,
  ivoryStone,
  JADE,
  mitredFrame,
  mix,
  motionKey,
  onyxStone,
  otherSide,
  outCubic,
  PALE,
  raise,
  SCENERY,
  type Shine,
  type StageHost,
  stopMotion,
  tableDisc,
  type Theme,
} from '@zeroluck/board-kit-3d';
import type { FanoronaBoardProps, Side } from '@zeroluck/engine';
import {
  type BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Vector3,
} from 'three';
import { type Change, diffViews, inOrder, pathOf, type Step } from './diff';
import { Kit } from './kit';
import {
  FRAME,
  framing,
  HALF_X,
  HALF_Z,
  isStrong,
  LINES,
  pointPosition,
  POINTS,
  SCALE,
  type Stand,
  standAngle,
  TABLE_Y,
  toWorld,
  turnedFor,
} from './layout';
import { LONG_MARKS, POINT_MARKS, TRAIL } from './surfaces';

export type StageProps = Omit<FanoronaBoardProps, 'onPoint'>;

export const EXPOSURE = 1.12;

const FLOOR = 0.022;
/** Men are smaller than in Hex, where they fill their cells. */
const MAN = 0.88;
const TOP = 0.205 * MAN;
const STAGGER = 0.1;
const BURN = 0.9;
/** The colour of withdrawal, and of the way back. */
const GOLD = new Color('#FFC23D');
/** Dark twins of jade and gold, to be read on ivory. */
const MOSS = new Color('#0b7d57');
const BRONZE = new Color('#8a4b00');
/** What the arrows on ivory and on onyx are drawn on. */
const BONE = new Color('#ece0c8');
const INK = new Color('#0d1118');

type Marks = Map<number, Shine>;
type MarkName = keyof typeof POINT_MARKS;
type Direction = 'approach' | 'withdrawal';
const GROUPS = ['approach', 'withdrawal'] as const;

export class Stage extends BoardStage<StageProps, Kit> {
  /** Scaled board; turning and flipping rotate it as a whole. */
  private readonly turntable = new Group();
  private readonly herds: readonly [Herd, Herd];
  private readonly ghosts: readonly [Group, Group];
  private readonly lamps: readonly [MeshBasicMaterial, MeshBasicMaterial];
  private readonly fields: Record<MarkName, Field>;
  private readonly groups: Record<Direction, Field>;
  /** Steps of the unfinished turn: straight ones and diagonal ones. */
  private readonly trails: readonly [Field, Field];
  private readonly sweep: Field;
  private readonly net: Field;
  private readonly men = new Map<number, Actor>();
  private readonly dying = new Set<Actor>();
  /** Men on their way, which are raised only once they have arrived. */
  private readonly sliding = new WeakSet<Actor>();
  private turned = false;
  private lit: Side | null = null;
  private hovered: number | null = null;
  /** The step still shown as the last one after a player has ended the turn. */
  private last: Step | null = null;
  /** The way of the moving piece, as far as this board has watched it. */
  private way: readonly number[] = [];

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

    const round = Math.min(56, tier.segments);
    const small = (geometry: BufferGeometry) => kit.own(geometry.scale(MAN, MAN, MAN));
    const ivory = kit.token(0, round, MAN) ?? small(ivoryStone(round));
    const token = kit.token(1, round, MAN);
    const onyx = token ?? small(onyxStone());
    const ring = token ? null : small(inlay(0.1, 0.165, 0.193, Math.min(round, 32)));
    const shadows = tier.shadow > 0;
    this.herds = [
      new Herd([{ geometry: ivory, material: kit.looks[0].body }], 22, shadows, 1.15),
      new Herd(
        [
          { geometry: onyx, material: kit.looks[1].body },
          ...(ring ? [{ geometry: ring, material: kit.looks[1].inlay }] : []),
        ],
        22,
        shadows,
        1.15,
      ),
    ];
    const ghost = (body: BufferGeometry, side: Side) => {
      const group = new Group();
      this.add(body, kit.ghosts[side], group, { receive: false });
      group.visible = false;
      return group;
    };
    this.ghosts = [ghost(ivory, 0), ghost(onyx, 1)];

    const lamp = () => kit.own(new MeshBasicMaterial({ color: '#0a1211', toneMapped: false }));
    this.lamps = [lamp(), lamp()];
    this.buildBoard();

    const field = (kind: MarkName, colour: Color, gain: number, over = false) => {
      const mode = over ? 'paint' : 'light';
      const made = new Field(POINTS, POINT_MARKS[kind], colour, this.gain(gain), undefined, mode);
      const y = over ? TOP + 0.015 : FLOOR;
      for (let p = 0; p < POINTS; p++) made.put(p, pointPosition(p).setY(y));
      if (over) made.renderOrder = kind === 'plate' ? 3 : 4;
      return made;
    };
    this.fields = {
      target: field('target', JADE, 1.35),
      movable: field('movable', JADE, 1.2),
      selected: field('selected', JADE, 1.4),
      moving: field('moving', JADE, 1.5),
      spent: field('spent', GOLD, 1.2),
      aim: field('aim', JADE, 1.3),
      arrived: field('arrived', PALE, 1.3),
      departed: field('departed', PALE, 1.3),
      taken: field('taken', PALE, 1.2),
      halo: field('halo', JADE, 1.4),
      plate: field('plate', PALE, 1, true),
      push: field('push', MOSS, 1, true),
      pull: field('pull', BRONZE, 1, true),
    };
    this.groups = {
      approach: new Field(1, LONG_MARKS.approach, JADE, this.gain(1.4)),
      withdrawal: new Field(1, LONG_MARKS.withdrawal, GOLD, this.gain(1.4)),
    };
    const trail = (length: number) =>
      new Field(POINTS, TRAIL, GOLD, this.gain(1.3), [length + 0.7, 0.8]);
    this.trails = [trail(1), trail(Math.SQRT2)];
    this.sweep = new Field(1, LONG_MARKS.sweep, EMBER, this.gain(1.5));
    this.net = new Field(1, LONG_MARKS.net, JADE, this.gain(1.5), [9, 5]);
    this.net.put(0, new Vector3(0, FLOOR - 0.002, 0));
    this.turntable.add(...this.herds, ...this.ghosts, ...this.allFields());
    this.finish();
  }

  private allFields(): Field[] {
    return [
      ...Object.values(this.fields),
      ...Object.values(this.groups),
      ...this.trails,
      this.sweep,
      this.net,
    ];
  }

  private get stand(): Stand {
    return { turned: this.turned, flipped: this.props?.flipped ?? false };
  }

  protected framing() {
    return framing(this.turned);
  }

  protected override rearrange() {
    this.turned = turnedFor(this.aspect);
    this.turntable.rotation.y = standAngle(this.stand);
  }

  pick(x: number, y: number, width: number, height: number): number | null {
    const { stand } = this;
    const view = this.props?.view;
    return this.nearest(
      POINTS,
      (p) => toWorld(pointPosition(p), stand),
      (p) => (view?.points[p] ? 0.15 * SCALE : 0),
      0.62 * SCALE,
      [x, y, width, height],
    );
  }

  // `locate` stays silent: points are a fingertip apart, so no magnifier is needed.

  override preview(point: number | null) {
    if (point === this.hovered) return;
    this.hovered = point;
    this.syncAim();
    this.syncChoice();
    this.host.requestFrame();
  }

  // Props to motion

  update(props: StageProps) {
    const before = this.props;
    this.props = props;
    this.turntable.rotation.y = standAngle(this.stand);
    const change = before ? diffViews(before.view, props.view, props.lastMove) : 'snap';
    const live = before !== null && change !== 'snap';
    const play = live && change !== 'none' && !props.reducedMotion;
    this.remember(change);
    const wait = this.syncMen(change, play);
    this.syncSelection();
    this.syncMarks(wait);
    this.syncAim();
    this.syncChoice();
    this.syncLamps(before === null);
    this.syncWinner(before, play, wait);
    this.host.requestFrame();
  }

  /** Keeps what the props alone do not tell: the step before an `end`, and the order of a turn. */
  private remember(change: Change) {
    const { view, lastMove } = this.props as StageProps;
    if (lastMove?.type !== 'end') this.last = lastMove;
    else if (change === 'snap') this.last = null;
    if (typeof change === 'object' && view.moving === change.to) {
      const going = this.way.at(-1) === change.from;
      this.way = [...(going ? this.way : [change.from]), change.to];
    }
    this.way = pathOf(view, this.last, this.way) ?? [];
  }

  protected override quiet() {
    super.quiet();
    for (const key of ['strike', 'sweep', 'cheer']) this.ticker.stop(key);
    this.sweep.light(0, 0);
    for (const actor of this.dying) this.discard(actor);
    this.dying.clear();
  }

  private discard(actor: Actor) {
    stopMotion(this.ticker, actor);
    actor.dispose();
  }

  private rest(actor: Actor, point: number) {
    this.sliding.delete(actor);
    stopMotion(this.ticker, actor);
    actor.floor.copy(pointPosition(point)).setY(0.012);
    actor.lean.set(0, 0, 0);
    actor.lift = actor.hop = 0;
    actor.raised = false;
    actor.settle();
  }

  /** Brings the men in line with the view and returns the seconds until the step is over. */
  private syncMen(change: Change, play: boolean): number {
    if (change === 'none') return 0;
    if (change === 'snap') {
      this.quiet();
      for (const actor of this.men.values()) this.discard(actor);
      this.men.clear();
      this.props?.view.points.forEach((value, point) => {
        if (!value) return;
        // Hand-placed men are never perfectly alike.
        const chance = Math.sin(point * 7.3);
        const actor = this.herds[value === 1 ? 0 : 1].enter(
          value === 1 ? chance * 3 : Math.PI / 6 + chance * 0.05,
        );
        this.men.set(point, actor);
        this.rest(actor, point);
      });
      return 0;
    }
    const { from, to } = change;
    const captured = change.type === 'capture' ? inOrder(change.captured, from) : [];
    const taken = captured.flatMap((point) => {
      const actor = this.men.get(point);
      this.men.delete(point);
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
    if (change.type !== 'capture') return landed;
    return this.strike(change, captured, taken, landed);
  }

  /** Pushes a man along a line of the board. */
  private slide(actor: Actor, point: number): number {
    const from = actor.floor.clone();
    const to = pointPosition(point).setY(from.y);
    const way = to.clone().sub(from);
    const seconds = 0.34 + 0.08 * way.length();
    way.normalize();
    const lift = actor.lift;
    stopMotion(this.ticker, actor);
    actor.raised = false;
    actor.hop = 0;
    this.sliding.add(actor);
    this.ticker.run(motionKey('go', actor), {
      duration: seconds,
      apply: (t) => {
        actor.floor.lerpVectors(from, to, inOut(t));
        actor.lift = Math.max(lift * (1 - inOut(Math.min(1, t * 1.1))), 0.07 * Math.sin(Math.PI * t));
        const lean = -Math.sin(t * Math.PI * 2) * 0.1;
        actor.lean.set(way.z * lean, 0, -way.x * lean);
        actor.settle();
      },
      done: () => {
        this.rest(actor, point);
        this.syncSelection();
      },
    });
    return seconds;
  }

  /**
   * Approach: the piece lands and the men in front are knocked away from it.
   * Withdrawal: as soon as it leaves, the men behind are dragged after it. In both,
   * arrowheads run over their line in the direction of the step.
   */
  private strike(
    { from, to, by }: Extract<Step, { type: 'capture' }>,
    captured: readonly number[],
    taken: readonly Actor[],
    landed: number,
  ): number {
    const push = by === 'approach';
    const start = push ? landed * 0.86 : landed * 0.3;
    const near = pointPosition(push ? to : from);
    const far = pointPosition(captured.at(-1) ?? to);
    const way = pointPosition(to).sub(pointPosition(from)).normalize();
    const span = near.distanceTo(far) + 0.6;
    const { sweep } = this;
    sweep.colour = (push ? EMBER : GOLD).clone().multiplyScalar(this.gain(1.5));
    sweep.size = [span, 1];
    sweep.put(0, near.clone().add(far).multiplyScalar(0.5).setY(TOP + 0.05), angleOf(way));
    sweep.renderOrder = 3;
    this.ticker.run('sweep', {
      duration: 0.5 + taken.length * STAGGER,
      delay: start,
      apply: (t) => {
        sweep.grow = mix(-0.3, span + 0.4, Math.min(1, t * 1.25));
        sweep.light(0, Math.min(1, t * 8, (1 - t) * 4));
      },
    });
    const origin = toWorld(near, this.stand);
    this.ticker.run('strike', {
      duration: 0.01,
      delay: start,
      apply: () => undefined,
      done: () => this.wave(origin, push ? EMBER : GOLD, 0.45, 1.1 * SCALE, 0.5),
    });
    const first = toWorld(pointPosition(captured[0] ?? to), this.stand);
    this.flash(first, EMBER, 4 + taken.length, BURN + taken.length * STAGGER, start);
    this.scatter(first, start + 0.12);
    taken.forEach((actor, i) => {
      const floor = actor.floor.clone();
      this.dying.add(actor);
      stopMotion(this.ticker, actor);
      const drift = push ? 0.34 : 0.55;
      const tilt = push ? 0.6 : -0.45;
      this.ticker.run(motionKey('burn', actor), {
        duration: BURN,
        delay: start + i * STAGGER,
        apply: (t) => {
          actor.floor.copy(floor).addScaledVector(way, drift * outCubic(t));
          actor.lift = 0.34 * Math.sin(Math.PI * Math.min(1, t * 0.8));
          actor.lean.set(way.z * tilt * outCubic(t), 0, -way.x * tilt * outCubic(t));
          actor.burn = Math.max(0, (t - 0.2) / 0.8);
          actor.settle();
        },
        done: () => {
          this.dying.delete(actor);
          actor.dispose();
        },
      });
    });
    return Math.max(landed, start + (taken.length - 1) * STAGGER + 0.5);
  }

  private syncSelection() {
    const selected = this.props?.selected ?? null;
    for (const [point, actor] of this.men) {
      if (this.sliding.has(actor)) continue;
      raise(this.ticker, actor, point === selected, this.motion(point === selected ? 0.3 : 0.24));
    }
  }

  private syncMarks(wait: number) {
    const { view, targets, showHints, selected, winner, choice } = this.props as StageProps;
    const { last } = this;
    const marks: Record<Exclude<MarkName, 'aim' | 'halo' | 'push' | 'pull' | 'plate'>, Marks> = {
      target: new Map(),
      movable: new Map(),
      selected: new Map(),
      moving: new Map(),
      spent: new Map(),
      arrived: new Map(),
      departed: new Map(),
      taken: new Map(),
    };
    // With a piece in hand the question is where to go; the old step would only confuse.
    if (last && selected === null) {
      if (winner === null && view.moving === null) marks.arrived.set(last.to, { alpha: 0.95, delay: wait * 0.7 });
      if (view.moving === null) marks.departed.set(last.from, { alpha: 0.9, delay: wait * 0.3 });
      if (last.type === 'capture') {
        for (const p of last.captured) marks.taken.set(p, { alpha: 0.75, delay: wait });
      }
    }
    if (view.moving !== null) {
      marks.moving.set(view.moving, { alpha: 1, delay: wait * 0.7 });
      for (const p of view.visited) {
        if (p !== view.moving) marks.spent.set(p, { alpha: 0.95, delay: wait * 0.5 });
      }
    }
    if (showHints && !choice) {
      for (const p of targets) {
        if (p === selected || p === view.moving) continue;
        if (view.points[p]) {
          marks.movable.set(p, { alpha: selected === null ? 0.85 : 0.22, delay: wait * 0.8 });
          continue;
        }
        marks.target.set(p, { alpha: 1, delay: wait * 0.8 });
        marks.departed.delete(p);
        marks.taken.delete(p);
      }
    }
    if (selected !== null && selected !== view.moving) marks.selected.set(selected, { alpha: 1 });
    if (choice) {
      marks.target.set(choice.to, { alpha: 1 });
      marks.movable.set(choice.to, { alpha: 1 });
    }
    for (const [kind, wanted] of Object.entries(marks)) {
      this.fields[kind as keyof typeof marks].show(this.ticker, wanted);
    }
    this.syncTrail(wait);
  }

  /** Arrows from point to point of the unfinished turn. */
  private syncTrail(wait: number) {
    const wanted: readonly [Marks, Marks] = [new Map(), new Map()];
    this.way.slice(1).forEach((point, i) => {
      const [a, b] = [pointPosition(this.way[i] as number), pointPosition(point)];
      const diagonal = a.distanceTo(b) > 1.2 ? 1 : 0;
      const at = a.clone().add(b).multiplyScalar(0.5).setY(FLOOR);
      // Keyed by where the step ends, which is unique within a turn.
      this.trails[diagonal].put(point, at, angleOf(b.sub(a)));
      wanted[diagonal].set(point, { alpha: 0.95, delay: wait * 0.6 });
    });
    this.trails.forEach((trail, i) => trail.show(this.ticker, wanted[i as 0 | 1]));
  }

  /** The two groups of a double capture, or a faint trace of the group taken last. */
  private syncChoice() {
    if (!this.props) return;
    const { choice, selected, view } = this.props;
    const arrows: Record<'push' | 'pull' | 'plate', Marks> = {
      push: new Map(),
      pull: new Map(),
      plate: new Map(),
    };
    for (const by of GROUPS) {
      const men = choice?.[by] ?? [];
      const wanted: Marks = new Map();
      if (choice && selected !== null && men.length > 0) {
        const near = by === 'approach' ? choice.to : selected;
        const line = inOrder(men, near);
        const [a, b] = [pointPosition(line[0] as number), pointPosition(line.at(-1) as number)];
        const other = GROUPS.find((g) => g !== by) as Direction;
        const dimmed = this.hovered !== null && choice[other].includes(this.hovered);
        const way = pointPosition(choice.to).sub(pointPosition(selected));
        const angle = angleOf(way);
        this.groups[by].size = [a.distanceTo(b) + 2, 1.3];
        this.groups[by].put(0, a.add(b).multiplyScalar(0.5).setY(FLOOR), angle);
        wanted.set(0, { alpha: dimmed ? 0.3 : 1 });
        const kind = by === 'approach' ? 'push' : 'pull';
        const pale = view.points[line[0] as number] === 1;
        const [dark, light] = by === 'approach' ? [MOSS, JADE] : [BRONZE, GOLD];
        this.fields[kind].colour = pale ? dark : light;
        this.fields.plate.colour = pale ? BONE : INK;
        for (const p of line) {
          this.fields[kind].put(p, pointPosition(p).setY(TOP + 0.03), angle);
          arrows[kind].set(p, { alpha: dimmed ? 0.3 : 1 });
          arrows.plate.set(p, { alpha: 1 });
        }
      }
      this.groups[by].show(this.ticker, wanted, 0.16);
    }
    for (const kind of ['push', 'pull', 'plate'] as const) {
      this.fields[kind].show(this.ticker, arrows[kind], 0.16);
    }
  }

  /** Where the pointer is, with a pale man where the picked one would land. */
  private syncAim() {
    if (!this.props) return;
    const { selected, view, targets, winner, choice } = this.props;
    const over = winner === null ? this.hovered : null;
    const lands = over !== null && selected !== null && !view.points[over] && targets.has(over);
    const at = choice ? choice.to : lands ? over : null;
    const ring = over !== null && over !== selected && at === null;
    this.fields.aim.show(this.ticker, new Map(ring ? [[over, { alpha: 1 }]] : []), 0.09);
    const side = selected === null ? null : (view.points[selected] ?? 0) - 1;
    this.ghosts.forEach((ghost, i) => {
      ghost.visible = at !== null && side === i;
      if (at !== null) ghost.position.copy(pointPosition(at)).setY(0.012);
      ghost.rotation.y = i === 1 ? Math.PI / 6 : 0;
    });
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

  private syncWinner(before: StageProps | null, play: boolean, wait: number) {
    const { kit, net } = this;
    const { winner, view } = this.props as StageProps;
    const start = play ? wait + 0.15 : 0;
    const halo: Marks = new Map();
    view.points.forEach((v, p) => {
      if (winner === null || v - 1 !== winner) return;
      const delay = play ? start + pointPosition(p).length() * 0.12 : 0;
      halo.set(p, { alpha: 1, delay });
    });
    this.fields.halo.show(this.ticker, halo, 0.35);
    if (winner === (before?.winner ?? null)) return;
    for (const side of [0, 1] as const) {
      const lost = winner === otherSide(side);
      for (const look of new Set(Object.values(kit.looks[side]))) {
        this.dim(look, lost, play ? 0.7 : 0, start);
      }
    }
    if (winner === null) {
      this.ticker.stop('cheer');
      net.light(0, 0);
      return;
    }
    net.grow = 9;
    this.ticker.run('cheer', {
      duration: play ? 1.7 : 0,
      delay: start,
      apply: (t) => {
        net.grow = mix(-0.6, 7, t);
        net.light(0, Math.min(1, t * 6));
      },
    });
    if (!play) return;
    this.flash(new Vector3(), JADE, 6, 1.9, start);
    for (const [p, { delay = 0 }] of halo) {
      const man = this.men.get(p);
      if (man) hop(this.ticker, man, 0.42, 0.6, delay);
    }
  }

  // Construction

  private buildBoard() {
    const { kit, root, turntable } = this;
    const { segments, normals } = kit.tier;

    this.add(kit.own(tableDisc(13)), kit.table, root, { y: TABLE_Y });
    const slab = kit.own(new PlaneGeometry(HALF_X * 2, HALF_Z * 2).rotateX(-Math.PI / 2));
    this.add(slab, kit.marble, turntable);
    const frame = kit.moulding(FRAME, 0.085, TABLE_Y / SCALE, 0.04, normals ? 4 : 2);
    this.add(kit.own(mitredFrame(HALF_X, HALF_Z, frame)), kit.wood, turntable, { cast: true });
    const fillet = [
      [-0.055, 0.001],
      [-0.045, 0.012],
      [-0.012, 0.012],
      [0, 0.001],
    ] as const;
    this.add(kit.own(mitredFrame(HALF_X, HALF_Z, fillet)), kit.brass, turntable);

    this.corners(HALF_X + FRAME / 2, HALF_Z + FRAME / 2, 0.11, FRAME * 0.72, turntable);
    const strip = kit.lineShape();
    const place = new Object3D();
    const lay = (material: Material, height: number, width: number) => {
      const mesh = kit.own(new InstancedMesh(strip, material, LINES.length));
      LINES.forEach(([a, b], i) => {
        const from = pointPosition(a);
        const along = pointPosition(b).sub(from);
        place.position.copy(from).addScaledVector(along, 0.5);
        // Diagonals lie a hair lower and thinner, so that they step back.
        const slant = along.x !== 0 && along.z !== 0;
        place.position.y = slant ? 0 : 0.0006;
        place.rotation.set(0, angleOf(along), 0);
        place.scale.set(along.length(), height, slant ? width * 0.72 : width);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
      });
      mesh.receiveShadow = true;
      turntable.add(mesh);
    };
    lay(kit.recess, 0.35, 1.7);
    lay(kit.lineLook(kit.brass), 1, 0.92);

    // Strong points stand on a pale brass-rimmed octagon that shows around a man.
    const all = Array.from({ length: POINTS }, (_, p) => p);
    const strong = all.filter(isStrong);
    const weak = all.filter((p) => !isStrong(p));
    this.repeat(disc(0.47, 8), kit.rose, strong, 0.0105, Math.PI / 8);
    this.repeat(inlay(0.452, 0.482, 0.016, 8), kit.brass, strong, 0, Math.PI / 8);
    this.repeat(inlay(0.1, 0.145, 0.0165, Math.min(32, segments)), kit.brass, strong);
    this.repeat(disc(0.1, 24), kit.recess, strong, 0.0118);
    // Weak ones are a plain stud.
    this.repeat(inlay(0, 0.085, 0.0165, 16), kit.brass, weak);

    const bar = kit.box(2.4, 0.012, 0.045);
    for (const side of [0, 1] as const) {
      const light = new Mesh(bar, this.lamps[side]);
      light.position.set(0, 0.087, (side === 0 ? 1 : -1) * (HALF_Z + FRAME * 0.6));
      turntable.add(light);
    }
  }

  private repeat(geometry: BufferGeometry, material: Material, points: readonly number[], y = 0, turn = 0) {
    const mesh = this.kit.own(new InstancedMesh(this.kit.own(geometry), material, points.length));
    const place = new Object3D();
    place.rotation.y = turn;
    points.forEach((point, i) => {
      place.position.copy(pointPosition(point)).setY(y);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
    });
    mesh.receiveShadow = true;
    this.turntable.add(mesh);
  }

  override dispose() {
    for (const herd of this.herds) herd.dispose();
    for (const field of this.allFields()) field.dispose();
    super.dispose();
  }
}

/** Turn about the vertical that points a mark's x axis along `way`. */
const angleOf = (way: Vector3) => Math.atan2(-way.z, way.x);

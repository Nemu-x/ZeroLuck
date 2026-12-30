import {
  type Actor,
  beforeToneMapping,
  BoardStage,
  Field,
  Herd,
  hop,
  inlay,
  inOut,
  ivoryStone,
  JADE,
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
import type { HexBoardProps, Side } from '@zeroluck/engine';
import {
  type BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  type Vector2,
  Vector3,
} from 'three';
import { chainOf, type Change, diffViews } from './diff';
import { Kit } from './kit';
import {
  BORDER,
  cellPosition,
  CORNER,
  FRAME,
  framing,
  lampLine,
  mirrorCell,
  ownedEdges,
  rim,
  scaleFor,
  type Stand,
  standAngle,
  TABLE_Y,
  toWorld,
  turnFor,
} from './layout';
import { cellTiles, polygonFrame, sheet, slab } from './shapes';
import { CELL_MARKS } from './surfaces';

export type StageProps = Omit<HexBoardProps, 'onPoint'>;

export const EXPOSURE = 1.12;

/** Height of the owned edges above the cells, and of the tops of the stones. */
const EDGE = 0.1;
const TOP = 0.215;
const FLOOR = 0.012;
/** Jade, dark enough to be read on ivory. */
const MOSS = new Color('#0b7d57');

interface Stone {
  readonly side: Side;
  readonly actor: Actor;
}

type Marks = Map<number, Shine>;

export class Stage extends BoardStage<StageProps, Kit> {
  /** Everything on the table: scaled to the board size and turned to suit the viewport. */
  private readonly turntable = new Group();
  private readonly herds: readonly [Herd, Herd];
  private readonly ghosts: readonly [Group, Group];
  private readonly lamps: readonly [MeshBasicMaterial, MeshBasicMaterial];
  private readonly stones = new Map<number, Stone>();
  private readonly fields: Record<Exclude<keyof typeof CELL_MARKS, 'thread' | 'axis'>, Field>;
  private readonly thread: Field;
  private readonly axis: Field;
  private readonly count: number;
  private readonly scale: number;
  private turned = 0;
  private lit: Side | null = null;
  /** The first player's stone on its way to its mirror cell. */
  private leaving: Actor | null = null;
  private hovered: number | null = null;
  /** Lights the cell of a stone that may be taken over. */
  private offered: Marks = new Map();

  constructor(
    host: StageHost,
    private readonly size: number,
    theme: Theme,
  ) {
    super(host, new Kit(host.gl, host.quality, theme, host.look), {
      colour: '#fff3e4',
      power: 2.5,
      at: [-6, 9.5, 1.2],
      sparks: [1, 0.8, 0.45],
    });
    const { kit } = this;
    const { tier } = kit;
    this.count = size * size;
    this.scale = scaleFor(size);
    this.turntable.scale.setScalar(this.scale);
    this.root.add(this.turntable);
    if (tier.bloom) {
      host.scene.background = beforeToneMapping(SCENERY[theme].background, EXPOSURE);
    }

    // Stones are small and there may be 169 of them.
    const round = Math.min(48, Math.round(tier.segments * 0.72));
    const tokens = [kit.token(0, round), kit.token(1, round)];
    const shapes: readonly [BufferGeometry, BufferGeometry][] = [
      [tokens[0] ?? kit.own(ivoryStone(round)), kit.own(inlay(0.02, 0.06, 0.182, 12))],
      [tokens[1] ?? kit.own(onyxStone()), kit.own(inlay(0.1, 0.165, 0.193, Math.min(round, 32)))],
    ];
    const shadows = tier.shadow > 0;
    const herd = (side: Side) => {
      const [body, ring] = shapes[side] as [BufferGeometry, BufferGeometry];
      const { looks } = kit;
      const parts = [
        { geometry: body, material: looks[side].body },
        { geometry: ring, material: looks[side].inlay },
      ];
      // Ivory stones are plain; brass belongs to the second player.
      return new Herd(side === 0 || tokens[1] ? parts.slice(0, 1) : parts, this.count, shadows, 1.25);
    };
    this.herds = [herd(0), herd(1)];
    const ghost = (side: Side) => {
      const group = new Group();
      const [body, ring] = shapes[side] as [BufferGeometry, BufferGeometry];
      this.add(body, kit.ghosts[side], group, { receive: false });
      if (side === 1 && !tokens[1]) this.add(ring, kit.looks[1].inlay, group, { receive: false });
      group.visible = false;
      return group;
    };
    this.ghosts = [ghost(0), ghost(1)];

    const lamp = () => kit.own(new MeshBasicMaterial({ color: '#0a1211', toneMapped: false }));
    this.lamps = [lamp(), lamp()];
    this.buildBoard();

    const field = (kind: keyof typeof CELL_MARKS, colour: Color, gain: number, over = false) => {
      const y = over ? TOP + 0.03 : FLOOR;
      const mode = over ? 'paint' : 'light';
      const made = new Field(this.count, CELL_MARKS[kind], colour, this.gain(gain), undefined, mode);
      for (let cell = 0; cell < this.count; cell++) made.put(cell, this.spot(cell).setY(y));
      return made;
    };
    this.fields = {
      target: field('target', JADE, 1.2),
      aim: field('aim', JADE, 1.6),
      arrived: field('arrived', PALE, 1.3),
      departed: field('departed', PALE, 1.3),
      swap: field('swap', MOSS, 1, true),
      halo: field('halo', JADE, 1.35),
    };
    this.thread = new Field(this.count, CELL_MARKS.thread, JADE, this.gain(1.15), [1.6, 0.8], 'paint');
    this.axis = new Field(1, CELL_MARKS.axis, PALE, this.gain(1.6), [size * 2 * 0.95, 1]);
    this.axis.put(0, new Vector3(0, 0.014, 0), -Math.PI / 6);
    this.thread.renderOrder = this.fields.swap.renderOrder = 3;
    this.turntable.add(...this.herds, ...this.ghosts, ...this.allFields());
    this.finish();
  }

  private allFields(): Field[] {
    return [...Object.values(this.fields), this.thread, this.axis];
  }

  private get stand(): Stand {
    return { size: this.size, turn: this.turned, flipped: this.props?.flipped ?? false };
  }

  private spot(cell: number) {
    return cellPosition(cell, this.size);
  }

  protected framing() {
    return framing(this.stand);
  }

  protected override rearrange() {
    this.turned = turnFor(this.aspect, this.size);
    this.turntable.rotation.y = standAngle(this.stand);
  }

  pick(x: number, y: number, width: number, height: number): number | null {
    const { stand } = this;
    return this.nearest(
      this.count,
      (cell) => toWorld(this.spot(cell), stand),
      (cell) => (this.stones.has(cell) ? 0.15 * this.scale : 0),
      0.62 * this.scale,
      [x, y, width, height],
    );
  }

  override locate(point: number, width: number, height: number) {
    return this.toScreen(toWorld(this.spot(point), this.stand), width, height);
  }

  /** Shows the stone that a press on this cell would place. */
  override preview(cell: number | null) {
    if (cell === this.hovered) return;
    this.hovered = cell;
    this.syncAim();
    this.host.requestFrame();
  }

  // Props to motion

  update(props: StageProps) {
    if (props.view.size !== this.size) return;
    const before = this.props;
    this.props = props;
    this.turntable.rotation.y = standAngle(this.stand);
    const change = before ? diffViews(before.view, props.view, props.lastMove) : 'snap';
    if (change === 'snap') this.quiet();
    const live = before !== null && change !== 'snap';
    const play = live && change !== 'none' && !props.reducedMotion;
    const wait = this.syncStones(change, play);
    this.syncMarks(wait);
    this.syncAim();
    this.syncLamps(before === null);
    this.syncWinner(before, live, play, wait);
    this.host.requestFrame();
  }

  protected override quiet() {
    super.quiet();
    this.ticker.stop('swap');
    this.leaving?.dispose();
    this.leaving = null;
    this.ticker.stop('axis');
    this.axis.light(0, 0);
    this.axis.visible = false;
  }

  /** Brings the stones in line with the view and returns the seconds until they rest. */
  private syncStones(change: Change, play: boolean): number {
    const { view } = this.props as StageProps;
    let wait = 0;
    if (typeof change === 'object' && change.type === 'swap') {
      this.remove(change.from);
      if (play) return this.playSwap(change.from, change.to);
    }
    for (let cell = 0; cell < this.count; cell++) {
      const value = view.cells[cell] ?? 0;
      const stone = this.stones.get(cell);
      const wanted = value === 0 ? null : value === 1 ? 0 : 1;
      if (stone && stone.side === wanted) {
        if (change === 'snap') this.rest(stone.actor, cell);
        continue;
      }
      if (stone) this.remove(cell);
      if (wanted === null) continue;
      const actor = this.enter(cell, wanted);
      if (play) wait = this.drop(actor);
    }
    return wait;
  }

  private enter(cell: number, side: Side) {
    // Hand-placed stones are never perfectly alike.
    const chance = Math.sin(cell * 7.3 + side);
    const actor = this.herds[side].enter(side === 0 ? chance * 3 : chance * 0.035);
    this.stones.set(cell, { side, actor });
    this.rest(actor, cell);
    return actor;
  }

  private rest(actor: Actor, cell: number) {
    stopMotion(this.ticker, actor);
    actor.floor.copy(this.spot(cell));
    actor.lean.set(0, 0, 0);
    actor.lift = actor.hop = 0;
    actor.raised = false;
    actor.size = 1;
    actor.settle();
  }

  private remove(cell: number) {
    const stone = this.stones.get(cell);
    if (!stone) return;
    stopMotion(this.ticker, stone.actor);
    stone.actor.dispose();
    this.stones.delete(cell);
  }

  private ring(at: Vector3, alpha: number, reach: number, seconds: number) {
    this.wave(toWorld(at, this.stand), PALE, alpha, reach * this.scale, seconds);
  }

  /** A stone is set down from just above its cell. */
  private drop(actor: Actor): number {
    const seconds = 0.42;
    const at = actor.floor.clone();
    actor.size = 0;
    actor.settle();
    this.ticker.run(motionKey('go', actor), {
      duration: seconds,
      apply: (t) => {
        actor.size = outCubic(Math.min(1, 0.4 + t * 2));
        actor.lift = 1.5 * (1 - t ** 1.7);
        actor.lean.x = 0.22 * (1 - t);
        actor.settle();
      },
      done: () => {
        actor.lift = 0;
        actor.lean.set(0, 0, 0);
        actor.settle();
        this.ring(at, 0.3, 1.25, 0.42);
      },
    });
    return seconds;
  }

  /**
   * The mirror line lights up, then the stone rises, crosses it and turns over
   * on the way. It lands as the other player's stone.
   */
  private playSwap(from: number, to: number): number {
    const start = 0.35;
    const flight = 1.15;
    const [a, b] = [this.spot(from), this.spot(to)];
    const old = this.herds[0].enter(0);
    this.leaving = old;
    const fresh = this.enter(to, 1);
    for (const actor of [old, fresh]) actor.floor.copy(a);
    fresh.size = 0;
    for (const actor of [old, fresh]) actor.settle();
    this.ticker.run('axis', {
      duration: start + flight + 0.5,
      apply: (t) => this.axis.light(0, Math.min(1, t * 6, (1 - t) * 4)),
    });
    const way = b.clone().sub(a);
    // Turning about the mirror line's own direction, forwards along the flight.
    const roll = way.lengthSq() > 0 ? way.normalize() : new Vector3(0.5, 0, -0.866);
    const distance = a.distanceTo(b);
    this.ticker.run('swap', {
      duration: flight,
      delay: start,
      apply: (t) => {
        const s = inOut(t);
        const angle = Math.PI * inOut(Math.min(1, Math.max(0, (t - 0.12) / 0.76)));
        const shown = angle < Math.PI / 2 ? old : fresh;
        const tilt = shown === old ? angle : angle - Math.PI;
        for (const actor of [old, fresh]) {
          actor.size = actor === shown ? 1 : 0;
          actor.floor.lerpVectors(a, b, s);
          actor.lift = (1.1 + distance * 0.16) * Math.sin(Math.PI * t);
          actor.lean.set(roll.z * tilt, 0, -roll.x * tilt);
          actor.settle();
        }
      },
      done: () => {
        old.dispose();
        this.leaving = null;
        this.rest(fresh, to);
        this.ring(b, 0.55, 1.9, 0.6);
        this.flash(toWorld(b, this.stand), PALE, 3, 0.7);
      },
    });
    return start + flight;
  }

  private syncMarks(wait: number) {
    const { view, lastMove, targets, showHints, selected, winner, canSwapFrom } = this.facts();
    const marks: Record<'target' | 'arrived' | 'departed' | 'swap', Marks> = {
      target: new Map(),
      arrived: new Map(),
      departed: new Map(),
      swap: new Map(),
    };
    if (lastMove && winner === null && canSwapFrom === null && view.cells[lastMove.to]) {
      marks.arrived.set(lastMove.to, { alpha: 0.9, delay: wait });
      if (lastMove.type === 'swap' && lastMove.from !== lastMove.to) {
        marks.departed.set(lastMove.from, { alpha: 0.9, delay: wait * 0.4 });
      }
    }
    if (showHints) {
      for (const cell of targets) {
        if (view.cells[cell]) continue;
        // Nearly every cell is legal, so the marks stay quiet.
        if (cell === selected || marks.departed.has(cell)) continue;
        marks.target.set(cell, { alpha: 0.34, delay: wait * 0.7 });
      }
    }
    this.offered = new Map(canSwapFrom === null ? [] : [[canSwapFrom, { alpha: 0.9, delay: wait }]]);
    if (canSwapFrom !== null) marks.swap.set(canSwapFrom, { alpha: 1, delay: wait });
    for (const kind of ['target', 'arrived', 'departed', 'swap'] as const) {
      this.fields[kind].show(this.ticker, marks[kind]);
    }
  }

  private facts() {
    const props = this.props as StageProps;
    // A stone among the targets can only mean the swap.
    const canSwapFrom =
      [...props.targets].find((cell) => (props.view.cells[cell] ?? 0) !== 0) ?? null;
    return { ...props, canSwapFrom };
  }

  /** The hovered or picked cell, with a pale stone where one would appear. */
  private syncAim() {
    if (!this.props) return;
    const { selected, player, view, canSwapFrom, winner } = this.facts();
    const cell = winner === null ? (this.hovered ?? selected) : null;
    const wanted: Marks = new Map();
    let at: number | null = null;
    if (cell !== null) {
      if (!view.cells[cell]) at = cell;
      else if (cell === canSwapFrom) at = mirrorCell(cell, this.size);
      if (at !== null || cell === selected) wanted.set(cell, { alpha: 1 });
      if (at !== null) wanted.set(at, { alpha: 1 });
    }
    this.fields.aim.show(this.ticker, wanted, 0.09);
    this.ghosts.forEach((ghost, side) => {
      ghost.visible = at !== null && at !== canSwapFrom && side === player;
      if (at !== null) ghost.position.copy(this.spot(at));
    });
    for (const [where, { actor }] of this.stones) {
      raise(this.ticker, actor, where === selected, this.motion(0.25));
    }
  }

  private syncLamps(first: boolean) {
    const { winner, player } = this.props as StageProps;
    const on = winner ?? player;
    if (on === this.lit) return;
    this.lit = on;
    for (const side of [0, 1] as const) {
      const to = side === on ? JADE.clone().multiplyScalar(this.gain(1.6)) : new Color('#0a1211');
      this.fadeColour(`lamp:${side}`, this.lamps[side].color, to, first ? 0 : 0.35);
    }
  }

  private syncWinner(before: StageProps | null, live: boolean, play: boolean, wait: number) {
    const { kit, size } = this;
    const { winner, view } = this.props as StageProps;
    const same =
      winner === (before?.winner ?? null) && before?.view.winning.join() === view.winning.join();
    if (winner === null) this.fields.halo.show(this.ticker, this.offered, 0.35);
    if (same) return;
    const start = play ? wait + 0.12 : 0;
    for (const side of [0, 1] as const) {
      const lost = winner === otherSide(side);
      for (const look of [kit.looks[side], kit.edges[side]]) {
        for (const material of [look.body, look.inlay]) {
          this.dim(material, lost, live && !this.props?.reducedMotion ? 0.7 : 0, start);
        }
      }
    }

    const halo: Marks = new Map();
    const links: Marks = new Map();
    if (winner !== null) {
      const way = chainOf(view.winning, size, winner);
      // Light runs from side to side in the same time on every board.
      const step = play ? 1.1 / Math.max(1, way.length) : 0;
      for (const cell of view.winning) halo.set(cell, { alpha: 0.45, delay: start });
      way.forEach((cell, i) => {
        halo.set(cell, { alpha: 1, delay: start + i * step });
        const stone = this.stones.get(cell);
        if (play && stone) hop(this.ticker, stone.actor, 0.42, 0.5, start + i * step);
        const next = way[i + 1];
        if (next === undefined) return;
        const [a, b] = [this.spot(cell), this.spot(next)];
        const angle = Math.atan2(a.z - b.z, b.x - a.x);
        this.thread.put(i, a.add(b).multiplyScalar(0.5).setY(TOP + 0.02), angle);
        links.set(i, { alpha: 0.85, delay: start + i * step + (play ? 0.45 : 0) });
      });
      const end = way.at(-1);
      if (play && end !== undefined) {
        const at = toWorld(this.spot(end), this.stand);
        this.flash(at, JADE, 6, 1.3, start + 0.9);
        this.scatter(at, start + 1);
      }
    }
    if (winner !== null) this.fields.halo.show(this.ticker, halo, 0.35);
    this.thread.show(this.ticker, links, 0.3);
  }

  // Construction

  private buildBoard() {
    const { kit, root, turntable, size, scale } = this;
    const { segments, normals } = kit.tier;
    const steps = normals ? 3 : 1;
    const outline = rim(size);

    this.add(kit.own(tableDisc(13)), kit.table, root, { y: TABLE_Y });
    this.add(kit.own(cellTiles(size)), kit.shale, turntable);
    // Seen through the joints as a net of fine lines.
    this.add(kit.own(sheet(outline, -0.035)), kit.brass, turntable);

    const frame = kit.moulding(FRAME, 0.13, TABLE_Y / scale, 0.04, normals ? 4 : 2);
    this.add(kit.own(polygonFrame(outline, frame)), kit.wood, turntable, { cast: true });

    const pips = kit.own(inlay(0, 0.125, EDGE + 0.014, Math.min(segments, 24)));
    const badges = kit.own(inlay(0, 0.15, EDGE + 0.012, 4));
    const place = new Object3D();
    for (const side of [0, 1] as const) {
      const look = kit.edges[side];
      for (const points of ownedEdges(side, size)) {
        this.add(kit.own(slab(points, EDGE, 0.022, steps)), look.body, turntable, { cast: true });
      }
      // Round studs for the round stones, brass lozenges for the cut ones.
      const studs = new InstancedMesh(side === 0 ? pips : badges, look.inlay, (size - 1) * 2);
      const middle = -(CORNER * 0.75 + (CORNER + BORDER)) / 2 - 0.05;
      for (let i = 0; i < size - 1; i++) {
        const cell = side === 0 ? i : i * size;
        const next = side === 0 ? i + 1 : (i + 1) * size;
        const at = this.spot(cell).add(this.spot(next)).multiplyScalar(0.5);
        const out = side === 0 ? new Vector3(0, 0, middle) : new Vector3(middle * 0.866, 0, -middle * 0.5);
        for (const sign of [1, -1]) {
          place.position.copy(at).add(out).multiplyScalar(sign);
          place.rotation.y = side === 0 ? 0 : Math.PI / 6;
          place.updateMatrix();
          studs.setMatrixAt(i * 2 + (sign > 0 ? 0 : 1), place.matrix);
        }
      }
      studs.receiveShadow = true;
      turntable.add(kit.own(studs));
      this.buildLamp(side);
    }
  }

  /** A line of light between a player's edges and the frame: on while it is their turn. */
  private buildLamp(side: Side) {
    const { kit, turntable, size } = this;
    const [a, b] = lampLine(side, size) as readonly [Vector2, Vector2];
    const along = b.clone().sub(a);
    const bar = kit.box(along.length(), 0.02, 0.05);
    for (const sign of [1, -1]) {
      const light = new Mesh(bar, this.lamps[side]);
      light.position.set(((a.x + b.x) / 2) * sign, EDGE + 0.03, ((a.y + b.y) / 2) * sign);
      light.rotation.y = Math.atan2(-along.y, along.x);
      turntable.add(light);
    }
  }

  override dispose() {
    for (const herd of this.herds) herd.dispose();
    for (const field of this.allFields()) field.dispose();
    super.dispose();
  }
}


import {
  alike,
  BoardStage,
  disc,
  Glow,
  inOut,
  JADE,
  type LightLine,
  type Mark,
  mitredFrame,
  mix,
  otherSide,
  outCubic,
  PALE,
  type StageHost,
  tableDisc,
} from '@zeroluck/board-kit-3d';
import type { GomokuBoardProps, Side } from '@zeroluck/engine';
import {
  type BufferGeometry,
  Color,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { Decals } from './decals';
import { diffViews, winningLines } from './diff';
import { Kit } from './kit';
import {
  type Arrangement,
  arrangementFor,
  BOWL_FILL,
  BOWL_RADIUS,
  bowlPosition,
  cellPosition,
  EDGE,
  FIELD,
  framing,
  GAP,
  sideSign,
  SIZE,
  STONE_HEIGHT,
  STONE_RADIUS,
  TABLE_Y,
  TOP,
} from './layout';
import { bowl, collar, ring, star, stone } from './shapes';
import { DOT, LATEST, LAUREL } from './surfaces';

export type StageProps = Omit<GomokuBoardProps, 'onPoint'>;

const CELLS = SIZE * SIZE;
const HEAP = 38;
/** Jade deep enough to stand out on bright wood. */
const DEEP_JADE = new Color('#12B886');
const DARK_LAMP = new Color('#1a0f09');
/** Contact shadow of one stone. */
const SHADE = 'a = 0.8 * (1.0 - smoothstep(0.15, 0.31, r));';
const RAY = 'a = 0.85 * band(vP.y, 0.012) + 0.3 * soft(vP.y, 0.05);';
const RING = 'a = band(r - 0.25, 0.012) + 0.3 * soft(r - 0.25, 0.04);';
/** Above the crown of the stones. */
const OVER = STONE_HEIGHT + 0.012;

/** A pseudo-random number in [-1, 1] that depends only on `n`. */
const chance = (n: number) => {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
};

interface Ghost {
  readonly body: Group;
  readonly looks: readonly MeshStandardMaterial[];
}

export class Stage extends BoardStage<StageProps, Kit> {
  private readonly looks: readonly [
    readonly MeshStandardMaterial[],
    readonly MeshStandardMaterial[],
  ];
  /** Parts of one stone for each side; instance n of every part is the same stone. */
  private readonly stones: readonly [readonly InstancedMesh[], readonly InstancedMesh[]];
  private readonly shades: Decals;
  private readonly dots: Decals;
  private readonly bowls: readonly [Group, Group];
  private readonly lamps: readonly [MeshBasicMaterial, MeshBasicMaterial];
  private readonly bars: readonly [Mesh, Mesh];
  private readonly ghosts: readonly [Ghost, Ghost];
  private readonly rays: readonly [Glow, Glow];
  private readonly halo: Glow;
  /** Cells in the order of their instances. */
  private order: readonly [number[], number[]] = [[], []];
  private readonly slots = new Map<number, number>();
  private hovered: number | null = null;
  /** The cell whose preview is shown. */
  private shown: number | null = null;
  private lit: Side | null = null;
  private arrangement: Arrangement = 'bare';

  constructor(host: StageHost) {
    super(host, new Kit(host.gl, host.quality, host.look), {
      colour: '#fff0dc',
      power: 3.3,
      at: [-7.5, 7.6, -2.6],
      sparks: [0.3, 1, 0.65],
    });
    const { kit, root } = this;
    const { segments, shadow } = kit.tier;
    const round = Math.max(24, Math.round(segments * 0.55));
    // The first player has the dark stones here.
    const across = STONE_RADIUS / 0.43;
    const [dark, pale] = [kit.token(1, 24, across), kit.token(0, 24, across)];
    this.looks = [[kit.slate], pale ? [kit.shell] : [kit.shell, kit.ring]];
    const parts: readonly [readonly BufferGeometry[], readonly BufferGeometry[]] = [
      [dark ?? kit.own(stone(round, false))],
      pale ? [pale] : [kit.own(stone(round, true)), kit.own(ring(round))],
    ];

    this.buildBoard();
    const many = (side: Side, count: number, parent: Object3D) =>
      parts[side].map((geometry, i) => {
        const look = this.looks[side][i] as MeshStandardMaterial;
        const mesh = kit.own(new InstancedMesh(geometry, look, count));
        mesh.castShadow = shadow > 0 && i === 0;
        mesh.receiveShadow = true;
        // Instances move; recomputing bounds each time costs more than drawing them.
        mesh.frustumCulled = false;
        parent.add(mesh);
        return mesh;
      });
    this.stones = [many(0, CELLS, root), many(1, CELLS, root)];
    for (const mesh of this.stones.flat()) mesh.count = 0;
    this.shades = new Decals(SHADE, new Color(0.02, 0.008, 0), 0.75, CELLS, 'shadow');
    this.shades.alpha = 1;
    this.dots = new Decals(DOT, DEEP_JADE, 0.12, CELLS, 'paint');
    this.dots.alpha = 0;
    root.add(this.shades, this.dots);

    const lamp = () => kit.own(new MeshBasicMaterial({ color: DARK_LAMP, toneMapped: false }));
    this.lamps = [lamp(), lamp()];
    const bar = kit.box(1.5, 0.012, 0.03);
    this.bars = [
      this.add(bar, this.lamps[0], root, { receive: false, y: 0.002 }),
      this.add(bar, this.lamps[1], root, { receive: false, y: 0.002 }),
    ];
    const basin = {
      bowl: kit.own(bowl(segments)),
      collar: kit.own(collar(segments)),
      floor: kit.own(disc(BOWL_RADIUS * 0.8, segments)),
    };
    const build = (side: Side) => {
      const group = new Group();
      this.add(basin.bowl, kit.bowl, group, { cast: true });
      this.add(basin.collar, this.lamps[side], group, { receive: false });
      this.add(basin.floor, kit.ebony, group, { y: BOWL_FILL - 0.12 });
      this.fill(many(side, HEAP, group), side);
      root.add(group);
      return group;
    };
    this.bowls = [build(0), build(1)];

    const ghost = (side: Side): Ghost => {
      const body = new Group();
      const looks = parts[side].map((geometry, i) => {
        const look = kit.own(alike((this.looks[side][i] as MeshStandardMaterial).clone(), this.looks[side][i] as MeshStandardMaterial));
        look.transparent = true;
        look.opacity = 0;
        body.add(new Mesh(geometry, look));
        return look;
      });
      body.visible = false;
      root.add(body);
      return { body, looks };
    };
    this.ghosts = [ghost(0), ghost(1)];
    const ray = () => new Glow(RAY, DEEP_JADE, 1, [FIELD * 2 + 0.1, 0.24], 'paint');
    this.rays = [ray(), ray()];
    this.rays[1].rotation.y = Math.PI / 2;
    this.halo = new Glow(RING, DEEP_JADE, 1, [0.8, 0.8], 'paint');
    root.add(...this.rays, this.halo);
    this.finish();
  }

  // Construction

  private buildBoard() {
    const { kit, root } = this;
    this.add(kit.own(tableDisc(13)), kit.table, root, { y: TABLE_Y });
    this.add(kit.own(new PlaneGeometry(TOP * 2, TOP * 2).rotateX(-Math.PI / 2)), kit.wood);
    const low = TABLE_Y + 0.2;
    const profile = [
      [0, 0],
      [EDGE * 0.35, -0.004],
      [EDGE * 0.68, -0.022],
      [EDGE * 0.9, -0.055],
      [EDGE, -0.1],
      [EDGE, low + 0.05],
      [EDGE * 0.7, low + 0.012],
      [EDGE * 0.2, low],
      [-0.4, low],
    ] as const;
    this.add(kit.own(mitredFrame(TOP, TOP, profile)), kit.side, root, { cast: true });
    // A dark plinth, set back, makes the heavy block float.
    this.add(kit.box(TOP * 1.86, 0.2, TOP * 1.86), kit.ebony, root, { y: TABLE_Y + 0.1 });
    const fillet = [
      [-0.024, 0.0012],
      [-0.018, 0.005],
      [-0.006, 0.005],
      [0, 0.0012],
    ] as const;
    const inset = TOP - 0.055;
    this.add(kit.own(mitredFrame(inset, inset, fillet)), kit.brass);

    const field = FIELD + 0.05;
    const ruling = this.add(
      kit.own(new PlaneGeometry(field * 2, field * 2).rotateX(-Math.PI / 2)),
      kit.ruling,
      root,
      { receive: false, y: 0.0015 },
    );
    ruling.renderOrder = 0;
    const stars = kit.own(new InstancedMesh(kit.own(star(24)), kit.brass, 5));
    [3 * 15 + 3, 3 * 15 + 11, 7 * 15 + 7, 11 * 15 + 3, 11 * 15 + 11].forEach((cell, i) => {
      stars.setMatrixAt(i, new Matrix4().setPosition(cellPosition(cell, false).setY(0.002)));
    });
    root.add(stars);
  }

  /** Stones lying in a bowl as they fell. */
  private fill(heap: readonly InstancedMesh[], side: Side) {
    const place = new Object3D();
    for (let i = 0; i < HEAP; i++) {
      const n = i + side * 100;
      const t = Math.sqrt((i + 0.4) / HEAP);
      const angle = i * 2.39996 + side;
      const r = t * BOWL_RADIUS * 0.66;
      place.position.set(
        Math.cos(angle) * r,
        BOWL_FILL + 0.1 * (1 - t * t) + chance(n) * 0.045,
        Math.sin(angle) * r,
      );
      place.rotation.set(chance(n + 0.3) * 0.5, chance(n + 0.6) * 3, chance(n + 0.9) * 0.5);
      place.updateMatrix();
      for (const mesh of heap) mesh.setMatrixAt(i, place.matrix);
    }
  }

  protected framing() {
    return framing(this.arrangement);
  }

  protected override rearrange() {
    const arrangement = arrangementFor(this.aspect);
    if (arrangement === this.arrangement) return;
    this.arrangement = arrangement;
    if (this.props) this.reposition();
  }

  pick(x: number, y: number, width: number, height: number): number | null {
    const { props } = this;
    if (!props) return null;
    return this.nearest(
      CELLS,
      (c) => cellPosition(c, props.flipped),
      () => 0,
      GAP,
      [x, y, width, height],
    );
  }

  override locate(point: number, width: number, height: number) {
    return this.toScreen(cellPosition(point, this.props?.flipped ?? false), width, height);
  }

  // Props to motion

  update(props: StageProps) {
    const before = this.props;
    this.props = props;
    const change = before ? diffViews(before.view, props.view, props.lastMove) : 'snap';
    const live = before !== null && change !== 'snap';
    const play = live && !props.reducedMotion;
    if (change === 'snap') {
      this.quiet();
      this.order = [1, 2].map((v) =>
        props.view.cells.flatMap((c, cell) => (c === v ? [cell] : [])),
      ) as unknown as [number[], number[]];
    } else if (change !== 'none') {
      const side = props.view.cells[change.to] === 1 ? 0 : 1;
      this.order[side].push(change.to);
      this.count();
      this.rest(change.to);
    }
    if (change === 'snap' || before?.flipped !== props.flipped) this.reposition();

    const wait = play && change !== 'none' ? this.drop(change.to) : 0;
    this.syncDots(before === null || change === 'snap');
    this.syncMarks(wait);
    this.syncLines(live, play, wait);
    this.syncLamps(before === null);
    this.syncWinner(before, live, play, wait);
    this.showPreview();
  }

  protected override quiet() {
    super.quiet();
    for (const key of ['touch', 'five']) this.ticker.stop(key);
    for (let cell = 0; cell < CELLS; cell++) this.ticker.stop(`stone:${cell}`);
  }

  private count() {
    for (const side of [0, 1] as const) {
      for (const mesh of this.stones[side]) mesh.count = this.order[side].length;
    }
    this.shades.count = this.order[0].length + this.order[1].length;
  }

  /** Writes one stone's place; `at` is on the board and `lift` above it. */
  private pose(cell: number, at: Vector3, lift: number, tilt = 0, along = 0) {
    const side = this.order[0].includes(cell) ? 0 : 1;
    const index = this.order[side].indexOf(cell);
    if (index < 0) return;
    const matrix = new Matrix4().compose(
      new Vector3(at.x, at.y + lift, at.z),
      new Quaternion().setFromEuler(
        new Euler(Math.sin(along) * tilt, chance(cell) * 3, -Math.cos(along) * tilt),
      ),
      new Vector3(1, 1, 1),
    );
    for (const mesh of this.stones[side]) {
      mesh.setMatrixAt(index, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.shades.place(this.slot(cell), at.x, 0.003, at.z, Math.max(0, 1 - lift * 0.45) * (1 + lift * 0.3));
  }

  /** Shades keep one slot per stone. */
  private slot(cell: number) {
    let slot = this.slots.get(cell);
    if (slot === undefined) {
      slot = this.slots.size;
      this.slots.set(cell, slot);
    }
    return slot;
  }

  /** Where a stone lies at rest: a hair off the crossing, as if put down by hand. */
  private home(cell: number) {
    const at = cellPosition(cell, this.props?.flipped ?? false);
    at.x += chance(cell + 0.17) * 0.007;
    at.z += chance(cell + 0.71) * 0.007;
    return at;
  }

  private rest(cell: number) {
    this.pose(cell, this.home(cell), 0);
  }

  /** Puts everything where it belongs, without motion. */
  private reposition() {
    const flipped = this.props?.flipped ?? false;
    for (let cell = 0; cell < CELLS; cell++) this.ticker.stop(`stone:${cell}`);
    this.slots.clear();
    this.count();
    for (const cell of this.order.flat()) this.rest(cell);
    for (const side of [0, 1] as const) {
      this.bowls[side].visible = this.arrangement !== 'bare';
      this.bowls[side].position.copy(bowlPosition(side, this.arrangement, flipped));
      this.bars[side].position.z = sideSign(side, flipped) * (TOP + 0.005);
    }
    this.clearMarks();
    if (this.props) {
      this.syncDots(true);
      this.syncMarks(0);
      this.syncLines(false, false, 0);
      this.shown = null;
      this.showPreview();
    }
  }

  /** Brings a stone from its bowl and sets it down. Returns the seconds until it touches. */
  private drop(cell: number): number {
    const side = this.order[0].includes(cell) ? 0 : 1;
    const to = this.home(cell);
    const { arrangement } = this;
    const from =
      arrangement === 'bare'
        ? to.clone().add(new Vector3(0, 1.1, 0.35 * sideSign(side, this.props?.flipped ?? false)))
        : bowlPosition(side, arrangement, this.props?.flipped ?? false).setY(0.2);
    const distance = Math.hypot(to.x - from.x, to.z - from.z);
    const along = Math.atan2(to.z - from.z, to.x - from.x);
    const flight = arrangement === 'bare' ? 0.3 : 0.42 + distance * 0.018;
    const settle = 0.3;
    const arc = arrangement === 'bare' ? 0 : 0.75 + distance * 0.05;
    this.ticker.run(`stone:${cell}`, {
      duration: flight + settle,
      apply: (t) => {
        const seconds = t * (flight + settle);
        if (seconds < flight) {
          const f = seconds / flight;
          // Slow at first, then let go: the last bit of the way is a fall.
          const s = inOut(Math.min(1, f * 1.12));
          const at = from.clone().lerp(to, s);
          const lift = at.y * (1 - s) + arc * Math.sin(Math.PI * f ** 1.25) + 0.05 * (1 - f);
          this.pose(cell, at.setY(0), lift, 0.3 * Math.sin(Math.PI * f) + 0.1 * f, along);
        } else {
          // It lands on one edge and rocks to rest.
          const f = (seconds - flight) / settle;
          const rock = 0.1 * (1 - f) ** 2 * Math.cos(f * Math.PI * 4);
          this.pose(cell, to, Math.abs(rock) * 0.12, rock, along);
        }
      },
      done: () => this.rest(cell),
    });
    this.ticker.run('touch', {
      duration: 0,
      delay: flight,
      apply: () => this.wave(to, PALE, 0.3, 0.5, 0.35),
    });
    return flight;
  }

  private hop(cell: number, height: number, duration: number, delay: number) {
    const at = this.home(cell);
    this.ticker.run(`stone:${cell}`, {
      duration,
      delay,
      apply: (t) => this.pose(cell, at, height * Math.sin(Math.PI * t ** 0.8)),
    });
  }

  /** Light on bright wood turns yellow unless bloom carries it, so other levels paint instead. */
  private get victory() {
    return this.kit.tier.bloom
      ? ({ colour: JADE, mode: 'light' } as const)
      : ({ colour: DEEP_JADE, mode: 'paint' } as const);
  }

  private syncDots(cut: boolean) {
    const { props, dots } = this;
    if (!props) return;
    if (props.showHints && props.targets.size > 0) {
      let n = 0;
      for (const cell of props.targets) {
        if (props.view.cells[cell] || n >= CELLS) continue;
        const { x, z } = cellPosition(cell, props.flipped);
        dots.place(n++, x, 0.004, z);
      }
      dots.count = n;
    }
    const from = dots.alpha;
    const to = props.showHints && props.targets.size > 0 ? 0.85 : 0;
    this.ticker.run('dots', {
      duration: cut ? 0 : 0.2,
      apply: (t) => {
        dots.alpha = mix(from, to, t);
      },
    });
  }

  private syncMarks(wait: number) {
    const { props } = this;
    if (!props) return;
    const wanted = new Map<string, Mark>();
    const { lastMove, view } = props;
    if (lastMove && view.cells[lastMove.to]) {
      const at = this.home(lastMove.to).setY(OVER);
      wanted.set(`latest:${lastMove.to}`, {
        body: LATEST,
        colour: DEEP_JADE,
        gain: 1,
        at,
        delay: wait,
        alpha: 1,
        size: [0.2, 0.2],
        mode: 'paint',
      });
    }
    for (const cell of view.winning) {
      wanted.set(`laurel:${cell}`, {
        body: LAUREL,
        ...this.victory,
        at: this.home(cell).setY(0.02),
        delay: wait + this.motion(0.35),
        alpha: 1,
        size: [0.8, 0.8],
      });
    }
    this.showMarks(wanted);
  }

  private syncLines(live: boolean, play: boolean, wait: number) {
    const { props } = this;
    if (!props) return;
    const spot = (cell: number) => cellPosition(cell, props.flipped);
    const lines = winningLines(props.view.winning);
    const last = props.lastMove?.to;
    const wanted = new Map<string, LightLine>(
      lines.map(([a, b]) => {
        const middle = props.view.winning.find((c) => c === last) ?? a;
        return [`five:${a}:${b}`, { from: spot(a), to: spot(b), origin: spot(middle) }];
      }),
    );
    const start = wait + 0.08;
    const fresh = this.showLines(
      wanted,
      this.victory.colour,
      { live, play, wait: start },
      { height: OVER, strength: 0.5, mode: this.victory.mode },
    );
    if (!play || fresh.length === 0) return;
    const origin = spot(last ?? 112);
    for (const cell of props.view.winning) {
      if (cell === last) continue;
      this.hop(cell, 0.5, 0.6, start + 0.05 + (spot(cell).distanceTo(origin) / GAP) * 0.09);
    }
    this.flash(origin, JADE, 5, 1.4, start);
    this.ticker.run('five', {
      duration: 0,
      delay: start,
      apply: () => {
        this.wave(origin, JADE, 0.6, 2.8, 1);
        this.scatter(origin.clone().setY(0.1), 0);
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
      const to = side === on ? JADE.clone().multiplyScalar(this.gain(1.15)) : DARK_LAMP;
      this.fadeColour(`lamp:${side}`, this.lamps[side].color, to, first ? 0 : this.motion(0.35));
    }
  }

  private syncWinner(before: StageProps | null, live: boolean, play: boolean, wait: number) {
    const { props } = this;
    if (!props || props.winner === (before?.winner ?? null)) return;
    for (const side of [0, 1] as const) {
      const lost = props.winner === otherSide(side);
      for (const look of this.looks[side]) this.dim(look, lost, live ? 0.6 : 0, play ? wait : 0);
    }
  }

  // Preview

  override preview(point: number | null) {
    this.hovered = point;
    this.showPreview();
  }

  /** The stone that a release, or the app's confirmation, would place. */
  private showPreview() {
    const { props } = this;
    if (!props) return;
    const wanted = this.hovered ?? props.selected;
    const cell =
      wanted !== null && !props.view.cells[wanted] && props.targets.has(wanted) ? wanted : null;
    const { player } = props;
    if (cell !== null) {
      const at = cellPosition(cell, props.flipped);
      this.ghosts[player].body.position.copy(at).setY(0.01);
      this.rays[0].position.set(0, 0.0045, at.z);
      this.rays[1].position.set(at.x, 0.0045, 0);
      this.halo.position.copy(at).setY(0.006);
    }
    if (cell === this.shown && (cell === null || this.ghosts[player].body.visible)) return;
    this.shown = cell;
    for (const side of [0, 1] as const) {
      const { body, looks } = this.ghosts[side];
      const from = looks[0]?.opacity ?? 0;
      const to = cell !== null && side === player ? 0.72 : 0;
      this.ticker.run(`ghost:${side}`, {
        duration: this.motion(0.1),
        apply: (t) => {
          const level = mix(from, to, t);
          for (const look of looks) look.opacity = level;
          body.visible = level > 0.01;
        },
      });
    }
    const from = this.halo.alpha;
    this.ticker.run('preview', {
      duration: this.motion(0.1),
      ease: outCubic,
      apply: (t) => {
        const level = mix(from, cell === null ? 0 : 1, t);
        for (const glow of [...this.rays, this.halo]) glow.set('uAlpha', level);
      },
    });
  }

  override dispose() {
    this.shades.free();
    this.dots.free();
    super.dispose();
  }
}

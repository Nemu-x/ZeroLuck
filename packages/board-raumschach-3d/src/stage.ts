import {
  type Actor,
  beforeToneMapping,
  BoardStage,
  EMBER,
  Field,
  type GlowMode,
  Herd,
  hop,
  inOut,
  JADE,
  mix,
  motionKey,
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
import {
  type BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  type Material,
  Mesh,
  Object3D,
} from 'three';
import { along, Beams } from './beams';
import { type Change, colourOf, diffViews, KING, kindOf, type Step } from './diff';
import { Kit } from './kit';
import {
  cellPosition,
  CELLS,
  type Leg,
  legs,
  levelOf,
  LEVELS,
  LIP,
  RIM,
  SIDE,
  type Stand,
  standFor,
} from './layout';
import { type Cut, letter, piece, plateBody, plateEdge, plateTop } from './shapes';
import { CELL_MARKS, COLUMNS } from './surfaces';
import type { RaumschachBoardProps } from './types';

export type StageProps = Omit<RaumschachBoardProps, 'onPoint'>;

export const EXPOSURE = 1.12;

const FLOOR = 0.012;
const BURN = 0.95;
/** Most pieces of one kind and colour: those of the start and every pawn promoted. */
const CROWD = 12;
/** Arcs for the longest list of moves a queen can have. */
const ARCS = 72;
/** Edge light of a plate at rest, with targets, and under the picked piece. */
const EDGE = { rest: 0.4, reached: 0.8, own: 1.4 };
const GLASS = '#7fd8cf';

type Marks = Map<number, Shine>;
type MarkName = keyof typeof CELL_MARKS;

const LEVEL_LIST = Array.from({ length: LEVELS }, (_, level) => level);

export class Stage extends BoardStage<StageProps, Kit> {
  /** Everything in board units. */
  private readonly scaled = new Group();
  private stand: Stand = standFor(1);
  /** Turned round as `flipped` says, once everything stands that way. */
  private turned = false;
  /** By colour and kind. */
  private readonly herds: readonly (readonly Herd[])[];
  private readonly fields: Record<MarkName, Field>;
  /** Steps between levels of the picked piece, and the last move if it changed the level. */
  private readonly beams: Beams;
  private readonly trace: Beams;
  private arcs: readonly Leg[] = [];
  /** Surfaces of A, C, E and of B, D. */
  private readonly tops: readonly [InstancedMesh, InstancedMesh];
  private readonly bodies: InstancedMesh;
  private readonly edges: InstancedMesh;
  private readonly letters: readonly Mesh[];
  /** Edge light and brightness of the surface of each plate. */
  private readonly glow: { edge: number; top: number }[];
  private wantedGlow = '';
  private readonly men = new Map<number, Actor>();
  private readonly ghosts = new Set<Actor>();
  private hovered: number | null = null;

  constructor(host: StageHost, theme: Theme) {
    super(host, new Kit(host.gl, host.quality, theme, host.look), {
      colour: '#fff3e4',
      power: 2.4,
      at: [-5, 11.5, 5.5],
      sparks: [1, 0.38, 0.12],
    });
    const { kit } = this;
    const { tier } = kit;
    this.root.add(this.scaled);
    if (tier.bloom) {
      host.scene.background = beforeToneMapping(SCENERY[theme].background, EXPOSURE);
    }

    const cut: Cut = {
      segments: Math.round(tier.segments * 0.45),
      cell: { low: 0.052, medium: 0.036, high: 0.028 }[host.quality],
    };
    const shadows = tier.shadow > 0;
    this.herds = [false, true].map((black, side) =>
      Array.from({ length: KING }, (_, i) => {
        const geometry = kit.own(piece(i + 1, black, cut));
        const material = kit.sides[side as 0 | 1];
        return new Herd([{ geometry, material }], CROWD, shadows, i === 0 ? 1.0 : 1.2);
      }),
    );

    this.add(kit.own(tableDisc(17)), kit.table);
    const top = (shift: 0 | 1, count: number) =>
      this.plates(kit.own(plateTop(shift, COLUMNS)), kit.glass, count);
    this.tops = [top(0, 3), top(1, 2)];
    this.bodies = this.plates(plateBody(1), kit.body, LEVELS);
    this.bodies.castShadow = shadows;
    this.edges = this.plates(plateEdge(1, 1), kit.edge, LEVELS);
    this.edges.receiveShadow = false;
    this.letters = LEVEL_LIST.map((level) =>
      this.add(kit.own(letter(level, 0.3)), kit.brass, this.scaled),
    );
    this.glow = LEVEL_LIST.map(() => ({ edge: EDGE.rest, top: 1 }));

    const field = (kind: MarkName, colour: Color, gain: number, mode: GlowMode = 'light') =>
      new Field(CELLS, CELL_MARKS[kind], colour, this.gain(gain), [1.6, 1.6], mode);
    this.fields = {
      target: field('target', JADE, 1.4, 'paint'),
      capture: field('capture', EMBER, 1.6, 'paint'),
      movable: field('movable', JADE, 1.2),
      selected: field('selected', JADE, 1.4),
      aim: field('aim', JADE, 1.3),
      arrived: field('arrived', PALE, 1.35),
      departed: field('departed', PALE, 1.3),
      check: field('check', EMBER, 1.7, 'paint'),
      halo: field('halo', JADE, 1.5),
    };
    const steps = tier.normals ? 20 : 12;
    this.beams = new Beams(ARCS, steps, JADE.clone().multiplyScalar(this.gain(1.35)), 0.075);
    this.trace = new Beams(1, steps * 2, PALE.clone().multiplyScalar(this.gain(1.2)), 0.11, 5);
    this.scaled.add(...this.herds.flat(), ...Object.values(this.fields), this.beams, this.trace);
    this.arrange();
    this.finish();
  }

  private plates(geometry: BufferGeometry, material: Material, count: number) {
    const mesh = this.kit.own(new InstancedMesh(geometry, material, count));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.scaled.add(mesh);
    return mesh;
  }

  // Layout

  private place(cell: number) {
    return cellPosition(cell, this.stand, this.turned);
  }

  private world(cell: number) {
    return this.place(cell).multiplyScalar(this.stand.scale);
  }

  protected framing() {
    return this.stand.framing;
  }

  protected override rearrange() {
    this.stand = standFor(this.aspect);
    this.arrange();
  }

  /** Puts everything where the current stand has it. */
  private arrange() {
    const { stand } = this;
    this.scaled.scale.setScalar(stand.scale);
    for (const { geometry } of [this.bodies, this.edges]) geometry.dispose();
    this.bodies.geometry = plateBody(stand.depth);
    this.edges.geometry = plateEdge(stand.depth, stand.flight ? 0.6 : 0);
    const spot = new Object3D();
    stand.levels.forEach((at, level) => {
      spot.position.copy(at);
      spot.scale.setScalar(1);
      spot.updateMatrix();
      this.bodies.setMatrixAt(level, spot.matrix);
      this.edges.setMatrixAt(level, spot.matrix);
      spot.scale.z = stand.depth;
      spot.updateMatrix();
      this.tops[(level % 2) as 0 | 1].setMatrixAt(level >> 1, spot.matrix);
      const brass = this.letters[level] as Mesh;
      brass.position.set(
        at.x - SIDE / 2 - RIM + 0.36,
        at.y - 0.036,
        at.z + (SIDE / 2) * stand.depth + LIP / 2,
      );
      brass.rotation.x = Math.atan2(0.082, LIP);
    });
    for (const mesh of [...this.tops, this.bodies, this.edges]) {
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.paintPlates();
    for (let cell = 0; cell < CELLS; cell++) {
      const at = this.place(cell);
      at.y += FLOOR;
      for (const field of Object.values(this.fields)) field.put(cell, at);
    }
    if (!this.props) return;
    // An event in progress was meant for the old places.
    this.quiet();
    for (const [cell, actor] of this.men) this.rest(actor, cell);
    this.syncSelection();
    this.syncMarks(0);
    this.layBeams(0);
  }

  private paintPlates() {
    const colour = new Color();
    this.glow.forEach(({ edge, top }, level) => {
      this.edges.setColorAt(level, colour.set(this.kit.dress?.glass ?? GLASS).multiplyScalar(this.gain(1.5) * edge));
      this.tops[(level % 2) as 0 | 1].setColorAt(level >> 1, colour.setScalar(top));
    });
    for (const mesh of [this.edges, ...this.tops]) {
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // Pointer

  pick(x: number, y: number, width: number, height: number): number | null {
    const { view } = this.props ?? {};
    const { scale } = this.stand;
    return this.nearest(
      CELLS,
      (p) => this.world(p),
      // Heads lean over the next cell, which needs its whole room for itself.
      (p) => (view?.cells[p] ? 0.12 * scale : 0),
      0.62 * scale,
      [x, y, width, height],
    );
  }

  override locate(point: number, width: number, height: number) {
    return this.toScreen(this.world(point), width, height);
  }

  override preview(cell: number | null) {
    if (cell === this.hovered) return;
    this.hovered = cell;
    this.syncAim();
    this.host.requestFrame();
  }

  // Props to motion

  update(props: StageProps) {
    const before = this.props;
    this.props = props;
    const change = before ? diffViews(before.view, props.view, props.lastMove) : 'snap';
    if (props.flipped !== this.turned) {
      this.turned = props.flipped;
      this.arrange();
    }
    const live = before !== null && change !== 'snap';
    const play = live && change !== 'none' && !props.reducedMotion;
    const wait = this.syncMen(change, play);
    this.syncSelection();
    this.syncMarks(wait);
    this.layBeams(wait);
    this.syncPlates(before === null);
    this.syncAim();
    this.syncWinner(before, live, play, wait);
    this.host.requestFrame();
  }

  protected override quiet() {
    super.quiet();
    for (const key of ['strike', 'cheer', 'crown']) this.ticker.stop(key);
    for (const ghost of this.ghosts) this.discard(ghost);
    this.ghosts.clear();
  }

  private discard(actor: Actor) {
    stopMotion(this.ticker, actor);
    actor.dispose();
  }

  private rest(actor: Actor, cell: number) {
    stopMotion(this.ticker, actor);
    actor.floor.copy(this.place(cell));
    actor.lean.set(0, 0, 0);
    actor.lift = actor.hop = 0;
    actor.raised = false;
    actor.settle();
  }

  /** Takes a piece out of the box and puts it on its cell. */
  private enter(value: number, cell: number): Actor {
    const black = colourOf(value);
    const kind = kindOf(value);
    const herd = this.herds[black]?.[kind - 1] as Herd;
    // Horses show their profile, White's looking right and Black's left. Hand-placed
    // pieces are never perfectly square to the board.
    const horse = kind === 2 || kind === 4;
    const turn = (horse ? (black ? -1 : 1) * 1.12 : 0) + Math.sin(cell * 7.3) * 0.05;
    const actor = herd.enter(turn);
    this.men.set(cell, actor);
    this.rest(actor, cell);
    return actor;
  }

  /** Brings the pieces in line with the view and returns the seconds until the move is over. */
  private syncMen(change: Change, play: boolean): number {
    if (change === 'none') return 0;
    const { view } = this.props as StageProps;
    if (change === 'snap') {
      this.quiet();
      for (const actor of this.men.values()) this.discard(actor);
      this.men.clear();
      view.cells.forEach((value, cell) => {
        if (value) this.enter(value, cell);
      });
      return 0;
    }
    const { from, to } = change;
    const victim = this.men.get(to);
    const mover = this.men.get(from) as Actor;
    this.men.delete(from);
    this.men.set(to, mover);
    const crown = () => {
      this.discard(mover);
      return this.enter(view.cells[to] ?? 0, to);
    };
    if (!play) {
      if (victim) this.discard(victim);
      if (change.promotes) crown();
      else this.rest(mover, to);
      return 0;
    }
    const landed = this.carry(mover, change);
    if (victim) this.strike(to, victim, landed);
    if (!change.promotes) return landed + (victim ? 0.35 : 0);
    this.ticker.run('crown', {
      duration: 0.01,
      delay: landed,
      apply: () => undefined,
      done: () => {
        hop(this.ticker, crown(), 0.35, 0.5, 0);
        this.ring(to, JADE, 0.6, 1.4, 0.7);
      },
    });
    this.flash(this.world(to), JADE, 5, 0.9, landed, this.world(to).y);
    return landed + 0.5;
  }

  /** Moves a piece: close to the glass on its own level, in an arc to another one. */
  private carry(actor: Actor, { from, to }: Step): number {
    const start = actor.floor.clone();
    const end = this.place(to);
    const flat = levelOf(from) === levelOf(to);
    const distance = start.distanceTo(end);
    const seconds = flat ? 0.34 + 0.07 * distance : 0.5 + 0.045 * distance;
    const way = end.clone().sub(start).setY(0).normalize();
    const lift = actor.lift;
    stopMotion(this.ticker, actor);
    actor.raised = false;
    actor.hop = 0;
    this.ticker.run(motionKey('go', actor), {
      duration: seconds,
      apply: (t) => {
        const k = inOut(t);
        if (flat) actor.floor.lerpVectors(start, end, k);
        else along(start, end, k, actor.floor);
        const over = flat ? 0.05 : 0.12;
        actor.lift = Math.max(lift * (1 - inOut(Math.min(1, t * 1.15))), over * Math.sin(Math.PI * t));
        // Leans back when pushed off, forward when stopped.
        const lean = -Math.sin(t * Math.PI * 2) * 0.08 * Math.min(1, distance / 2.5);
        actor.lean.set(way.z * lean, 0, -way.x * lean);
        actor.settle();
      },
      done: () => this.rest(actor, to),
    });
    return seconds;
  }

  /** A captured piece burns away while the other one takes its place. */
  private strike(cell: number, victim: Actor, landed: number) {
    const at = this.world(cell);
    const delay = Math.max(0, landed - 0.16);
    this.ticker.run('strike', {
      duration: 0.01,
      delay: landed,
      apply: () => undefined,
      done: () => this.ring(cell, EMBER, 0.5, 1.5, 0.55),
    });
    this.flash(at, EMBER, 6, BURN, delay, at.y);
    this.scatter(at, delay + 0.1);
    const start = victim.lift;
    this.ghosts.add(victim);
    stopMotion(this.ticker, victim);
    this.ticker.run(motionKey('burn', victim), {
      duration: BURN,
      delay,
      apply: (t) => {
        victim.lift = mix(start, 0.75, outCubic(t));
        victim.lean.set(0.4 * t * t, 0, 0.35 * t * t);
        victim.burn = Math.max(0, (t - 0.08) / 0.92);
        victim.settle();
      },
      done: () => {
        this.ghosts.delete(victim);
        victim.dispose();
      },
    });
  }

  /** A wave of light over the plate around a cell. */
  private ring(cell: number, colour: Color, alpha: number, reach: number, seconds: number) {
    const at = this.world(cell);
    this.wave(at, colour, alpha, reach * this.stand.scale, seconds, 'light', at.y);
  }

  private syncSelection() {
    const selected = this.props?.selected ?? null;
    for (const [cell, actor] of this.men) {
      raise(this.ticker, actor, cell === selected, this.motion(cell === selected ? 0.3 : 0.24));
    }
  }

  private syncMarks(wait: number) {
    const { view, lastMove, targets, showHints, selected, winner } = this.props as StageProps;
    const { check } = view;
    const marks: Record<Exclude<MarkName, 'aim' | 'halo'>, Marks> = {
      target: new Map(),
      capture: new Map(),
      movable: new Map(),
      selected: new Map(),
      arrived: new Map(),
      departed: new Map(),
      check: new Map(),
    };
    if (lastMove) {
      if (selected !== lastMove.to && winner === null) {
        marks.arrived.set(lastMove.to, { alpha: 0.95, delay: wait * 0.8 });
      }
      marks.departed.set(lastMove.from, { alpha: 0.85, delay: wait * 0.3 });
    }
    const own = selected === null ? null : colourOf(view.cells[selected] ?? 0);
    if (showHints) {
      for (const p of targets) {
        if (p === selected) continue;
        const value = view.cells[p] ?? 0;
        const delay = wait * 0.8;
        if (value && (own === null || colourOf(value) === own)) {
          // With a piece in hand the question is where to go; the others step back.
          marks.movable.set(p, { alpha: own === null ? 0.8 : 0.16, delay });
          continue;
        }
        (value ? marks.capture : marks.target).set(p, { alpha: 1, delay });
        marks.departed.delete(p);
        if (value) marks.arrived.delete(p);
      }
    }
    if (selected !== null) marks.selected.set(selected, { alpha: 1 });
    if (check !== null) {
      marks.check.set(check, { alpha: 1, delay: wait });
      marks.movable.delete(check);
      marks.arrived.delete(check);
    }
    for (const [kind, wanted] of Object.entries(marks)) {
      this.fields[kind as keyof typeof marks].show(this.ticker, wanted);
    }
  }

  /** The light in the plates shows which levels the picked piece can reach. */
  private syncPlates(first: boolean) {
    const { selected, targets, showHints, view, winner } = this.props as StageProps;
    const own = selected === null ? null : colourOf(view.cells[selected] ?? 0);
    const reached = new Set<number>();
    if (own !== null && showHints) {
      for (const p of targets) {
        const value = view.cells[p] ?? 0;
        if (!value || colourOf(value) !== own) reached.add(levelOf(p));
      }
    }
    const goal = LEVEL_LIST.map((level) => {
      if (selected === null || winner !== null) return { edge: EDGE.rest, top: 1 };
      if (level === levelOf(selected)) return { edge: EDGE.own, top: 1.12 };
      if (!showHints) return { edge: EDGE.rest, top: 1 };
      return reached.has(level) ? { edge: EDGE.reached, top: 1 } : { edge: EDGE.rest / 3, top: 0.5 };
    });
    const key = JSON.stringify(goal);
    if (key === this.wantedGlow) return;
    this.wantedGlow = key;
    const from = this.glow.map((light) => ({ ...light }));
    this.ticker.run('plates', {
      duration: first ? 0 : this.motion(0.35),
      ease: outCubic,
      apply: (t) => {
        this.glow.forEach((light, level) => {
          const [a, b] = [from[level] ?? light, goal[level] ?? light];
          light.edge = mix(a.edge, b.edge, t);
          light.top = mix(a.top, b.top, t);
        });
        this.paintPlates();
      },
    });
  }

  /** Arcs to the other levels, for the picked piece, or else for the last move. */
  private layBeams(wait: number) {
    const { selected, targets, showHints, view, lastMove, winner } = this.props as StageProps;
    let arcs: readonly Leg[] = [];
    if (selected !== null && showHints) {
      const own = colourOf(view.cells[selected] ?? 0);
      const reached = [...targets].filter((p) => {
        const value = view.cells[p] ?? 0;
        return p !== selected && (!value || colourOf(value) !== own);
      });
      arcs = legs(selected, reached).slice(0, ARCS);
    }
    this.arcs = arcs;
    const end = (cell: number, height: number) => {
      const at = this.place(cell);
      at.y += height;
      return at;
    };
    this.beams.lay(arcs.map(({ from, to }) => [end(from, from === selected ? 0.45 : 0.05), end(to, 0.05)]));
    this.syncBeams();

    const crossed = lastMove && levelOf(lastMove.from) !== levelOf(lastMove.to);
    if (!crossed || selected !== null || winner !== null) {
      this.trace.lay([]);
      return;
    }
    this.trace.lay([[end(lastMove.from, 0.05), end(lastMove.to, 0.05)]]);
    this.trace.show(this.ticker, [{ alpha: 0.85, delay: wait * 0.7 }], 0.3);
  }

  /** The way to the cell under the pointer shines, the others step back. */
  private syncBeams() {
    const { arcs, hovered } = this;
    const aimed = arcs.some(({ to }) => to === hovered);
    // Many arcs together must not hide the board.
    const calm = Math.max(0.2, Math.min(0.75, 6 / Math.max(1, arcs.length)));
    this.beams.show(
      this.ticker,
      arcs.map(({ way }) => ({
        alpha: !aimed ? calm : way.includes(hovered as number) ? 1 : calm * 0.3,
      })),
      this.motion(0.2),
    );
  }

  private syncAim() {
    const { hovered, props } = this;
    const show = hovered !== null && props?.winner === null && hovered !== props.selected;
    this.fields.aim.show(this.ticker, new Map(show ? [[hovered, { alpha: 1 }]] : []), 0.09);
    this.syncBeams();
  }

  private syncWinner(before: StageProps | null, live: boolean, play: boolean, wait: number) {
    const { winner, view, lastMove } = this.props as StageProps;
    if (winner === (before?.winner ?? null) && live && !play) return;
    const start = play ? wait + 0.2 : 0;
    if (winner !== (before?.winner ?? null)) {
      this.kit.sides.forEach((look, side) => {
        this.dim(look, winner !== null && winner !== side, play ? 0.7 : 0, start);
      });
    }
    const halo: Marks = new Map();
    if (winner !== null) {
      // The news spreads from where the game was decided.
      const heart = lastMove?.to ?? view.cells.findIndex((v) => v && colourOf(v) === winner && kindOf(v) === KING);
      const centre = this.place(Math.max(0, heart));
      view.cells.forEach((value, cell) => {
        if (!value || colourOf(value) !== winner) return;
        const delay = start + this.place(cell).distanceTo(centre) * 0.06;
        halo.set(cell, { alpha: 1, delay: play ? delay : 0 });
        const man = this.men.get(cell);
        if (!play || !man) return;
        const tall = kindOf(value) === KING;
        hop(this.ticker, man, tall ? 0.55 : 0.36, tall ? 0.85 : 0.55, delay);
      });
      if (play && heart >= 0) {
        const at = this.world(heart);
        this.flash(at, JADE, 7, 1.8, start, at.y);
        this.ticker.run('cheer', {
          duration: 0.01,
          delay: start,
          apply: () => undefined,
          done: () => this.ring(heart, JADE, 0.5, 3.5, 1.1),
        });
      }
    }
    this.fields.halo.show(this.ticker, halo, 0.35);
  }

  override dispose() {
    for (const herd of this.herds.flat()) herd.dispose();
    for (const field of Object.values(this.fields)) field.dispose();
    for (const { geometry } of [this.bodies, this.edges]) geometry.dispose();
    this.beams.dispose();
    this.trace.dispose();
    super.dispose();
  }
}

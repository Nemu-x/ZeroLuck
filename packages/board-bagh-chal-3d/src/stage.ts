import {
  BoardStage,
  disc,
  EMBER,
  Glow,
  inOut,
  JADE,
  type Mark,
  MARKS,
  mitredFrame,
  mix,
  outCubic,
  PALE,
  slimRing,
  type StageHost,
  tableDisc,
  Token,
} from '@zeroluck/board-kit-3d';
import type { BaghChalBoardProps, Side } from '@zeroluck/engine';
import {
  type BufferGeometry,
  type Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  type Vector3,
} from 'three';
import { type Change, diffViews, movePieces, type Piece } from './diff';
import { goat, horns, tiger } from './figures';
import { FIRE, Kit } from './kit';
import {
  type Arrangement,
  arrangementFor,
  EDGES,
  FRAME,
  framing,
  HERD_SCALE,
  pointPosition,
  PREY_PITCH,
  PREY_SCALE,
  SLAB,
  TABLE_Y,
  TRAY_CENTRE,
  TRAY_HALF_LENGTH,
  TRAY_HALF_WIDTH,
  TRAY_Y,
  trayPosition,
  traySign,
} from './layout';
import { boss, cage, flame, goatFoot, lampBowl, stud, tigerFoot } from './shapes';
import { DEN, DEN_SELECTED, NET, STONE_SPAN } from './surfaces';

export type StageProps = Omit<BaghChalBoardProps, 'onPoint'>;

/** Height of a tiger's head: how far a tap may miss its foot. */
const TALL = { goat: 0.5, tiger: 0.55 };
const LAMP_GLOW = 'a = uSteady * (0.3 * soft(r, 0.24) + 0.16 * soft(r, 0.6));';

class Figure extends Token {
  size = 1;

  constructor(readonly side: Side) {
    super(0, 1, side === 0 ? 0.72 : 1.12);
  }

  resize(size: number) {
    this.size = size;
    this.group.scale.setScalar(size);
  }

  wear(look: readonly [MeshStandardMaterial, MeshStandardMaterial]) {
    this.body.children.forEach((child, i) => {
      (child as Mesh).material = i === 0 ? look[0] : look[1];
    });
  }
}

interface Lamp {
  readonly flames: readonly Mesh[];
  readonly glows: readonly Glow[];
}

/** The way a figure looks when at rest: towards the viewer and a little to the middle. */
const heading = (at: Vector3, side: Side) => {
  const casual = Math.sin(at.x * 12.9 + at.z * 78.2) * 0.12;
  if (side === 0) return -at.x * 0.13 + casual;
  return at.x === 0 ? 0.4 : -Math.sign(at.x) * (0.3 + Math.abs(at.x) * 0.09);
};

export class Stage extends BoardStage<StageProps, Kit> {
  private readonly trays: readonly [Group, Group];
  private readonly lamps: readonly [Lamp, Lamp];
  private readonly shapes: readonly [readonly BufferGeometry[], readonly BufferGeometry[]];
  private readonly palisade: BufferGeometry;
  private readonly flameLook: MeshBasicMaterial;
  private readonly net: Glow;
  private readonly tokens = new Map<number, Figure>();
  private readonly cages = new Map<number, Mesh>();
  private lit: Side | null = null;
  private pieces: readonly Piece[] = [];
  private arrangement: Arrangement = 'rows';

  constructor(host: StageHost) {
    super(host, new Kit(host.gl, host.quality, host.look), {
      colour: '#ffd8a3',
      power: 3.1,
      at: [-7, 8, 2.6],
      sparks: [1, 0.42, 0.1],
    });
    const { kit } = this;
    const { segments } = kit.tier;
    const detail = host.quality;
    this.shapes = [
      [goat(detail), horns(detail), goatFoot(segments)],
      [tiger(detail), tigerFoot()],
    ];
    for (const geometry of this.shapes.flat()) kit.own(geometry);
    this.palisade = kit.own(cage(segments));
    this.flameLook = kit.own(
      new MeshBasicMaterial({
        color: FIRE.clone().multiplyScalar(this.gain(1.5)),
        toneMapped: false,
      }),
    );

    this.buildBoard();
    const herd = this.buildTray('herd');
    const prey = this.buildTray('prey');
    this.trays = [herd.tray, prey.tray];
    this.lamps = [herd.lamp, prey.lamp];
    this.net = new Glow(NET, FIRE, this.gain(1.2), [8, 8]);
    this.net.position.y = 0.021;
    this.root.add(this.net, ...this.trays);
    this.finish();
  }

  // Construction

  private buildBoard() {
    const { kit, root } = this;
    const { segments, normals } = kit.tier;
    this.add(kit.own(tableDisc(13)), kit.table, root, { y: TABLE_Y });
    this.add(
      kit.own(new PlaneGeometry(STONE_SPAN * 2, STONE_SPAN * 2).rotateX(-Math.PI / 2)),
      kit.stone,
    );
    const frame = kit.moulding(FRAME, 0.09, TABLE_Y, 0.035, normals ? 4 : 2);
    this.add(kit.own(mitredFrame(SLAB, SLAB, frame, 0)), kit.wood, root, { cast: true });
    const fillet = [
      [-0.05, 0.001],
      [-0.04, 0.013],
      [-0.01, 0.013],
      [0, 0.001],
    ] as const;
    this.add(kit.own(mitredFrame(SLAB, SLAB, fillet)), kit.brass);

    const place = new Object3D();
    const strip = kit.lineShape();
    const lines = new InstancedMesh(strip, kit.lineLook(kit.brass), EDGES.length);
    const grooves = new InstancedMesh(strip, kit.recess, EDGES.length);
    EDGES.forEach(([a, b], i) => {
      const from = pointPosition(a, false);
      const along = pointPosition(b, false).sub(from);
      const slant = along.x !== 0 && along.z !== 0;
      place.position.copy(from).addScaledVector(along, 0.5);
      place.rotation.y = Math.atan2(-along.z, along.x);
      place.scale.set(along.length() - 0.29, 1, slant ? 0.62 : 0.95);
      place.updateMatrix();
      lines.setMatrixAt(i, place.matrix);
      place.scale.set(along.length() - 0.26, 0.35, slant ? 1.2 : 1.7);
      place.updateMatrix();
      grooves.setMatrixAt(i, place.matrix);
    });
    const studs = new InstancedMesh(kit.own(stud(segments)), kit.brass, 25);
    const wells = new InstancedMesh(kit.own(disc(0.1, segments)), kit.recess, 25);
    place.rotation.set(0, 0, 0);
    place.scale.setScalar(1);
    for (let p = 0; p < 25; p++) {
      place.position.copy(pointPosition(p, false));
      place.updateMatrix();
      studs.setMatrixAt(p, place.matrix);
      place.position.y = 0.0028;
      place.updateMatrix();
      wells.setMatrixAt(p, place.matrix);
    }
    const bosses = new InstancedMesh(kit.own(boss(segments)), kit.brass, 4);
    const corner = SLAB + FRAME / 2 - 0.01;
    [0, 1, 2, 3].forEach((i) => {
      place.position.set(i & 1 ? corner : -corner, 0.09, i & 2 ? corner : -corner);
      place.updateMatrix();
      bosses.setMatrixAt(i, place.matrix);
    });
    bosses.castShadow = kit.tier.shadow > 0;
    for (const mesh of [lines, grooves, studs, wells, bosses]) {
      mesh.receiveShadow = true;
      kit.own(mesh);
      root.add(mesh);
    }
    if (kit.world) bosses.visible = false;
    this.corners(corner, corner, 0.12, FRAME * 0.62);
  }

  /** Built along x. Two oil lamps at its ends burn while its player is on move. */
  private buildTray(kind: 'herd' | 'prey') {
    const { kit } = this;
    const { segments, normals } = kit.tier;
    const tray = new Group();
    const [hx, hz] = [TRAY_HALF_LENGTH, TRAY_HALF_WIDTH - 0.05];
    const floor = new PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2);
    // Plain stone from beside the lotus, in the same scale as on the board.
    const uv = floor.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, 0.07 + uv.getX(i) * 0.86, 0.165 + (uv.getY(i) * hz) / STONE_SPAN);
    }
    this.add(kit.own(floor), kit.stone, tray);
    const rim = kit.moulding(0.17, 0.09, TABLE_Y - TRAY_Y, 0.03, normals ? 3 : 2);
    this.add(kit.own(mitredFrame(hx, hz, rim)), kit.wood, tray, { cast: true });

    if (kind === 'prey') {
      // Five sockets: the last one filled wins the game.
      const rings = [0.4, 0.34].map((radius) => {
        const mesh = new InstancedMesh(kit.own(slimRing(radius, segments)), kit.brass, 5);
        const place = new Object3D();
        for (let i = 0; i < 5; i++) {
          place.position.set((i - 2) * PREY_PITCH, 0, 0);
          place.updateMatrix();
          mesh.setMatrixAt(i, place.matrix);
        }
        return kit.own(mesh);
      });
      tray.add(...rings);
    }

    const bowl = kit.own(lampBowl(Math.min(segments, 48)));
    const fire = kit.own(flame(Math.min(segments, 24)));
    const flames: Mesh[] = [];
    const glows: Glow[] = [];
    for (const end of [-1, 1]) {
      const x = end * (hx - 0.3);
      this.add(bowl, kit.bronze, tray, { cast: true }).position.x = x;
      const mesh = this.add(fire, this.flameLook, tray, { receive: false, y: 0.09 });
      mesh.position.x = x;
      mesh.visible = false;
      flames.push(mesh);
      const glow = new Glow(LAMP_GLOW, FIRE, this.gain(1.15), [2.2, 2.2]);
      // Bloom spreads the flame's light by itself; without it the glow has to do that.
      glow.set('uSteady', kit.tier.bloom ? 1 : 2);
      glow.position.set(x, 0.135, 0);
      tray.add(glow);
      glows.push(glow);
    }
    return { tray, lamp: { flames, glows } };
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
    const tall = [0, TALL.goat, TALL.tiger];
    return this.nearest(
      25,
      (p) => pointPosition(p, props.flipped),
      (p) => tall[props.view.points[p] ?? 0] ?? 0,
      0.75,
      [x, y, width, height],
    );
  }

  // Props to motion

  update(props: StageProps) {
    const before = this.props;
    this.props = props;
    const change = before ? diffViews(before.view, props.view, props.lastMove) : 'snap';
    const live = before !== null && change !== 'snap';
    this.pieces = movePieces(this.pieces, props.view, change);
    this.syncTokens();
    if (change === 'snap') this.quiet();
    const cut = change !== 'none' && props.reducedMotion;
    if (change === 'snap' || cut || before?.flipped !== props.flipped) this.reposition();

    const moving = live && change !== 'none' && !props.reducedMotion;
    const wait = moving ? this.travel(change) : 0;

    for (const piece of this.pieces) {
      const token = this.tokens.get(piece.id);
      const raised = piece.spot.on === 'board' && piece.spot.point === props.selected;
      if (token) this.raise(piece.id, token, raised);
    }
    this.syncMarks(wait);
    this.syncCages(live, wait);
    this.syncLamps(before === null);
    this.syncWinner(before, live, wait);
  }

  private makeToken(side: Side) {
    const token = new Figure(side);
    for (const geometry of this.shapes[side]) {
      const mesh = new Mesh(geometry, this.kit.recess);
      mesh.castShadow = mesh.receiveShadow = this.kit.tier.shadow > 0;
      token.body.add(mesh);
    }
    this.root.add(token.group);
    return token;
  }

  private syncTokens() {
    const alive = new Set(this.pieces.map((p) => p.id));
    for (const [id, token] of [...this.tokens]) {
      if (alive.has(id)) continue;
      this.tokens.delete(id);
      for (const key of ['go', 'lift', 'hop', 'low']) this.ticker.stop(`${key}:${id}`);
      token.dispose();
    }
    for (const piece of this.pieces) {
      if (this.tokens.has(piece.id)) continue;
      const token = this.makeToken(piece.side);
      token.wear(piece.side === 1 ? this.kit.tiger : this.kit.goat);
      this.tokens.set(piece.id, token);
    }
  }

  /** Where a piece stands, how big it is there and which way it looks. */
  private restOf({ spot, side }: Piece) {
    const flipped = this.props?.flipped ?? false;
    if (spot.on === 'board') {
      const at = pointPosition(spot.point, flipped);
      return { at, size: 1, yaw: heading(at, side) };
    }
    const at = trayPosition(spot.on, spot.index, this.arrangement, flipped);
    const yaw = 0.35 + Math.sin(spot.index * 7.3) * 0.18;
    return { at, size: spot.on === 'herd' ? HERD_SCALE : PREY_SCALE, yaw };
  }

  private tokenAt(point: number) {
    const piece = this.pieces.find((p) => p.spot.on === 'board' && p.spot.point === point);
    const token = piece && this.tokens.get(piece.id);
    return token && { id: piece.id, piece, token };
  }

  /** Puts everything where it belongs, without motion. */
  private reposition() {
    const flipped = this.props?.flipped ?? false;
    for (const piece of this.pieces) {
      const token = this.tokens.get(piece.id);
      if (!token) continue;
      this.ticker.stop(`go:${piece.id}`);
      this.ticker.stop(`hop:${piece.id}`);
      const { at, size, yaw } = this.restOf(piece);
      token.hop = 0;
      token.body.rotation.set(0, yaw, 0);
      token.resize(size);
      token.floor.copy(at);
      if (piece.spot.on === 'prey') token.wear(this.kit.prey);
      token.settle();
    }
    for (const side of [0, 1] as const) {
      const sign = traySign(side, flipped);
      const tray = this.trays[side];
      const rows = this.arrangement === 'rows';
      tray.position.set(rows ? 0 : sign * TRAY_CENTRE, TRAY_Y, rows ? sign * TRAY_CENTRE : 0);
      tray.rotation.y = rows ? 0 : Math.PI / 2;
    }
    this.clearMarks();
    for (const point of [...this.cages.keys()]) this.openCage(point);
    if (this.props) {
      this.syncMarks(0);
      this.syncCages(false, 0);
    }
  }

  /** Carries the moved pieces and returns the seconds until the move has landed. */
  private travel(change: Exclude<Change, string>): number {
    const moved = this.tokenAt(change.to);
    if (!moved) return 0;
    const { id, piece, token } = moved;
    const from = token.floor.clone();
    const { at: to, yaw } = this.restOf(piece);
    const way = to.clone().sub(from).setY(0);
    const distance = way.length();
    const start = { lift: token.lift, yaw: token.body.rotation.y, size: token.size };
    token.raised = false;
    this.ticker.stop(`lift:${id}`);

    if (change.type === 'jump') {
      // Turn, crouch, leap, land heavily, look up again.
      const direct = Math.atan2(way.x, way.z);
      const turn = Math.atan2(Math.sin(direct - start.yaw), Math.cos(direct - start.yaw));
      const back = Math.atan2(Math.sin(yaw - direct), Math.cos(yaw - direct));
      this.ticker.run(`go:${id}`, {
        duration: 1.25,
        apply: (t) => {
          const crouch = Math.sin(Math.PI * Math.min(1, t / 0.24));
          const air = Math.min(1, Math.max(0, (t - 0.18) / 0.38));
          const land = Math.min(1, Math.max(0, (t - 0.56) / 0.18));
          const after = inOut(Math.min(1, Math.max(0, (t - 0.68) / 0.32)));
          token.floor.lerpVectors(from, to, mix(air, inOut(air), 0.5));
          token.lift =
            start.lift * (1 - inOut(Math.min(1, t / 0.2))) + 1.25 * Math.sin(Math.PI * air);
          token.body.rotation.y =
            start.yaw + turn * inOut(Math.min(1, t / 0.2)) + back * after;
          token.body.rotation.x = air > 0 && air < 1 ? -0.55 * Math.cos(Math.PI * air) : 0;
          token.body.scale.y = 1 - 0.2 * crouch * (t < 0.24 ? 1 : 0) - 0.16 * Math.sin(Math.PI * land);
          token.settle();
        },
        done: () => {
          token.body.scale.y = 1;
          token.settle();
        },
      });
      this.ticker.run('landing', {
        duration: 0,
        delay: 0.7,
        apply: () => this.wave(to, FIRE, 0.55, 1.7, 0.6),
      });
      this.seize(change.over);
      return 0.85;
    }

    const place = change.type === 'place';
    const duration = place ? 0.6 + distance * 0.02 : 0.46;
    const arc = place ? 0.7 + distance * 0.06 : 0.12;
    this.ticker.run(`go:${id}`, {
      duration,
      apply: (t) => {
        const s = inOut(Math.min(1, t * 1.05));
        token.floor.lerpVectors(from, to, s);
        token.lift = start.lift * (1 - inOut(t)) + arc * Math.sin(Math.PI * t ** 0.85) ** 1.2;
        token.body.rotation.y = mix(start.yaw, yaw, s);
        // Steps rock the figure from foot to foot.
        token.body.rotation.z = place ? 0 : 0.09 * Math.sin(t * Math.PI * 3) * (1 - t);
        token.resize(mix(start.size, 1, s));
        token.settle();
      },
      done: () => {
        token.lift = token.body.rotation.z = 0;
        token.settle();
        if (place) this.wave(to, PALE, 0.22, 0.95, 0.42);
      },
    });
    return duration;
  }

  /** The captured goat is flung up and lands in the tigers' tray. */
  private seize(over: number) {
    const last = (this.props?.view.captured ?? 0) - 1;
    const piece = this.pieces.find((p) => p.spot.on === 'prey' && p.spot.index === last);
    const token = piece && this.tokens.get(piece.id);
    if (!token) return;
    const from = token.floor.clone();
    const { at: to, size, yaw } = this.restOf(piece);
    const start = { yaw: token.body.rotation.y, lift: token.lift };
    const spot = pointPosition(over, this.props?.flipped ?? false);
    this.ticker.run(`go:${piece.id}`, {
      duration: 1.05,
      delay: 0.42,
      apply: (t) => {
        const s = inOut(t);
        token.floor.lerpVectors(from, to, s);
        token.lift = start.lift * (1 - t) + 2.1 * Math.sin(Math.PI * t ** 0.8);
        token.body.rotation.x = -Math.PI * 2 * inOut(Math.min(1, t * 1.1));
        token.body.rotation.y = mix(start.yaw, yaw, s);
        token.resize(mix(1, size, s));
        token.settle();
      },
      done: () => {
        token.body.rotation.x = token.lift = 0;
        token.wear(this.kit.prey);
        token.settle();
      },
    });
    this.ticker.run('seize', {
      duration: 0,
      delay: 0.42,
      apply: () => {
        this.wave(spot, EMBER, 0.6, 1.4, 0.7);
        this.flash(spot, EMBER, 6, 0.95);
        this.scatter(spot, 0);
      },
    });
  }

  protected override quiet() {
    super.quiet();
    for (const key of ['landing', 'seize']) this.ticker.stop(key);
  }

  private syncMarks(wait: number) {
    const { props } = this;
    if (!props) return;
    const { view, lastMove, selected } = props;
    const wanted = new Map<string, Mark>();
    const want = (
      key: string,
      point: number,
      body: string,
      colour: Color,
      delay: number,
      alpha = 1,
    ) => {
      const at = pointPosition(point, props.flipped).setY(0.022);
      wanted.set(`${key}:${point}`, { body, colour, at, delay, alpha, size: [2.2, 2.2] });
    };
    const ring = (point: number, forGoat: string, forTiger: string) =>
      view.points[point] === 2 ? forTiger : forGoat;

    if (lastMove) {
      const { to } = lastMove;
      if (selected !== to) {
        want('arrived', to, ring(to, MARKS.arrived, DEN), PALE, wait * 0.9, ring(to, 'g', 't') === 't' ? 0.6 : 1);
      }
      if (lastMove.type !== 'place') want('departed', lastMove.from, MARKS.departed, PALE, wait * 0.5);
      if (lastMove.type === 'jump') want('taken', lastMove.over, MARKS.taken, EMBER, wait);
    }
    if (props.showHints) {
      for (const p of props.targets) {
        if (p === selected) continue;
        for (const old of ['arrived', 'departed', 'taken']) wanted.delete(`${old}:${p}`);
        if (!view.points[p]) {
          want('target', p, MARKS.target, JADE, wait * 0.8);
          // Two steps away over a goat: show what the jump would take.
          const over = selected === null ? -1 : (selected + p) / 2;
          const far =
            selected !== null &&
            Math.max(
              Math.abs((selected % 5) - (p % 5)),
              Math.abs(Math.floor(selected / 5) - Math.floor(p / 5)),
            ) === 2;
          if (far && view.points[over] === 1) want('prey', over, MARKS.capturable, EMBER, 0);
        } else {
          // With a piece in hand the question is where to go; other pieces step back.
          want('movable', p, ring(p, MARKS.movable, DEN), JADE, wait * 0.8, selected === null ? 1 : 0.3);
        }
      }
    }
    if (selected !== null) {
      want('selected', selected, ring(selected, MARKS.selected, DEN_SELECTED), JADE, 0);
    }
    if (props.winner !== null) {
      const colour = props.winner === 0 ? JADE : FIRE;
      view.points.forEach((v, p) => {
        if (v - 1 !== props.winner) return;
        wanted.delete(`arrived:${p}`);
        want('halo', p, ring(p, MARKS.halo, DEN_SELECTED), colour, wait + this.motion(0.5), 0.75);
      });
    }
    this.showMarks(wanted);
  }

  // Trapped tigers

  private openCage(point: number) {
    const mesh = this.cages.get(point);
    this.cages.delete(point);
    this.ticker.stop(`cage:${point}`);
    mesh?.removeFromParent();
  }

  private syncCages(live: boolean, wait: number) {
    const { props } = this;
    if (!props) return;
    const trapped = new Set(props.view.trapped);
    const play = live && !props.reducedMotion;
    for (const [point, mesh] of [...this.cages]) {
      if (trapped.has(point)) continue;
      if (!play) {
        this.openCage(point);
        continue;
      }
      // Sinks back into the stone under a key of its own, so it may rise again meanwhile.
      this.cages.delete(point);
      this.ticker.stop(`cage:${point}`);
      const from = mesh.scale.y;
      this.ticker.run(`sink:${mesh.id}`, {
        duration: 0.35,
        ease: inOut,
        apply: (t) => {
          mesh.scale.y = Math.max(0.001, from * (1 - t));
        },
        done: () => mesh.removeFromParent(),
      });
    }
    for (const point of trapped) {
      if (this.cages.has(point)) continue;
      const mesh = this.add(this.palisade, this.kit.brass, this.root, {
        cast: this.kit.tier.shadow > 0,
      });
      const at = pointPosition(point, props.flipped);
      mesh.position.copy(at);
      this.cages.set(point, mesh);
      mesh.visible = !play;
      this.ticker.run(`cage:${point}`, {
        duration: play ? 0.55 : 0,
        delay: play ? wait : 0,
        apply: (t) => {
          mesh.visible = true;
          const over = 1 + 0.28 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (1 - t);
          mesh.scale.y = Math.max(0.001, outCubic(t) * over);
        },
      });
      const found = this.tokenAt(point);
      if (!play || !found) continue;
      const { id, token } = found;
      // The tiger starts, finds no way out and settles.
      this.ticker.run(`low:${id}`, {
        duration: 0.8,
        delay: wait,
        apply: (t) => {
          token.body.rotation.z = 0.12 * Math.sin(t * Math.PI * 5) * (1 - t);
        },
      });
      this.ticker.run(`shut:${point}`, {
        duration: 0,
        delay: wait + 0.2,
        apply: () => this.wave(at, FIRE, 0.5, 1.5, 0.7),
      });
      this.flash(at, FIRE, 3.5, 0.9, wait);
    }
  }

  private syncLamps(first: boolean) {
    const { props } = this;
    if (!props) return;
    const on = props.winner ?? props.player;
    if (on === this.lit) return;
    this.lit = on;
    for (const side of [0, 1] as const) {
      const { flames, glows } = this.lamps[side];
      const from = glows[0]?.alpha ?? 0;
      const to = side === on ? 1 : 0;
      this.ticker.run(`lamp:${side}`, {
        duration: first ? 0 : this.motion(0.45),
        ease: outCubic,
        apply: (t) => {
          const level = mix(from, to, t);
          for (const glow of glows) glow.set('uAlpha', level);
          for (const mesh of flames) {
            mesh.visible = level > 0.01;
            mesh.scale.set(0.5 + 0.5 * level, Math.max(0.01, level), 0.5 + 0.5 * level);
          }
        },
      });
    }
  }

  private syncWinner(before: StageProps | null, live: boolean, wait: number) {
    const { props, kit } = this;
    if (!props) return;
    const { winner } = props;
    if (winner === (before?.winner ?? null)) return;
    const play = live && winner !== null && !props.reducedMotion;
    const start = play ? wait + 0.25 : 0;
    for (const look of kit.goat) this.dim(look, winner === 1, live ? 0.6 : 0, start);
    for (const look of kit.tiger) this.dim(look, winner === 0, live ? 0.6 : 0, start);

    if (winner === null) {
      const from = this.net.alpha;
      this.ticker.run('net', {
        duration: live ? 0.3 : 0,
        apply: (t) => this.net.set('uAlpha', from * (1 - t)),
      });
      return;
    }
    const colour = winner === 0 ? JADE : FIRE;
    this.net.tint(colour, this.gain(1.2));
    this.ticker.run('net', {
      duration: play ? 1.8 : 0,
      delay: start,
      apply: (t) => {
        this.net.set('uAlpha', Math.min(1, t * 6));
        this.net.set('uGrow', mix(-0.6, 6.5, t));
        this.net.set('uSteady', 0.26 * inOut(t));
      },
    });
    if (!play) return;
    const centre = pointPosition(12, false);
    this.flash(centre, colour, 6, 1.9, start);
    props.view.points.forEach((v, p) => {
      if (v - 1 !== winner) return;
      const found = this.tokenAt(p);
      const far = pointPosition(p, false).length();
      const height = winner === 0 ? 0.42 : 0.7;
      if (found) this.jumpInPlace(found.id, found.token, height, 0.66, start + 0.12 + far * 0.2);
    });
  }

  override dispose() {
    for (const token of this.tokens.values()) token.dispose();
    super.dispose();
  }
}

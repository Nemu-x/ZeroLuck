import {
  BoardStage,
  EMBER,
  Glow,
  inlayStrip,
  inOut,
  JADE,
  type LightLine,
  type Mark,
  MARKS,
  type MarkKind,
  mitredFrame,
  mix,
  otherSide,
  outCubic,
  PALE,
  disc,
  slimRing,
  type StageHost,
  tableDisc,
  Token,
} from '@zeroluck/board-kit-3d';
import type { MorrisBoardProps, Side } from '@zeroluck/engine';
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
import { type Change, diffViews, movePieces, type Piece } from './diff';
import { Kit, type PieceLook } from './kit';
import {
  areNeighbours,
  type Arrangement,
  arrangementFor,
  FRAME,
  framing,
  millsWithin,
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
import { eyelet, ivoryPiece, onyxInlay, onyxPiece } from './shapes';
import type { Variant } from './variant';

export type StageProps = Omit<MorrisBoardProps, 'onPoint'>;

/** Size of the winner's token on the medallion. */
const CROWN = 1.3;

/** A piece with its player's materials. */
class Man extends Token {
  constructor(
    readonly side: Side,
    turn: number,
    scale?: number,
  ) {
    super(turn, scale);
  }

  wear(look: PieceLook) {
    this.body.children.forEach((child, i) => {
      (child as Mesh).material = i === 0 ? look.body : look.inlay;
    });
  }
}

export class Stage extends BoardStage<StageProps, Kit> {
  private readonly trays: readonly [Group, Group];
  private readonly lamps: readonly [MeshBasicMaterial, MeshBasicMaterial];
  private readonly shapes: readonly [readonly BufferGeometry[], readonly BufferGeometry[]];
  private readonly net: Glow;
  private readonly tokens = new Map<number, Man>();
  private readonly ghosts = new Set<Man>();
  private crown: Man | null = null;
  /** Whose tray lamp is on. */
  private lit: Side | null = null;
  private pieces: readonly Piece[] = [];
  private arrangement: Arrangement = 'rows';

  constructor(
    host: StageHost,
    private readonly variant: Variant,
  ) {
    super(host, new Kit(host.gl, host.quality, variant.dress, host.look), {
      colour: '#fff3e4',
      power: 2.5,
      at: [-6, 9.5, 1.2],
      sparks: [1, 0.38, 0.12],
    });
    const { kit } = this;
    const { tier } = kit;
    const [pale, dark] = [kit.token(0, tier.segments), kit.token(1, tier.segments)];
    this.shapes = [
      [pale ?? kit.own(ivoryPiece(tier.segments))],
      dark ? [dark] : [kit.own(onyxPiece()), kit.own(onyxInlay(tier.segments))],
    ];

    this.buildBoard();
    const lamp = () => kit.own(new MeshBasicMaterial({ color: '#0a1211', toneMapped: false }));
    this.lamps = [lamp(), lamp()];
    this.trays = [this.buildTray(this.lamps[0]), this.buildTray(this.lamps[1])];
    this.net = new Glow(variant.net, JADE, this.gain(1.7), [7, 7]);
    this.net.position.y = 0.021;
    this.root.add(this.net, ...this.trays);
    this.finish();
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
      24,
      (p) => pointPosition(p, props.flipped),
      (p) => (props.view.points[p] ? 0.14 : 0),
      0.62,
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

  /** Stops leftovers of an event that belongs to a position no longer shown. */
  protected override quiet() {
    super.quiet();
    for (const ghost of this.ghosts) ghost.dispose();
    this.ghosts.clear();
    this.ticker.stop('burn');
  }

  private makeToken(side: Side, turn: number, scale?: number) {
    const token = new Man(side, turn, scale);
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
      : trayPosition(piece.side, piece.spot.index, this.arrangement, flipped, this.variant.tray);
  }

  private tokenAt(point: number) {
    const piece = this.pieces.find((p) => p.spot.on === 'board' && p.spot.point === point);
    return piece && { id: piece.id, token: this.tokens.get(piece.id) as Man };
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
    this.clearMarks();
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
    const step = change.type === 'slide' && areNeighbours(this.variant.edges, change.from, change.to);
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

  /** A captured piece rises, tips over and burns away. */
  private burn(token: Man) {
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
    this.scatter(at);
  }

  private syncSelection() {
    const selected = this.props?.selected ?? null;
    for (const piece of this.pieces) {
      const token = this.tokens.get(piece.id);
      if (!token) continue;
      const raised = piece.spot.on === 'board' && piece.spot.point === selected;
      this.raise(piece.id, token, raised);
    }
  }

  private syncMarks(wait: number) {
    const { props } = this;
    if (!props) return;
    const { view, lastMove } = props;
    const wanted = new Map<string, Mark>();
    const want = (kind: MarkKind, point: number, delay: number, alpha = 1) => {
      const colour =
        kind === 'capturable'
          ? EMBER
          : kind === 'arrived' || kind === 'departed' || kind === 'taken'
            ? PALE
            : JADE;
      const at = pointPosition(point, props.flipped).setY(0.02);
      wanted.set(`${kind}:${point}`, { body: MARKS[kind], colour, at, delay, alpha });
    };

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

    this.showMarks(wanted);
  }

  private syncMills(before: StageProps | null, live: boolean, wait: number) {
    const { props } = this;
    if (!props) return;
    const mills = millsWithin(this.variant.mills, props.closedMill);
    const { lastMove } = props;
    const hit = lastMove && 'to' in lastMove ? lastMove.to : null;
    const spot = (p: number) => pointPosition(p, props.flipped);
    const lines = new Map<string, LightLine>(
      mills.map((mill) => {
        const line = { from: spot(mill[0]), to: spot(mill[2]), origin: spot(hit ?? mill[1]) };
        return [`mill:${mill.join()}`, line];
      }),
    );
    const play = live && before !== null && !props.reducedMotion;
    const fresh = this.showLines(lines, JADE, { live, play, wait });
    if (!play) return;
    for (const mill of mills) {
      const key = `mill:${mill.join()}`;
      const { origin } = lines.get(key) ?? {};
      if (!origin || !fresh.includes(key)) continue;
      for (const p of mill) {
        this.hop(p, 0.24, 0.5, wait + 0.06 + spot(p).distanceTo(origin) * 0.1);
      }
      this.flash(origin, JADE, 3.5, 1.1, wait);
    }
  }

  private hop(point: number, height: number, duration: number, delay: number) {
    const found = this.tokenAt(point);
    if (!found) return;
    const { id, token } = found;
    this.jumpInPlace(id, token, height, duration, delay);
  }

  private syncLamps(first: boolean) {
    const { props } = this;
    if (!props) return;
    const on = props.winner ?? props.player;
    if (on === this.lit) return;
    this.lit = on;
    for (const side of [0, 1] as const) {
      const to = side === on ? JADE.clone().multiplyScalar(this.gain(1.7)) : new Color('#0a1211');
      this.fadeColour(`lamp:${side}`, this.lamps[side].color, to, first ? 0 : 0.35);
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
        this.dim(material as PieceLook['body'], lost, live ? 0.6 : 0, start);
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

  // Construction

  private buildBoard() {
    const { kit, root } = this;
    const { segments } = kit.tier;
    const steps = kit.tier.normals ? 4 : 2;

    this.add(kit.own(tableDisc(13)), kit.table, root, { y: TABLE_Y });
    const slab = kit.own(new PlaneGeometry(SLAB * 2, SLAB * 2).rotateX(-Math.PI / 2));
    this.add(slab, kit.stone, root);
    const frame = kit.moulding(FRAME, 0.075, TABLE_Y, 0.035, steps);
    this.add(kit.own(mitredFrame(SLAB, SLAB, frame)), kit.wood, root, { cast: true });
    const fillet = [
      [-0.055, 0.001],
      [-0.045, 0.012],
      [-0.012, 0.012],
      [0, 0.001],
    ] as const;
    this.add(kit.own(mitredFrame(SLAB, SLAB, fillet)), kit.metal, root);

    const { edges } = this.variant;
    const place = new Object3D();
    this.corners(SLAB + FRAME / 2, SLAB + FRAME / 2, 0.1, FRAME * 0.8);
    const strip = kit.lineShape();
    const lines = new InstancedMesh(strip, kit.lineLook(kit.metal), edges.length);
    const grooves = new InstancedMesh(strip, kit.recess, edges.length);
    edges.forEach(([a, b], i) => {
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
    const rings = new InstancedMesh(kit.own(eyelet(segments)), kit.metal, 24);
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
    if (this.variant.corners) {
      // Three lines pass through a corner here, so its point is set in a wider ring.
      const corners = kit.own(new InstancedMesh(kit.own(slimRing(0.245, segments)), kit.metal, 12));
      for (let i = 0; i < 12; i++) {
        place.position.copy(pointPosition(i * 2, false));
        place.updateMatrix();
        corners.setMatrixAt(i, place.matrix);
      }
      corners.receiveShadow = true;
      root.add(corners);
    }
    this.buildMedallion();
  }

  /** The emblem in the empty middle: a zero, struck through, as in "no luck". */
  private buildMedallion() {
    const { kit, root } = this;
    const { segments } = kit.tier;
    for (const radius of [0.62, 0.56]) {
      this.add(kit.own(slimRing(radius, segments)), kit.metal, root);
    }
    const zero = this.add(kit.own(eyelet(segments)), kit.metal, root);
    zero.scale.set(1.25, 1, 1.75);
    const strip = kit.own(inlayStrip());
    const slash = this.add(strip, kit.metal, root);
    slash.scale.set(0.74, 1, 0.8);
    slash.rotation.y = Math.PI / 3.1;
    const ticks = kit.own(new InstancedMesh(strip, kit.metal, 24));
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
    const stock = this.variant.tray;
    const piles = stock.pieces / stock.high;
    const [hx, hz] = [TRAY_HALF_LENGTH, TRAY_HALF_WIDTH - 0.04];
    const steps = kit.tier.normals ? 3 : 2;
    const floor = new PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2);
    // Same scale of stone as on the board, instead of one stretched copy.
    const uv = floor.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 0.3 + (uv.getY(i) * hz) / hx);
    this.add(kit.own(floor), kit.stone, tray);
    const rim = kit.moulding(0.15, 0.1, TABLE_Y - TRAY_Y, 0.03, steps);
    this.add(kit.own(mitredFrame(hx, hz, rim)), kit.wood, tray, { cast: true });
    const wells = new InstancedMesh(kit.own(slimRing(0.33, kit.tier.segments)), kit.metal, piles);
    const place = new Object3D();
    for (let i = 0; i < piles; i++) {
      place.position.copy(trayPosition(0, i * stock.high, 'rows', false, stock)).setY(0).setZ(0);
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

  override dispose() {
    for (const token of [...this.tokens.values(), ...this.ghosts]) token.dispose();
    this.crown?.dispose();
    this.net.dispose();
    super.dispose();
  }
}

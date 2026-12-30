import { type ClockView, GameClock, type TimeControl } from '@zeroluck/clock';
import { digest, prove, randomToken, verifyProof } from './crypto';
import {
  MAX_MOVES,
  PROTOCOL_VERSION,
  fields,
  offerKind,
  parseMessage,
  sidePreference,
} from './messages';
import type {
  Body,
  ErrorCode,
  Message,
  MessageOf,
  ReliableMessage,
  ReliableType,
} from './messages';
import { flag, list, nullable, object, oneOf } from './schema';
import type { Infer } from './schema';
import { Listeners } from './transport';
import type { Transport, TransportErrorCode, TransportStatus, Unsubscribe } from './transport';

export type Side = 0 | 1;
export type SidePreference = Infer<typeof sidePreference>;
export type OfferKind = Infer<typeof offerKind>;
export type Role = 'host' | 'guest';

/** The wasm `Engine` satisfies this as it is. */
export interface GameAdapter {
  readonly player: number;
  /** `ongoing`, `win:<side>:<reason>` or `draw:<reason>`. */
  readonly outcome: string;
  /** Returns false and changes nothing if the move is not legal. */
  apply(code: number): boolean;
  stateHash(): string;
  serialize(): Uint8Array;
  free?(): void;
}

export interface GameDefinition<G extends GameAdapter = GameAdapter> {
  readonly gameId: string;
  readonly rulesetVersion: string;
  /** Creates the starting position. Throws if the variant is unknown. */
  create(variant: string): G;
}

export type SessionStatus =
  | 'creating'
  | 'connecting'
  | 'waiting'
  | 'negotiating'
  | 'connected'
  | 'ready'
  | 'synchronizing'
  | 'playing'
  | 'reconnecting'
  | 'disconnected'
  | 'version-mismatch'
  | 'failed';

export interface Reason {
  readonly code:
    | 'protocol-version'
    | 'game-mismatch'
    | 'ruleset-version'
    | 'unknown-variant'
    | 'initial-state'
    | 'seat-taken'
    | 'side-not-agreed'
    | 'desync'
    | 'peer-misbehaving'
    | 'peer-left'
    | TransportErrorCode;
  readonly detail?: string;
}

export interface Offer {
  readonly id: string;
  readonly kind: OfferKind;
  readonly from: 'me' | 'peer';
  /** The number of moves that stay if an undo is accepted. */
  readonly toPly: number | null;
  /** Accepted, waiting for the final word of the player who asked. */
  readonly accepted: boolean;
}

export interface MatchClock extends ClockView {
  /**
   * After its latest move the opponent's clock showed more than `CLOCK_TOLERANCE_MS`
   * above what passed here. A slow line or a falsified clock, nobody can tell.
   */
  readonly doubtful: boolean;
  /** The opponent's time is long up here, but they have neither moved nor said so. */
  readonly overdue: boolean;
}

/** An immutable snapshot. `getState` returns the same object until something changes. */
export interface MatchState {
  readonly status: SessionStatus;
  /** Set for final failures, and as a hint while waiting or reconnecting. */
  readonly reason: Reason | null;
  readonly role: Role;
  readonly matchId: string | null;
  readonly variant: string | null;
  /** Null until both players have agreed on it. */
  readonly side: Side | null;
  /** Counts rematches, from zero. Sides swap every round. */
  readonly round: number;
  readonly moves: readonly number[];
  readonly outcome: string;
  readonly myTurn: boolean;
  readonly offer: Offer | null;
  /** The kind of my last offer if the other player declined it. */
  readonly declined: OfferKind | null;
  /** I resigned and the other player has not confirmed it yet. */
  readonly resigning: boolean;
  /** Null in a match without clocks. */
  readonly clock: MatchClock | null;
  readonly latency: number | null;
  /** The players are linked through public relays, not directly. */
  readonly relayed: boolean;
}

const text = fields.token;
const snapshotSchema = object({
  format: oneOf(2),
  role: oneOf('host', 'guest'),
  gameId: fields.name,
  rulesetVersion: fields.name,
  seed: text,
  playerSecret: text,
  matchId: nullable(text),
  variant: nullable(fields.name),
  sidePreference: nullable(sidePreference),
  commitment: nullable(text),
  peerSecret: nullable(text),
  hostSide: nullable(fields.side),
  paired: flag,
  round: fields.count,
  undos: fields.count,
  moves: list(fields.code, MAX_MOVES),
  /** Null without clocks. What was left after each move, and what both have now. */
  clock: nullable(
    object({ control: fields.control, lefts: list(fields.left, MAX_MOVES), left: list(fields.left, 2) }),
  ),
  resigned: flag,
  resigning: flag,
  peerResigned: flag,
  timedOut: flag,
  flagging: flag,
  peerTimedOut: flag,
  drawn: flag,
  consent: nullable(object({ kind: offerKind, toPly: nullable(fields.ply) })),
});

/** Matches saved before there were clocks go on without one. */
function upgrade(snapshot: unknown): unknown {
  const old = snapshot as { format?: unknown } | null;
  if (typeof old !== 'object' || old?.format !== 1) return snapshot;
  return { ...old, format: 2, clock: null, timedOut: false, flagging: false, peerTimedOut: false };
}

/**
 * Plain JSON that brings a match back after a page reload. It holds the player's
 * secret, so keep it on the device and never put it in a link or a log.
 */
export type SessionSnapshot = Infer<typeof snapshotSchema>;

export interface SessionOptions<G extends GameAdapter> {
  readonly transport: Transport;
  readonly game: GameDefinition<G>;
  /** Start as soon as the peer is ready. Set to false to call `ready()` yourself. */
  readonly autoReady?: boolean;
}

export interface HostOptions<G extends GameAdapter> extends SessionOptions<G> {
  readonly variant: string;
  readonly side?: SidePreference;
  /** Without one nobody's time is measured. */
  readonly clock?: TimeControl | null;
}

const TICK_MS = 500;
const RESEND_MS = 1_000;
const PING_MS = 5_000;
const SILENCE_MS = 20_000;
/** How far the opponent's clock may be above mine before it is worth a remark. */
export const CLOCK_TOLERANCE_MS = 5_000;
const MAX_PEERS = 8;
const MAX_QUEUED = 64;
const MAX_OUTBOX = 64;
const RATE_BURST = 80;
const RATE_PER_SECOND = 40;
const MAX_VIOLATIONS = 50;
const MAX_RESYNCS = 10;
const ONGOING = 'ongoing';

interface Peer {
  readonly id: string;
  /** Names my half of the next link with this peer. */
  nonce: string;
  attempt: number;
  hello: MessageOf<'hello'> | null;
  helloAt: number;
  tokens: number;
  refilledAt: number;
  violations: number;
  refused: boolean;
  queue: Promise<void>;
  queued: number;
}

interface Sent {
  readonly message: ReliableMessage;
  readonly stateHash: string | null;
  at: number;
}

interface Link {
  readonly peer: Peer;
  readonly id: string;
  phase: 'negotiating' | 'syncing' | 'playing';
  sendSeq: number;
  receivedSeq: number;
  readonly outbox: Sent[];
  lastAck: MessageOf<'ack'> | null;
  heardAt: number;
  pingAt: number;
  ready: boolean;
  peerReady: MessageOf<'ready'> | null;
  /** Fingerprint of my reconciled state, once the peer's move list is verified. */
  mine: string | null;
  theirs: string | null;
}

type LiveOffer = Offer & { readonly ply: number };

/** One match against one remote player, over any transport and with any game. */
export class MatchSession<G extends GameAdapter = GameAdapter> {
  static host<G extends GameAdapter>(options: HostOptions<G>): MatchSession<G> {
    return new MatchSession(options, {
      ...blank('host', options.game),
      matchId: randomToken(16),
      variant: options.variant,
      sidePreference: options.side ?? 'random',
      clock: options.clock ? freshClock(options.clock) : null,
    });
  }

  static join<G extends GameAdapter>(options: SessionOptions<G>): MatchSession<G> {
    return new MatchSession(options, blank('guest', options.game));
  }

  /** Throws if the snapshot is damaged or belongs to other rules. */
  static restore<G extends GameAdapter>(
    options: SessionOptions<G>,
    saved: unknown,
  ): MatchSession<G> {
    const snapshot = upgrade(saved);
    if (!snapshotSchema(snapshot)) throw new Error('invalid session snapshot');
    const { gameId, rulesetVersion } = options.game;
    if (snapshot.gameId !== gameId || snapshot.rulesetVersion !== rulesetVersion) {
      throw new Error('the snapshot belongs to other rules');
    }
    const incomplete =
      (snapshot.role === 'host' || snapshot.paired) &&
      (snapshot.matchId === null || snapshot.variant === null || snapshot.sidePreference === null);
    const unpaired = snapshot.paired && (snapshot.hostSide === null || !snapshot.peerSecret);
    const { clock } = snapshot;
    const mistimed = clock && (clock.lefts.length !== snapshot.moves.length || clock.left.length !== 2);
    if (incomplete || unpaired || mistimed) throw new Error('invalid session snapshot');
    return new MatchSession(options, snapshot);
  }

  readonly #transport: Transport;
  readonly #definition: GameDefinition<G>;
  readonly #listeners = new Listeners<[MatchState]>();
  readonly #peers = new Map<string, Peer>();
  readonly #frames: { readonly to: string; readonly message: Message }[] = [];
  readonly #subscriptions: Unsubscribe[] = [];

  #identity: Pick<SessionSnapshot, 'role' | 'seed' | 'playerSecret'>;
  #matchId: string | null;
  #variant: string | null;
  #sidePreference: SidePreference | null;
  #commitment: string | null;
  #peerSecret: string | null;
  #hostSide: Side | null;
  #paired: boolean;

  #game: G | null = null;
  #round: number;
  #undos: number;
  #moves: number[] = [];
  #movers: number[] = [];
  #resigned: boolean;
  #peerResigned: boolean;
  #timedOut: boolean;
  #peerTimedOut: boolean;
  #drawn: boolean;
  #resigning: boolean;
  /** My time is up and the other player has not confirmed it yet. */
  #flagging: boolean;
  /** Mine is the truth about my time. The opponent's is told with every move. */
  #clock: GameClock | null = null;
  #doubtful = false;
  #overdue = false;
  #consent: SessionSnapshot['consent'];
  #offer: LiveOffer | null = null;
  #declined: OfferKind | null = null;

  #autoReady: boolean;
  #started = false;
  #stopped: { readonly status: SessionStatus; readonly reason: Reason | null } | null = null;
  #hint: Reason | null = null;
  #transportStatus: TransportStatus;
  #link: Link | null = null;
  #attempts = 0;
  #resyncs = 0;
  #latency: number | null = null;
  #timer: ReturnType<typeof setInterval> | null = null;
  #changed = false;
  #state: MatchState;

  private constructor(options: SessionOptions<G>, from: SessionSnapshot) {
    this.#transport = options.transport;
    this.#transportStatus = options.transport.status;
    this.#definition = options.game;
    this.#autoReady = options.autoReady ?? true;
    this.#identity = { role: from.role, seed: from.seed, playerSecret: from.playerSecret };
    this.#matchId = from.matchId;
    this.#variant = from.variant;
    this.#sidePreference = from.sidePreference;
    this.#commitment = from.commitment;
    this.#peerSecret = from.peerSecret;
    this.#hostSide = from.hostSide;
    this.#paired = from.paired;
    this.#round = from.round;
    this.#undos = from.undos;
    this.#resigned = from.resigned;
    this.#resigning = from.resigning;
    this.#peerResigned = from.peerResigned;
    this.#timedOut = from.timedOut;
    this.#flagging = from.flagging;
    this.#peerTimedOut = from.peerTimedOut;
    this.#drawn = from.drawn;
    this.#consent = from.consent;
    if (from.variant !== null) {
      const replay = this.#replay(from.moves);
      if (!replay) throw new Error('the saved moves are not legal');
      this.#adopt(replay);
    }
    if (from.clock) {
      const [mine = 0, theirs = 0] = from.clock.left;
      const saved = { lefts: from.clock.lefts, left: [mine, theirs] as const };
      this.#clock = new GameClock(from.clock.control, this.#line(), saved);
    }
    this.#state = this.#snapshotState();
  }

  /** The live game, for drawing it and listing legal moves. Change it only via `play`. */
  get game(): G | null {
    return this.#game;
  }

  getState(): MatchState {
    return this.#state;
  }

  /**
   * Called after every change and before anything is sent. Saving `export()` right
   * here, synchronously, is what makes a page reload safe at any moment.
   */
  subscribe(listener: (state: MatchState) => void): Unsubscribe {
    return this.#listeners.add(listener);
  }

  export(): SessionSnapshot {
    return {
      format: 2,
      ...this.#identity,
      gameId: this.#definition.gameId,
      rulesetVersion: this.#definition.rulesetVersion,
      matchId: this.#matchId,
      variant: this.#variant,
      sidePreference: this.#sidePreference,
      commitment: this.#commitment,
      peerSecret: this.#peerSecret,
      hostSide: this.#hostSide,
      paired: this.#paired,
      round: this.#round,
      undos: this.#undos,
      moves: [...this.#moves],
      clock: this.#clock?.save(performance.now()) ?? null,
      resigned: this.#resigned,
      resigning: this.#resigning,
      peerResigned: this.#peerResigned,
      timedOut: this.#timedOut,
      flagging: this.#flagging,
      peerTimedOut: this.#peerTimedOut,
      drawn: this.#drawn,
      consent: this.#consent,
    };
  }

  /** Joins the room. Failures show up in the state rather than as an exception. */
  async start(): Promise<void> {
    if (this.#started || this.#stopped) return;
    this.#started = true;
    if (this.#identity.role === 'host') this.#commitment ??= await digest(this.#identity.seed);
    if (this.#stopped) return;
    this.#subscriptions.push(
      this.#transport.onStatusChange((status, error) =>
        this.#run(() => {
          this.#transportStatus = status;
          this.#hint = error ? { code: error } : status === 'online' ? null : this.#hint;
          this.#changed = true;
        }),
      ),
      this.#transport.onPeerChange(({ peerId, joined }) =>
        this.#run(() => (joined ? this.#peerJoined(peerId) : this.#peerLeft(peerId))),
      ),
      this.#transport.onMessage((data, peerId) => this.#receive(data, peerId)),
    );
    this.#timer = setInterval(() => this.#run(() => this.#tick()), TICK_MS);
    await this.#connect();
  }

  /** Leaves and enters the room again, for example after the relays were unreachable. */
  async reconnect(): Promise<void> {
    if (!this.#started || this.#stopped) return;
    await this.#transport.disconnect().catch(() => undefined);
    this.#run(() => {
      for (const id of [...this.#peers.keys()]) this.#peerLeft(id);
    });
    if (!this.#stopped) await this.#connect();
  }

  /** Leaves for good and tells the peer. An exported snapshot can still return later. */
  async leave(): Promise<void> {
    this.#run(() => {
      if (this.#link) this.#sendError(this.#link.peer, 'left');
      this.#stop('disconnected', null);
    });
    await this.#transport.disconnect().catch(() => undefined);
  }

  /** Leaves and frees the game. The session and `game` must not be used afterwards. */
  async dispose(): Promise<void> {
    await this.leave();
    this.#game?.free?.();
    this.#game = null;
  }

  /** Accepts the match settings, when `autoReady` is off. */
  ready(): void {
    this.#run(() => {
      this.#autoReady = true;
      this.#tryReady();
    });
  }

  /** Returns false if the move is illegal or not allowed now. */
  play(code: number): boolean {
    return this.#run(() => {
      if (this.#checkSilence() || this.#checkFlag()) return false;
      if (!this.#canMove() || !fields.code(code) || !this.#game) return false;
      const prevHash = this.#game.stateHash();
      const ply = this.#moves.length;
      if (!this.#applyMove(code)) return false;
      if (this.#offer?.from === 'peer') this.#offer = null;
      const stateHash = this.#game.stateHash();
      const left = this.#clock?.lefts.at(-1) ?? null;
      this.#send('move', { ...this.#ids(), ply, code, prevHash, stateHash, left });
      this.#afterMutation();
      return true;
    });
  }

  resign(): boolean {
    return this.#run(() => {
      if (!this.#interactive() || this.#outcome() !== ONGOING) return false;
      this.#resigning = true;
      this.#offer = null;
      this.#changed = true;
      this.#send('resign', { round: this.#round, ply: this.#moves.length });
      return true;
    });
  }

  offerDraw(): boolean {
    return this.#run(() => this.#propose('draw', null));
  }

  /** Asks to take back moves, by default to the start of my latest turn. */
  requestUndo(toPly: number | null = this.#latestTurn()): boolean {
    return this.#run(
      () => toPly !== null && this.#undoable(toPly) && this.#propose('undo', toPly),
    );
  }

  offerRematch(): boolean {
    return this.#run(() => this.#propose('rematch', null));
  }

  /** Answers the offer shown in the state. */
  answer(accept: boolean): boolean {
    return this.#run(() => {
      if (this.#offer?.from !== 'peer' || !this.#interactive()) return false;
      this.#respond(this.#offer, accept);
      return true;
    });
  }

  // --- State ---------------------------------------------------------------

  /** Runs a change, reports it, and only then lets messages out. */
  #run<T>(change: () => T): T {
    const result = change();
    // Time passes only while both can play.
    if (this.#link?.phase === 'playing' && this.#outcome() === ONGOING) this.#clock?.run(performance.now());
    else this.#clock?.pause(performance.now());
    if (this.#changed) {
      this.#changed = false;
      this.#state = this.#snapshotState();
      this.#listeners.emit(this.#state);
    }
    for (let next = this.#frames.shift(); next; next = this.#frames.shift()) {
      this.#transport.send(JSON.stringify(next.message), next.to);
    }
    return result;
  }

  #status(): SessionStatus {
    if (this.#stopped) return this.#stopped.status;
    if (this.#link) {
      if (this.#link.phase === 'playing') return 'playing';
      if (this.#link.phase === 'syncing') return 'synchronizing';
      return this.#link.ready ? 'ready' : 'connected';
    }
    if (!this.#started) return 'creating';
    if (this.#transportStatus === 'failed') return 'failed';
    if (this.#paired) return 'reconnecting';
    if (this.#transportStatus !== 'online') return 'connecting';
    return [...this.#peers.values()].some((p) => p.hello) ? 'negotiating' : 'waiting';
  }

  #snapshotState(): MatchState {
    const offer = this.#link?.phase === 'playing' ? this.#offer : null;
    return Object.freeze({
      status: this.#status(),
      reason: this.#stopped ? this.#stopped.reason : this.#hint,
      role: this.#identity.role,
      matchId: this.#matchId,
      variant: this.#variant,
      side: this.#paired ? this.#side() : null,
      round: this.#round,
      moves: Object.freeze([...this.#moves]),
      outcome: this.#outcome(),
      myTurn: this.#canMove(),
      offer: offer && {
        id: offer.id,
        kind: offer.kind,
        from: offer.from,
        toPly: offer.toPly,
        accepted: offer.accepted,
      },
      declined: this.#declined,
      resigning: this.#resigning || this.#flagging,
      clock: this.#clock && {
        ...this.#clock.view(performance.now()),
        doubtful: this.#doubtful,
        overdue: this.#overdue,
      },
      latency: this.#latency,
      relayed: this.#link !== null && (this.#transport.isRelayed?.(this.#link.peer.id) ?? false),
    });
  }

  #side(): Side {
    const hosts = ((this.#hostSide ?? 0) + this.#round) % 2;
    return (this.#identity.role === 'host' ? hosts : 1 - hosts) as Side;
  }

  #ids() {
    return { matchId: this.#matchId ?? '', round: this.#round };
  }

  #naturalOutcome(): string {
    return this.#game?.outcome ?? ONGOING;
  }

  /** The same facts give the same result on both sides, whatever order they came in. */
  #outcome(): string {
    const natural = this.#naturalOutcome();
    if (natural !== ONGOING) return natural;
    if (this.#resigned && this.#peerResigned) return 'draw:mutual-resignation';
    if (this.#resigned) return `win:${1 - this.#side()}:resignation`;
    if (this.#peerResigned) return `win:${this.#side()}:resignation`;
    // A resignation that crosses the end of the other's time counts, so these come last.
    if (this.#timedOut) return `win:${1 - this.#side()}:time`;
    if (this.#peerTimedOut) return `win:${this.#side()}:time`;
    return this.#drawn ? 'draw:agreement' : ONGOING;
  }

  /**
   * After accepting an offer, resigning or running out of time, a player makes no more moves until the
   * peer has settled it. So the peer always knows every move and has the last word.
   */
  #interactive(): boolean {
    return (
      !this.#stopped &&
      this.#link?.phase === 'playing' &&
      !this.#resigning &&
      !this.#flagging &&
      !this.#offer?.accepted
    );
  }

  #canMove(): boolean {
    return (
      this.#interactive() &&
      this.#outcome() === ONGOING &&
      this.#game?.player === this.#side() &&
      this.#moves.length < MAX_MOVES
    );
  }

  #stop(status: SessionStatus, reason: Reason | null): void {
    if (this.#stopped) return;
    this.#pauseClock();
    this.#stopped = { status, reason };
    this.#link = null;
    this.#changed = true;
    if (this.#timer !== null) clearInterval(this.#timer);
    for (const unsubscribe of this.#subscriptions.splice(0)) unsubscribe();
    if (status !== 'disconnected') {
      // Let the last messages out first.
      setTimeout(() => void this.#transport.disconnect().catch(() => undefined), RESEND_MS);
    }
  }

  // --- Game ----------------------------------------------------------------

  /** `claim` is what the peer says it has left after its move. */
  #applyMove(code: number, claim?: number): boolean {
    const mover = this.#game?.player ?? 0;
    if (this.#moves.length >= MAX_MOVES || !this.#game?.apply(code)) return false;
    this.#moves.push(code);
    this.#movers.push(mover);
    this.#time(claim);
    this.#declined = null;
    this.#changed = true;
    return true;
  }

  #line(ply = this.#moves.length) {
    return { movers: this.#movers.slice(0, ply), next: this.#movers[ply] ?? this.#game?.player ?? 0 };
  }

  /** Enters the latest move into the clock. */
  #time(claim?: number): void {
    if (!this.#clock) return;
    const over = this.#naturalOutcome() !== ONGOING;
    const above = this.#clock.act(performance.now(), this.#line().next, over, claim);
    this.#overdue = false;
    if (claim !== undefined) this.#doubtful = above > CLOCK_TOLERANCE_MS;
  }

  /** True if my time is up. Only my own clock can say so: my last move may still be under way. */
  #checkFlag(): boolean {
    if (!this.#clock || !this.#canMove() || this.#clock.overrun(performance.now()) === null) return false;
    this.#flagging = true;
    this.#offer = null;
    this.#changed = true;
    this.#send('flag', { round: this.#round, ply: this.#moves.length });
    return true;
  }

  /** Up to the moment the line went silent for good, nobody could know that it had. */
  #pauseClock(): void {
    const now = performance.now();
    this.#clock?.pause(this.#link ? Math.min(now, this.#link.heardAt + SILENCE_MS) : now);
  }

  /** Rebuilds a position from nothing but moves. Null if any of them is illegal. */
  #replay(moves: readonly number[]): { game: G; moves: number[]; movers: number[] } | null {
    const game = this.#definition.create(this.#variant ?? '');
    const movers: number[] = [];
    for (const code of moves) {
      const mover = game.player;
      if (game.outcome !== ONGOING || !game.apply(code)) {
        game.free?.();
        return null;
      }
      movers.push(mover);
    }
    return { game, moves: [...moves], movers };
  }

  #adopt(replay: { game: G; moves: number[]; movers: number[] }): void {
    this.#game?.free?.();
    this.#game = replay.game;
    this.#moves = replay.moves;
    this.#movers = replay.movers;
    this.#changed = true;
  }

  #truncate(ply: number): void {
    const replay = this.#replay(this.#moves.slice(0, ply));
    if (!replay) return;
    this.#adopt(replay);
    this.#clock?.rewind(performance.now(), this.#line());
    this.#doubtful = this.#overdue = false;
  }

  #newRound(): void {
    this.#round++;
    this.#undos = this.#resyncs = 0;
    this.#consent = null;
    this.#resigned = this.#peerResigned = this.#drawn = this.#resigning = false;
    this.#timedOut = this.#peerTimedOut = this.#flagging = false;
    this.#declined = null;
    this.#truncate(0);
  }

  #latestTurn(): number | null {
    let ply = this.#movers.lastIndexOf(this.#side());
    while (ply > 0 && this.#movers[ply - 1] === this.#side()) ply--;
    return ply < 0 ? null : ply;
  }

  #undoable(toPly: number): boolean {
    return Number.isInteger(toPly) && toPly >= 0 && toPly < this.#moves.length;
  }

  /** Once the round is over, compare results with the peer. */
  #afterMutation(): void {
    this.#changed = true;
    const outcome = this.#outcome();
    if (outcome === ONGOING) return;
    this.#clock?.pause(performance.now());
    this.#resigning = this.#flagging = false;
    this.#consent = null;
    if (this.#offer?.kind !== 'rematch') this.#offer = null;
    this.#send('result', {
      ...this.#ids(),
      outcome,
      ply: this.#moves.length,
      stateHash: this.#hash(),
    });
  }

  #hash(): string {
    return this.#game?.stateHash() ?? '-';
  }

  // --- Offers --------------------------------------------------------------

  #propose(kind: OfferKind, toPly: number | null): boolean {
    const over = this.#outcome() !== ONGOING;
    if (!this.#interactive() || this.#offer || over !== (kind === 'rematch')) return false;
    const ply = this.#moves.length;
    this.#offer = { id: randomToken(12), kind, from: 'me', ply, toPly, accepted: false };
    this.#declined = null;
    this.#changed = true;
    this.#send('offer', { round: this.#round, id: this.#offer.id, kind, ply, toPly });
    return true;
  }

  #respond(offer: LiveOffer, accept: boolean): void {
    this.#offer = accept ? { ...offer, accepted: true } : null;
    this.#consent = accept ? { kind: offer.kind, toPly: offer.toPly } : null;
    this.#changed = true;
    this.#send('answer', { round: this.#round, id: offer.id, accept });
  }

  #settle(kind: OfferKind, toPly: number | null): void {
    this.#offer = null;
    this.#consent = null;
    this.#changed = true;
    if (kind === 'draw') this.#drawn = true;
    else if (kind === 'rematch') this.#newRound();
    else {
      this.#undos++;
      this.#truncate(toPly ?? this.#moves.length);
    }
  }

  // --- Peers and links -----------------------------------------------------

  async #connect(): Promise<void> {
    try {
      await this.#transport.connect();
    } catch {
      this.#run(() => {
        this.#transportStatus = 'failed';
        this.#hint ??= { code: 'transport-error' };
        this.#changed = true;
      });
    }
  }

  #peerJoined(id: string): void {
    if (this.#stopped || this.#peers.has(id) || this.#peers.size >= MAX_PEERS) return;
    const now = performance.now();
    const peer: Peer = {
      id,
      nonce: randomToken(16),
      attempt: ++this.#attempts,
      hello: null,
      helloAt: now,
      tokens: RATE_BURST,
      refilledAt: now,
      violations: 0,
      refused: false,
      queue: Promise.resolve(),
      queued: 0,
    };
    this.#peers.set(id, peer);
    this.#sendHello(peer);
  }

  #peerLeft(id: string): void {
    const peer = this.#peers.get(id);
    if (!peer) return;
    this.#peers.delete(id);
    if (this.#link?.peer === peer) this.#dropLink();
    this.#changed = true;
  }

  #dropLink(): void {
    const link = this.#link;
    if (!link) return;
    this.#pauseClock();
    link.peer.nonce = randomToken(16);
    link.peer.attempt = ++this.#attempts;
    this.#link = null;
    this.#latency = null;
    if (!this.#paired && this.#identity.role === 'host') this.#peerSecret = null;
    this.#changed = true;
  }

  /** Starts a new link with the same peer, which makes both replay the move list. */
  #resync(): void {
    const peer = this.#link?.peer;
    if (!peer) return;
    if (++this.#resyncs > MAX_RESYNCS) {
      this.#sendError(peer, 'desync');
      this.#stop('failed', { code: 'desync' });
      return;
    }
    this.#dropLink();
    this.#sendHello(peer);
  }

  /** Gives up a link that said nothing for too long, also after this page itself was asleep. */
  #checkSilence(): boolean {
    if (!this.#link || performance.now() - this.#link.heardAt <= SILENCE_MS) return false;
    this.#dropLink();
    return true;
  }

  #tick(): void {
    const now = performance.now();
    this.#checkSilence();
    this.#checkFlag();
    const overdue =
      this.#link?.phase === 'playing' &&
      this.#outcome() === ONGOING &&
      this.#game?.player !== this.#side() &&
      (this.#clock?.overrun(now) ?? 0) > CLOCK_TOLERANCE_MS;
    if (overdue !== this.#overdue) {
      this.#overdue = overdue;
      this.#changed = true;
    }
    const link = this.#link;
    if (link) {
      for (const sent of link.outbox) {
        if (now - sent.at < RESEND_MS) continue;
        sent.at = now;
        this.#frames.push({ to: link.peer.id, message: sent.message });
      }
      if (now - link.pingAt >= PING_MS) {
        link.pingAt = now;
        this.#post(link.peer, { v: PROTOCOL_VERSION, t: 'ping', link: link.id, id: Math.floor(now) });
      }
    }
    for (const peer of this.#peers.values()) {
      const settled = this.#link && (this.#link.peer === peer || !this.#paired);
      if (!settled && !peer.refused && now - peer.helloAt >= RESEND_MS) this.#sendHello(peer);
    }
  }

  #post(peer: Peer, message: Message): void {
    this.#frames.push({ to: peer.id, message });
  }

  #send<T extends ReliableType>(t: T, body: Body<T>): void {
    const link = this.#link;
    if (!link) return;
    if (link.outbox.length >= MAX_OUTBOX) return this.#resync();
    const message = {
      v: PROTOCOL_VERSION,
      t,
      link: link.id,
      seq: ++link.sendSeq,
      ...body,
    } as unknown as ReliableMessage;
    const stateHash = message.t === 'move' ? message.stateHash : null;
    link.outbox.push({ message, stateHash, at: performance.now() });
    this.#post(link.peer, message);
  }

  #sendHello(peer: Peer): void {
    peer.helloAt = performance.now();
    this.#post(peer, {
      v: PROTOCOL_VERSION,
      t: 'hello',
      role: this.#identity.role,
      nonce: peer.nonce,
      attempt: peer.attempt,
      gameId: this.#definition.gameId,
      rulesetVersion: this.#definition.rulesetVersion,
      matchId: this.#matchId,
      paired: this.#paired,
    });
  }

  #sendError(peer: Peer, code: ErrorCode): void {
    const link = this.#link?.peer === peer ? this.#link.id : null;
    this.#post(peer, { v: PROTOCOL_VERSION, t: 'error', link, code });
  }

  #refuse(peer: Peer): void {
    if (peer.refused) return;
    peer.refused = true;
    this.#sendError(peer, 'seat-taken');
  }

  #punish(peer: Peer, points: number): void {
    peer.violations += points;
    if (peer.violations < MAX_VIOLATIONS || this.#link?.peer !== peer) return;
    this.#sendError(peer, 'peer-misbehaving');
    this.#stop('failed', { code: 'peer-misbehaving' });
  }

  // --- Receiving -----------------------------------------------------------

  #receive(data: unknown, peerId: string): void {
    const peer = this.#peers.get(peerId);
    if (!peer || this.#stopped || peer.violations >= MAX_VIOLATIONS) return;
    const now = performance.now();
    const refill = ((now - peer.refilledAt) / 1000) * RATE_PER_SECOND;
    peer.tokens = Math.min(RATE_BURST, peer.tokens + refill);
    peer.refilledAt = now;
    if (peer.tokens < 1 || peer.queued >= MAX_QUEUED) {
      // Dropped messages are sent again, so an honest burst costs only time.
      this.#run(() => this.#punish(peer, 0.05));
      return;
    }
    peer.tokens--;
    const parsed = parseMessage(data);
    if (!parsed.ok) {
      this.#run(() => {
        if (parsed.error !== 'protocol-version') return this.#punish(peer, 1);
        const reason: Reason = { code: 'protocol-version' };
        if (this.#link) return;
        // Before pairing this is final. Later it may be a stranger, so it is only a hint.
        if (!this.#paired) return this.#stop('version-mismatch', reason);
        this.#hint = reason;
        this.#changed = true;
      });
      return;
    }
    peer.queued++;
    peer.queue = peer.queue.then(async () => {
      try {
        if (!this.#stopped && this.#peers.get(peerId) === peer) {
          await this.#handle(peer, parsed.message);
        }
      } catch (error) {
        // Most likely a subscriber threw. Report it, but keep the queue moving.
        setTimeout(() => {
          throw error;
        });
      }
      peer.queued--;
    });
  }

  async #handle(peer: Peer, message: Message): Promise<void> {
    if (message.t === 'hello') return this.#onHello(peer, message);
    if (message.t === 'hello-ack') return this.#onHelloAck(peer, message);
    if (message.t === 'error') return this.#run(() => this.#onError(peer, message));

    const link = this.#link;
    if (!link || link.peer !== peer || message.link !== link.id) return;
    // Messages that waited while this page slept come too late: the peer has given up too.
    if (this.#run(() => this.#checkSilence())) return;
    link.heardAt = performance.now();
    // Browsers slow down the timers of a page in the background, but not its messages.
    this.#run(() => this.#checkFlag());
    switch (message.t) {
      case 'ping':
        return this.#run(() => this.#post(peer, { ...message, t: 'pong' }));
      case 'pong':
        return this.#run(() => {
          const latency = Math.floor(performance.now()) - message.id;
          if (latency < 0 || latency > SILENCE_MS) return;
          this.#latency = latency;
          this.#changed = true;
        });
      case 'ack':
        return this.#run(() => this.#onAck(link, message));
    }

    if (message.seq !== link.receivedSeq + 1) {
      // A repeat gets the same answer again. A gap is filled when the peer sends again.
      if (message.seq <= link.receivedSeq && link.lastAck) {
        const ack = link.lastAck;
        this.#run(() => this.#post(peer, ack));
      }
      return;
    }
    link.receivedSeq = message.seq;
    const start = message.t === 'start' ? await this.#checkStart(message) : null;
    if (this.#link !== link || this.#stopped) return;
    this.#run(() => {
      const at = this.#frames.length;
      const valid = this.#onReliable(link, message, start);
      if (this.#stopped) return;
      if (!valid) return this.#reject(link, message.t);
      if (this.#link !== link) return;
      link.lastAck = {
        v: PROTOCOL_VERSION,
        t: 'ack',
        link: link.id,
        seq: message.seq,
        ply: this.#moves.length,
        stateHash: this.#hash(),
      };
      this.#frames.splice(at, 0, { to: peer.id, message: link.lastAck });
    });
  }

  /** A wrong message from my opponent: ignore it, say so and compare move lists. */
  #reject(link: Link, type: ReliableType): void {
    this.#punish(link.peer, 5);
    if (this.#stopped) return;
    this.#sendError(link.peer, type === 'move' ? 'illegal-move' : 'desync');
    this.#resync();
  }

  #selfIdFor(peer: Peer): string {
    return this.#transport.selfIdFor?.(peer.id) ?? this.#transport.selfId;
  }

  #proofParts(from: string, to: string, fromNonce: string, toNonce: string): string[] {
    // Naming both ends stops a third peer from passing one player's proof to the other.
    return ['zeroluck-player-1', this.#matchId ?? '', from, to, fromNonce, toNonce];
  }

  async #onHello(peer: Peer, hello: MessageOf<'hello'>): Promise<void> {
    if (hello.role === this.#identity.role) return;
    // An old hello may arrive late. Following it would undo a newer link attempt.
    if (peer.hello && hello.attempt < peer.hello.attempt) return;
    if (this.#link && this.#link.peer !== peer && !this.#paired) return;
    if (peer.hello?.nonce !== hello.nonce) {
      this.#run(() => {
        peer.hello = hello;
        this.#changed = true;
        if (this.#link?.peer !== peer) return;
        this.#punish(peer, 2);
        this.#dropLink();
        this.#sendHello(peer);
      });
      if (this.#stopped) return;
    }
    const { nonce } = peer;
    const proof = this.#matchId
      ? await prove(
          this.#identity.playerSecret,
          this.#proofParts(this.#selfIdFor(peer), peer.id, nonce, hello.nonce),
        )
      : null;
    if (this.#stopped || peer.nonce !== nonce) return;
    this.#run(() => this.#post(peer, { v: PROTOCOL_VERSION, t: 'hello-ack', nonce, echo: hello.nonce, proof }));
  }

  async #onHelloAck(peer: Peer, ack: MessageOf<'hello-ack'>): Promise<void> {
    const { hello, nonce } = peer;
    if (!hello || ack.nonce !== hello.nonce || ack.echo !== nonce) return;
    if (this.#link && (this.#link.peer === peer || !this.#paired)) return;
    if (this.#paired) {
      const parts = this.#proofParts(peer.id, this.#selfIdFor(peer), ack.nonce, nonce);
      const proven = ack.proof !== null && (await verifyProof(this.#peerSecret ?? '', parts, ack.proof));
      if (this.#stopped || peer.nonce !== nonce || this.#peers.get(peer.id) !== peer) return;
      if (!proven) return this.#run(() => this.#refuse(peer));
    }
    this.#run(() => this.#establish(peer, hello));
  }

  #establish(peer: Peer, hello: MessageOf<'hello'>): void {
    const host = this.#identity.role === 'host';
    if (hello.gameId !== this.#definition.gameId) {
      return this.#stop('version-mismatch', { code: 'game-mismatch', detail: hello.gameId });
    }
    if (hello.rulesetVersion !== this.#definition.rulesetVersion) {
      const detail = hello.rulesetVersion;
      return this.#stop('version-mismatch', { code: 'ruleset-version', detail });
    }
    // A guest never counts as paired before the host does.
    if (host ? hello.paired && !this.#paired : this.#paired && !hello.paired) {
      return this.#stop('failed', { code: 'desync' });
    }
    this.#dropLink();
    const now = performance.now();
    this.#link = {
      peer,
      id: host ? `${peer.nonce}_${hello.nonce}` : `${hello.nonce}_${peer.nonce}`,
      phase: this.#paired ? 'syncing' : 'negotiating',
      sendSeq: 0,
      receivedSeq: 0,
      outbox: [],
      lastAck: null,
      heardAt: now,
      pingAt: now - PING_MS,
      ready: false,
      peerReady: null,
      mine: null,
      theirs: null,
    };
    this.#hint = null;
    this.#changed = true;
    if (!this.#paired) {
      if (host) {
        this.#send('config', {
          matchId: this.#matchId ?? '',
          variant: this.#variant ?? '',
          hostSide: this.#sidePreference ?? 'random',
          clock: this.#clock?.control ?? null,
          commitment: this.#commitment ?? '',
          playerSecret: this.#identity.playerSecret,
        });
        if (this.#autoReady) this.#tryReady();
      }
      return;
    }
    if (host && !hello.paired) this.#sendStart(true);
    this.#sendSync();
  }

  #onError(peer: Peer, message: MessageOf<'error'>): void {
    const linked = this.#link?.peer === peer && message.link === this.#link.id;
    if (message.code === 'seat-taken') {
      const fromHost = peer.hello?.role === 'host';
      if (!this.#paired && fromHost) this.#stop('failed', { code: 'seat-taken' });
      return;
    }
    if (!linked) return;
    if (message.code === 'left') {
      this.#dropLink();
      this.#hint = { code: 'peer-left' };
    } else if (message.code === 'peer-misbehaving' || message.code === 'desync') {
      // The peer repairs or ends the match itself. This only explains what happens next.
      this.#hint = { code: 'desync' };
      this.#changed = true;
    }
  }

  #onAck(link: Link, ack: MessageOf<'ack'>): void {
    if (ack.seq > link.sendSeq) return this.#punish(link.peer, 1);
    const sent = link.outbox.find(({ message }) => message.seq === ack.seq);
    if (!sent) return;
    link.outbox.splice(0, link.outbox.indexOf(sent) + 1);
    if (sent.stateHash !== null && sent.stateHash !== ack.stateHash) this.#resync();
  }

  // --- Pairing -------------------------------------------------------------

  #tryReady(): void {
    const link = this.#link;
    if (link?.phase !== 'negotiating' || link.ready || !this.#game) return;
    const host = this.#identity.role === 'host';
    if (!host && link.receivedSeq === 0) return;
    link.ready = true;
    this.#changed = true;
    if (!host) {
      this.#send('ready', {
        matchId: this.#matchId ?? '',
        seed: this.#identity.seed,
        playerSecret: this.#identity.playerSecret,
        stateHash: this.#hash(),
      });
    } else if (link.peerReady) this.#pair(link, link.peerReady);
  }

  /** Host: both are ready, so fix the sides and begin. */
  #pair(link: Link, ready: MessageOf<'ready'>): void {
    this.#peerSecret = ready.playerSecret;
    this.#hostSide = agreedSide(this.#sidePreference, this.#identity.seed, ready.seed);
    this.#paired = true;
    link.phase = 'playing';
    this.#changed = true;
    this.#sendStart(false);
  }

  #sendStart(resume: boolean): void {
    this.#send('start', {
      matchId: this.#matchId ?? '',
      seed: this.#identity.seed,
      hostSide: this.#hostSide ?? 0,
      stateHash: this.#initialHash(),
      resume,
    });
  }

  #initialHash(): string {
    const game = this.#definition.create(this.#variant ?? '');
    const hash = game.stateHash();
    game.free?.();
    return hash;
  }

  async #checkStart(start: MessageOf<'start'>): Promise<boolean> {
    return (
      (await digest(start.seed)) === this.#commitment &&
      agreedSide(this.#sidePreference, start.seed, this.#identity.seed) === start.hostSide
    );
  }

  // --- Reliable messages: each returns false if the peer broke the protocol --

  #onReliable(link: Link, message: ReliableMessage, startChecked: boolean | null): boolean {
    const host = this.#identity.role === 'host';
    switch (message.t) {
      case 'config':
        return !host && link.phase === 'negotiating' && this.#onConfig(message);
      case 'ready':
        if (!host || link.phase !== 'negotiating' || link.peerReady) return false;
        if (message.matchId !== this.#matchId) return false;
        if (message.stateHash !== this.#hash()) {
          this.#stop('version-mismatch', { code: 'initial-state' });
          return true;
        }
        link.peerReady = message;
        if (link.ready) this.#pair(link, message);
        return true;
      case 'start':
        if (host || link.phase !== 'negotiating' || message.matchId !== this.#matchId) return false;
        return this.#onStart(link, message, startChecked === true);
      case 'sync':
        return link.phase === 'syncing' && link.mine === null && this.#onSync(link, message);
      case 'synced':
        if (link.phase !== 'syncing' || link.theirs !== null) return false;
        link.theirs = fingerprint(message);
        return this.#finishSync(link);
    }
    if (link.phase !== 'playing' || message.round !== this.#round) return false;
    switch (message.t) {
      case 'move':
        return this.#onMove(message);
      case 'offer':
        return this.#onOffer(message);
      case 'answer':
        return this.#onAnswer(message);
      case 'commit':
        return this.#onCommit(message);
      case 'resign':
        if (this.#outcome() !== ONGOING) return true;
        this.#peerResigned = true;
        this.#resigned = this.#resigning;
        this.#timedOut = this.#flagging;
        this.#afterMutation();
        return true;
      case 'flag':
        if (this.#outcome() !== ONGOING) return true;
        if (!this.#peerMayTimeOut() || message.ply !== this.#moves.length) return false;
        this.#peerTimedOut = true;
        this.#resigned = this.#resigning;
        this.#emptyPeerClock();
        this.#afterMutation();
        return true;
      case 'result':
        return this.#onResult(message);
    }
  }

  #peerMayTimeOut(): boolean {
    return this.#clock !== null && this.#game?.player === 1 - this.#side();
  }

  #emptyPeerClock(): void {
    this.#clock?.pause(performance.now());
    this.#clock?.adjust((1 - this.#side()) as Side, 0);
  }

  #onConfig(config: MessageOf<'config'>): boolean {
    this.#matchId = config.matchId;
    this.#variant = config.variant;
    this.#sidePreference = config.hostSide;
    this.#commitment = config.commitment;
    this.#peerSecret = config.playerSecret;
    try {
      const replay = this.#replay([]);
      if (replay) this.#adopt(replay);
      this.#clock = config.clock && new GameClock(config.clock, this.#line());
    } catch {
      this.#matchId = this.#variant = null;
      this.#stop('version-mismatch', { code: 'unknown-variant', detail: config.variant });
      return true;
    }
    if (this.#autoReady) this.#tryReady();
    return true;
  }

  #onStart(link: Link, start: MessageOf<'start'>, checked: boolean): boolean {
    if (!checked) {
      this.#stop('failed', { code: 'side-not-agreed' });
      return true;
    }
    if (start.stateHash !== this.#hash()) {
      this.#stop('version-mismatch', { code: 'initial-state' });
      return true;
    }
    this.#hostSide = start.hostSide;
    this.#paired = true;
    this.#changed = true;
    link.phase = start.resume ? 'syncing' : 'playing';
    if (start.resume) this.#sendSync();
    return true;
  }

  #sendSync(): void {
    this.#send('sync', {
      ...this.#ids(),
      undos: this.#undos,
      moves: [...this.#moves],
      lefts: [...(this.#clock?.lefts ?? [])],
      left: this.#clock?.left(performance.now())[this.#side()] ?? null,
      resigned: this.#resigned || this.#resigning,
      timedOut: this.#timedOut || this.#flagging,
      drawn: this.#drawn,
      stateHash: this.#hash(),
    });
  }

  /**
   * Both players work out the same merged state from the two move lists. Each step
   * needs proof on my side: moves are replayed and must be the peer's own, and an
   * undo, a draw or a rematch must be one that I accepted.
   */
  #onSync(link: Link, sync: MessageOf<'sync'>): boolean {
    if (sync.matchId !== this.#matchId || !this.#merge(sync)) {
      this.#sendError(link.peer, 'desync');
      this.#stop('failed', { code: 'desync' });
      return true;
    }
    this.#offer = null;
    this.#consent = null;
    this.#resigning = this.#flagging = false;
    this.#changed = true;
    const state = {
      round: this.#round,
      undos: this.#undos,
      ply: this.#moves.length,
      stateHash: this.#hash(),
      outcome: this.#outcome(),
    };
    link.mine = fingerprint(state);
    this.#send('synced', state);
    return this.#finishSync(link);
  }

  #merge(sync: MessageOf<'sync'>): boolean {
    this.#resigned ||= this.#resigning;
    this.#timedOut ||= this.#flagging;
    if (sync.lefts.length !== (this.#clock ? sync.moves.length : 0)) return false;
    if ((sync.left === null) !== (this.#clock === null)) return false;
    // The peer is one accepted step behind and will catch up from my list.
    if (sync.round + 1 === this.#round) return true;
    if (sync.round === this.#round + 1 && this.#consent?.kind === 'rematch') this.#newRound();
    if (sync.round !== this.#round) return false;

    if (sync.undos + 1 === this.#undos) return true;
    if (sync.undos === this.#undos + 1 && this.#consent?.kind === 'undo') {
      this.#settle('undo', this.#consent.toPly);
    }
    if (sync.undos !== this.#undos) return false;

    const { moves } = sync;
    const shared = Math.min(moves.length, this.#moves.length);
    for (let i = 0; i < shared; i++) if (moves[i] !== this.#moves[i]) return false;
    if (moves.length > this.#moves.length) {
      const replay = this.#replay(moves);
      if (!replay) return false;
      const forged = replay.movers.slice(shared).some((mover) => mover === this.#side());
      if (forged || replay.game.stateHash() !== sync.stateHash) {
        replay.game.free?.();
        return false;
      }
      this.#adopt(replay);
      this.#adoptTimes(sync.lefts);
    } else if (moves.length === this.#moves.length && sync.stateHash !== this.#hash()) return false;

    if (sync.drawn && !this.#drawn && this.#consent?.kind !== 'draw') return false;
    this.#drawn ||= sync.drawn;
    this.#peerResigned ||= sync.resigned;
    if (sync.timedOut && !this.#peerTimedOut) {
      if (this.#naturalOutcome() !== ONGOING || !this.#peerMayTimeOut()) return false;
      this.#peerTimedOut = true;
    }
    // If the peer still lacks my last move, its clock has not started yet.
    if (sync.left !== null && moves.length === this.#moves.length) {
      this.#clock?.adjust((1 - this.#side()) as Side, sync.left);
    }
    return true;
  }

  /** Enters the peer's moves that were lost with the last link. */
  #adoptTimes(lefts: readonly number[]): void {
    const clock = this.#clock;
    for (let ply = clock?.lefts.length ?? 0; ply < this.#moves.length; ply++) {
      const over = ply + 1 === this.#moves.length && this.#naturalOutcome() !== ONGOING;
      clock?.act(performance.now(), this.#line(ply + 1).next, over, lefts[ply]);
    }
  }

  #finishSync(link: Link): boolean {
    if (link.mine === null || link.theirs === null) return true;
    if (link.mine === link.theirs) link.phase = 'playing';
    else this.#stop('failed', { code: 'desync' });
    this.#changed = true;
    return true;
  }

  #onMove(move: MessageOf<'move'>): boolean {
    const ply = this.#moves.length;
    if ((move.left === null) !== (this.#clock === null)) return false;
    if (
      move.matchId !== this.#matchId ||
      this.#outcome() !== ONGOING ||
      this.#game?.player === this.#side() ||
      move.ply !== ply ||
      move.prevHash !== this.#hash() ||
      !this.#applyMove(move.code, move.left ?? undefined)
    ) {
      return false;
    }
    if (move.stateHash !== this.#hash()) {
      this.#truncate(ply);
      return false;
    }
    if (this.#offer?.from === 'me') this.#offer = null;
    this.#afterMutation();
    return true;
  }

  #onOffer({ id, kind, ply, toPly }: MessageOf<'offer'>): boolean {
    if ((kind === 'undo') !== (toPly !== null)) return false;
    const over = this.#outcome() !== ONGOING;
    if (kind === 'rematch' && !over) return false;
    if (kind !== 'rematch') {
      // The offer crossed my last move, my resignation or the end of the game.
      if (over || this.#resigning || this.#flagging || this.#movers.lastIndexOf(this.#side()) >= ply) return true;
      if (ply !== this.#moves.length || (toPly !== null && !this.#undoable(toPly))) return false;
    }
    const mine = this.#offer;
    if (mine?.from === 'peer') return false;
    // When two offers cross, the host's one stands. Both sides know this happened.
    if (mine && this.#identity.role === 'host') return true;
    this.#offer = { id, kind, from: 'peer', ply, toPly, accepted: false };
    this.#changed = true;
    if (mine?.kind === kind && kind !== 'undo') this.#respond(this.#offer, true);
    return true;
  }

  #onAnswer({ id, accept }: MessageOf<'answer'>): boolean {
    const offer = this.#offer?.from === 'me' && this.#offer.id === id ? this.#offer : null;
    const round = this.#round;
    if (offer && accept) this.#settle(offer.kind, offer.toPly);
    else if (offer) {
      this.#offer = null;
      this.#declined = offer.kind;
      this.#changed = true;
    }
    if (accept) {
      this.#send('commit', {
        round,
        id,
        applied: offer !== null,
        ply: this.#moves.length,
        stateHash: this.#hash(),
      });
      if (offer) this.#afterMutation();
    }
    return true;
  }

  #onCommit(commit: MessageOf<'commit'>): boolean {
    const offer = this.#offer?.accepted && this.#offer.id === commit.id ? this.#offer : null;
    if (!commit.applied) {
      if (offer) {
        this.#offer = null;
        this.#consent = null;
        this.#changed = true;
      }
      return true;
    }
    if (!offer) return false;
    this.#settle(offer.kind, offer.toPly);
    if (commit.ply !== this.#moves.length || commit.stateHash !== this.#hash()) return false;
    this.#afterMutation();
    return true;
  }

  #onResult(result: MessageOf<'result'>): boolean {
    if ((this.#resigning || this.#flagging) && this.#outcome() === ONGOING) {
      this.#resigned = this.#resigning;
      this.#timedOut = this.#flagging;
      this.#afterMutation();
    }
    return (
      result.matchId === this.#matchId &&
      result.outcome === this.#outcome() &&
      result.ply === this.#moves.length &&
      result.stateHash === this.#hash()
    );
  }
}

const freshClock = (control: TimeControl): SessionSnapshot['clock'] => ({
  ...new GameClock(control).save(0),
});

function blank(role: Role, game: GameDefinition): SessionSnapshot {
  return {
    format: 2,
    role,
    gameId: game.gameId,
    rulesetVersion: game.rulesetVersion,
    seed: randomToken(16),
    playerSecret: randomToken(32),
    matchId: null,
    variant: null,
    sidePreference: null,
    commitment: null,
    peerSecret: null,
    hostSide: null,
    paired: false,
    round: 0,
    undos: 0,
    moves: [],
    clock: null,
    resigned: false,
    resigning: false,
    peerResigned: false,
    timedOut: false,
    flagging: false,
    peerTimedOut: false,
    drawn: false,
    consent: null,
  };
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * A random side mixes one bit of both seeds. The host is bound to its seed by a hash
 * before it sees the guest's, so neither player can steer the result.
 */
function agreedSide(preference: SidePreference | null, host: string, guest: string): Side {
  if (preference === 0 || preference === 1) return preference;
  return ((ALPHABET.indexOf(host.charAt(0)) ^ ALPHABET.indexOf(guest.charAt(0))) & 1) as Side;
}

function fingerprint(s: Body<'synced'>): string {
  return [s.round, s.undos, s.ply, s.stateHash, s.outcome].join('|');
}

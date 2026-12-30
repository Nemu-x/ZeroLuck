import { parseControl } from '@zeroluck/clock';
import { Engine } from '@zeroluck/engine';
import { MatchSession, type MatchState, type Transport } from '@zeroluck/network';
import { type GameRecord, type GameResult, type Room, type RoomStore, versioned } from '@zeroluck/storage';
import type { GameEvent, TableInput, TableState } from '../play/controller';
import type { Game } from '../play/definition';
import { EMPTY_HAND, freshHand, type Hand, putBack, tap } from '../play/hand';
import { parseOutcome, Timeline } from '../play/timeline';

export interface OnlineDeps {
  readonly rooms: Pick<RoomStore, 'save' | 'remove'>;
  /** Puts a finished round into the game history. */
  readonly archive: (record: GameRecord) => Promise<void>;
  readonly newId: () => string;
  readonly onEvent?: (event: GameEvent) => void;
  readonly now?: () => number;
}

export interface OnlineState {
  readonly match: MatchState;
  /** Null until both players are there. */
  readonly table: TableState | null;
}

/** Transport failures can be tried again. Every other failure ends the match. */
const RETRYABLE = new Set(['signaling-unavailable', 'transport-error', 'peer-unreachable', 'wrong-secret']);

export const isOver = ({ status, reason }: MatchState): boolean =>
  status === 'version-mismatch' || (status === 'failed' && !RETRYABLE.has(reason?.code ?? ''));

/** One online match on this device: saves it, replays it and turns presses into moves. */
export class OnlineGame implements TableInput {
  readonly #game: Game;
  readonly #session: MatchSession<Engine>;
  readonly #deps: OnlineDeps;
  readonly #listeners = new Set<() => void>();
  readonly #unsubscribe: () => void;
  #room: Room;
  #timeline: Timeline | null = null;
  #hand: Hand = EMPTY_HAND;
  #retrying = false;
  #stopped = false;
  #state: OnlineState;

  private constructor(game: Game, room: Room, session: MatchSession<Engine>, deps: OnlineDeps) {
    this.#game = game;
    this.#room = room;
    this.#session = session;
    this.#deps = deps;
    this.#state = { match: session.getState(), table: null };
    this.#follow(false);
    this.#unsubscribe = session.subscribe(() => this.#follow(true));
  }

  /** Throws if the saved session cannot be used. */
  static open(game: Game, room: Room, transport: Transport, deps: OnlineDeps): OnlineGame {
    const options = {
      transport,
      game: {
        gameId: game.id,
        rulesetVersion: game.ruleset,
        create(variant: string) {
          if (!game.variants.includes(variant)) throw new Error('unknown variant');
          return new Engine(game.id, variant);
        },
      },
    };
    const session = room.session
      ? MatchSession.restore(options, room.session)
      : room.hosting
        ? MatchSession.host({ ...options, ...room.hosting, clock: parseControl(room.hosting.clock) })
        : MatchSession.join(options);
    return new OnlineGame(game, room, session, deps);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  readonly getState = (): OnlineState => this.#state;

  readonly start = (): Promise<void> => this.#session.start();

  /** Tells the other player and lets go of the room. The saved match can be opened again. */
  readonly stop = async (): Promise<void> => {
    this.#stopped = true;
    this.#unsubscribe();
    this.#listeners.clear();
    await this.#session.dispose();
  };

  /** Enters the room again, for example after the network was gone. */
  readonly retry = async (): Promise<void> => {
    if (this.#retrying) return;
    this.#retrying = true;
    await this.#session.reconnect();
    this.#retrying = false;
  };

  readonly press = (point: number, aim = false): void => {
    if (!this.#timeline || !this.#state.table?.canAct) return;
    const action = tap(this.#game, this.#timeline.current, this.#hand, point, aim);
    if (action.type === 'play') {
      this.act(action.code);
      return;
    }
    this.#hand = action.hand;
    if (action.type === 'refuse') this.#deps.onEvent?.('refused');
    this.#emit();
  };

  readonly drop = (): void => {
    if (!this.#timeline || !this.#state.table?.canAct) return;
    const hand = putBack(this.#game, this.#timeline.current, this.#hand);
    if (hand === this.#hand) return;
    this.#hand = hand;
    this.#emit();
  };

  readonly act = (code: number): void => {
    if (this.#state.table?.canAct) this.#session.play(code);
  };

  /** Saves how much time is left. Call when the page may be about to go. */
  readonly keep = (): void => {
    if (this.#stopped || !this.#room.session) return;
    this.#room = { ...this.#room, session: this.#session.export() };
    this.#deps.rooms.save(this.#room);
  };

  readonly resign = (): boolean => this.#session.resign();
  readonly offerDraw = (): boolean => this.#session.offerDraw();
  readonly requestUndo = (): boolean => this.#session.requestUndo();
  readonly answer = (accept: boolean): boolean => this.#session.answer(accept);
  /** Agrees if the other player has already asked. */
  readonly rematch = (): boolean => this.#session.answer(true) || this.#session.offerRematch();

  /** Runs inside every session change, before any message leaves. */
  #follow(live: boolean): void {
    const match = this.#session.getState();
    const { variant, side } = match;
    if (side === null || variant === null) {
      this.#saveUnpaired(match);
      this.#emit();
      return;
    }
    const now = (this.#deps.now ?? Date.now)();
    if (!this.#room.game || this.#room.round !== match.round) {
      this.#timeline = null;
      this.#room = {
        ...this.#room,
        round: match.round,
        archived: false,
        updatedAt: now,
        game: versioned({
          id: this.#deps.newId(),
          game: this.#game.id,
          rules: this.#game.ruleset,
          variant,
          seats: side === 0 ? [{ kind: 'human' }, { kind: 'remote' }] : [{ kind: 'remote' }, { kind: 'human' }],
          moves: [],
          result: null,
          startedAt: now,
          updatedAt: now,
        }),
      };
    }
    let game = this.#room.game as GameRecord;
    const known = this.#timeline?.plies.length ?? 0;
    const grown = this.#replay(variant, match.moves);
    if (match.myTurn && !this.#state.match.myTurn) this.#hand = this.#fresh();
    const result = resultOf(match);
    const ended = result !== null && game.result === null;
    const moved = game.moves.length !== match.moves.length || game.moves.some((m, i) => m !== match.moves[i]);
    if (moved || ended) game = { ...game, moves: [...match.moves], result, updatedAt: now };
    if (match.clock) {
      const { control, lefts, left } = match.clock;
      game = versioned({ ...game, clock: { control, lefts, left } });
    }
    this.#room = { ...this.#room, game, updatedAt: game.updatedAt, session: this.#session.export() };
    this.#deps.rooms.save(this.#room);
    if (result && !this.#room.archived) void this.#archive(game);
    if (live) this.#announce(grown && match.moves.length > known, ended ? result : null);
    this.#emit();
  }

  /** Brings the timeline to the match. False if moves were taken back. */
  #replay(variant: string, moves: readonly number[]): boolean {
    const plies = this.#timeline?.plies;
    if (plies && plies.length === moves.length && plies.every((p, i) => p.code === moves[i])) return true;
    const grown = plies !== undefined && plies.length <= moves.length && plies.every((p, i) => p.code === moves[i]);
    if (grown) for (const code of moves.slice(plies.length)) this.#timeline?.play(code);
    else this.#timeline = Timeline.replay(this.#game, variant, moves);
    this.#hand = this.#fresh();
    return grown;
  }

  #fresh(): Hand {
    return this.#timeline ? freshHand(this.#game, this.#timeline.current) : EMPTY_HAND;
  }

  #announce(moved: boolean, result: GameResult | null): void {
    if (moved && this.#timeline) this.#deps.onEvent?.(this.#game.sound(this.#timeline.current));
    if (!result) return;
    const { side } = this.#session.getState();
    this.#deps.onEvent?.(result.winner === null ? 'drawn' : result.winner === side ? 'won' : 'lost');
  }

  #saveUnpaired(match: MatchState): void {
    if (match.role === 'guest') {
      // A guest has nothing worth keeping before the host has shown the game, or if refused.
      if (match.matchId === null) return;
      if (isOver(match)) return this.#deps.rooms.remove(this.#room.roomId);
    }
    this.#room = { ...this.#room, session: this.#session.export() };
    this.#deps.rooms.save(this.#room);
  }

  async #archive(record: GameRecord): Promise<void> {
    this.#room = { ...this.#room, archived: true };
    await this.#deps.archive(record);
    // A rematch may have begun in the meantime. Its own save already covers it.
    if (!this.#stopped && this.#room.game?.id === record.id) this.#deps.rooms.save(this.#room);
  }

  #emit(): void {
    const match = this.#session.getState();
    const timeline = this.#timeline;
    const record = this.#room.game;
    if (!match.myTurn) this.#hand = EMPTY_HAND;
    this.#state = {
      match,
      table: timeline &&
        record && {
          record,
          plies: timeline.plies,
          positions: timeline.positions,
          hand: this.#hand,
          canAct: match.myTurn,
          clock: match.clock,
        },
    };
    for (const listener of this.#listeners) listener();
  }
}

function resultOf({ outcome }: MatchState): GameResult | null {
  const result = parseOutcome(outcome);
  return result?.reason === 'resignation' ? { ...result, reason: 'resign' } : result;
}

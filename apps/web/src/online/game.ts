import { Engine } from '@zeroluck/engine';
import { type GameDefinition, MatchSession, type MatchState, type Transport } from '@zeroluck/network';
import type { GameRecord, GameResult, Room, RoomStore } from '@zeroluck/storage';
import type { GameEvent } from '../morris/controller';
import { type Notice, tap } from '../morris/input';
import { parseOutcome, Timeline } from '../morris/timeline';
import type { TableState } from '../ui/table';

type Variant = GameRecord['variant'];
const isVariant = (x: string): x is Variant => x === 'standard' || x === 'no-flying';

export const morris: GameDefinition<Engine> = {
  gameId: 'morris',
  rulesetVersion: '1.0',
  create(variant) {
    if (!isVariant(variant)) throw new Error('unknown variant');
    return new Engine('morris', variant);
  },
};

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
export class OnlineGame {
  readonly #session: MatchSession<Engine>;
  readonly #deps: OnlineDeps;
  readonly #listeners = new Set<() => void>();
  readonly #unsubscribe: () => void;
  #room: Room;
  #timeline: Timeline | null = null;
  #selected: number | null = null;
  #notice: Notice | null = null;
  #retrying = false;
  #stopped = false;
  #state: OnlineState;

  private constructor(room: Room, session: MatchSession<Engine>, deps: OnlineDeps) {
    this.#room = room;
    this.#session = session;
    this.#deps = deps;
    this.#state = { match: session.getState(), table: null };
    this.#follow(false);
    this.#unsubscribe = session.subscribe(() => this.#follow(true));
  }

  /** Throws if the saved session cannot be used. */
  static open(room: Room, transport: Transport, deps: OnlineDeps): OnlineGame {
    const options = { transport, game: morris };
    const session = room.session
      ? MatchSession.restore(options, room.session)
      : room.hosting
        ? MatchSession.host({ ...options, ...room.hosting })
        : MatchSession.join(options);
    return new OnlineGame(room, session, deps);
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

  readonly press = (point: number): void => {
    const { match, table } = this.#state;
    if (!this.#timeline || !table?.canAct || !match.myTurn) return;
    const action = tap(this.#timeline.current, this.#selected, point);
    this.#notice = null;
    if (action.type === 'play') {
      this.#session.play(action.code);
      return;
    }
    if (action.type === 'select') this.#selected = action.point;
    else {
      this.#notice = action.why;
      this.#deps.onEvent?.('refused');
    }
    this.#emit();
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
    if (side === null || variant === null || !isVariant(variant)) {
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
        game: {
          v: 1,
          id: this.#deps.newId(),
          game: 'morris',
          rules: '1.0',
          variant,
          seats: side === 0 ? [{ kind: 'human' }, { kind: 'remote' }] : [{ kind: 'remote' }, { kind: 'human' }],
          moves: [],
          result: null,
          startedAt: now,
          updatedAt: now,
        },
      };
    }
    let game = this.#room.game as GameRecord;
    const known = this.#timeline?.plies.length ?? 0;
    const grown = this.#replay(variant, match.moves);
    const result = resultOf(match);
    const ended = result !== null && game.result === null;
    const moved = game.moves.length !== match.moves.length || game.moves.some((m, i) => m !== match.moves[i]);
    if (moved || ended) game = { ...game, moves: [...match.moves], result, updatedAt: now };
    this.#room = { ...this.#room, game, updatedAt: game.updatedAt, session: this.#session.export() };
    this.#deps.rooms.save(this.#room);
    if (result && !this.#room.archived) void this.#archive(game);
    if (live) this.#announce(grown && match.moves.length > known, ended ? result : null);
    this.#emit();
  }

  /** Brings the timeline to the match. False if moves were taken back. */
  #replay(variant: Variant, moves: readonly number[]): boolean {
    const plies = this.#timeline?.plies;
    if (plies && plies.length === moves.length && plies.every((p, i) => p.code === moves[i])) return true;
    this.#selected = null;
    this.#notice = null;
    const grown = plies !== undefined && plies.length <= moves.length && plies.every((p, i) => p.code === moves[i]);
    if (grown) for (const code of moves.slice(plies.length)) this.#timeline?.play(code);
    else this.#timeline = Timeline.replay(variant, moves);
    return grown;
  }

  #announce(moved: boolean, result: GameResult | null): void {
    const current = this.#timeline?.current;
    if (moved && current?.view.capturing) this.#deps.onEvent?.('mill');
    else if (moved && current?.lastMove) this.#deps.onEvent?.(current.lastMove.type);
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
    if (!match.myTurn) this.#selected = null;
    this.#state = {
      match,
      table: timeline &&
        record && {
          record,
          plies: timeline.plies,
          positions: timeline.positions,
          selected: this.#selected,
          notice: this.#notice,
          canAct: match.myTurn,
        },
    };
    for (const listener of this.#listeners) listener();
  }
}

function resultOf({ outcome }: MatchState): GameResult | null {
  const result = parseOutcome(outcome);
  return result?.reason === 'resignation' ? { ...result, reason: 'resign' } : result;
}

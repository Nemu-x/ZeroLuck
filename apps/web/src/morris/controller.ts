import type { GameRecord, Seat } from '@zeroluck/storage';
import { type Notice, tap } from './input';
import { rebuild, type Timeline } from './timeline';

export interface Thinker {
  think(game: string, state: Uint8Array, level: 1 | 2 | 3 | 4 | 5): Promise<number>;
  cancel(): void;
  dispose(): void;
}

export type GameEvent = 'place' | 'slide' | 'mill' | 'capture' | 'won' | 'lost' | 'drawn' | 'refused';

export interface GameDeps {
  readonly thinker: Thinker;
  readonly save: (record: GameRecord) => void;
  readonly onEvent?: (event: GameEvent) => void;
  readonly now?: () => number;
  /** Shortest time a computer move takes, so that it can be followed. */
  readonly pace?: number;
}

export interface GameState {
  readonly record: GameRecord;
  readonly plies: Timeline['plies'];
  readonly positions: Timeline['positions'];
  readonly selected: number | null;
  readonly notice: Notice | null;
  /** The person at this device may act now. */
  readonly canAct: boolean;
  readonly thinking: boolean;
  readonly computerFailed: boolean;
}

/** One game on this device. Knows nothing about React or the DOM. */
export class GameController {
  readonly #timeline: Timeline;
  readonly #deps: GameDeps;
  readonly #listeners = new Set<() => void>();
  #record: GameRecord;
  #selected: number | null = null;
  #notice: Notice | null = null;
  #thinking = false;
  #failed = false;
  /** Grows with every change, so an answer to an old question is recognisable. */
  #epoch = 0;
  #state: GameState;

  constructor(record: GameRecord, timeline: Timeline, deps: GameDeps) {
    this.#record = record;
    this.#timeline = timeline;
    this.#deps = deps;
    this.#state = this.#snapshot();
  }

  /** Null when the record does not describe a legal game. */
  static open(record: GameRecord, deps: GameDeps): GameController | null {
    const timeline = rebuild(record);
    return timeline && new GameController(record, timeline, deps);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  readonly getState = (): GameState => this.#state;

  /** Lets the computer move if it is its turn. Call when the game is shown. */
  readonly start = (): void => {
    this.#failed = false;
    this.#askComputer();
    this.#emit();
  };

  /** Call when the game is left. `start` resumes it. */
  readonly stop = (): void => {
    this.#epoch++;
    this.#thinking = false;
    this.#deps.thinker.dispose();
    this.#emit();
  };

  readonly press = (point: number): void => {
    if (!this.#canAct()) return;
    const action = tap(this.#timeline.current, this.#selected, point);
    this.#notice = null;
    if (action.type === 'play') {
      this.#play(action.code);
      return;
    }
    if (action.type === 'select') this.#selected = action.point;
    else {
      this.#notice = action.why;
      this.#deps.onEvent?.('refused');
    }
    this.#emit();
  };

  readonly resign = (): void => {
    if (this.#record.result) return;
    const person = this.#record.seats.findIndex((s) => s.kind === 'human');
    const shared = this.#record.seats.every((s) => s.kind === 'human');
    const loser = shared ? this.#timeline.current.player : person;
    this.#deps.thinker.cancel();
    this.#thinking = false;
    this.#finish({ winner: loser === 0 ? 1 : 0, reason: 'resign' });
    this.#emit();
  };

  #seat(): Seat {
    return this.#record.seats[this.#timeline.current.player];
  }

  #canAct(): boolean {
    return !this.#record.result && this.#seat().kind === 'human';
  }

  #play(code: number): boolean {
    if (!this.#timeline.play(code)) return false;
    this.#epoch++;
    this.#selected = null;
    this.#notice = null;
    const { result, view, lastMove } = this.#timeline.current;
    this.#record = {
      ...this.#record,
      moves: [...this.#record.moves, code],
      updatedAt: this.#now(),
    };
    if (view.capturing) this.#deps.onEvent?.('mill');
    else if (lastMove) this.#deps.onEvent?.(lastMove.type);
    if (result) this.#finish(result);
    else {
      this.#deps.save(this.#record);
      this.#askComputer();
    }
    this.#emit();
    return true;
  }

  #finish(result: NonNullable<GameRecord['result']>): void {
    this.#epoch++;
    this.#selected = null;
    this.#notice = null;
    this.#failed = false;
    this.#record = { ...this.#record, result, updatedAt: this.#now() };
    this.#deps.save(this.#record);
    const winner = result.winner === null ? null : this.#record.seats[result.winner];
    this.#deps.onEvent?.(!winner ? 'drawn' : winner.kind === 'human' ? 'won' : 'lost');
  }

  #askComputer(): void {
    const seat = this.#seat();
    if (this.#record.result || seat.kind !== 'computer') return;
    const epoch = ++this.#epoch;
    this.#thinking = true;
    const pause = new Promise((done) => setTimeout(done, this.#deps.pace ?? 0));
    const answer = this.#deps.thinker.think('morris', this.#timeline.serialize(), seat.level);
    Promise.all([answer, pause]).then(
      ([code]) => {
        if (epoch !== this.#epoch) return;
        this.#thinking = false;
        if (!this.#play(code)) this.#fail();
      },
      () => {
        if (epoch === this.#epoch) this.#fail();
      },
    );
  }

  #fail(): void {
    this.#thinking = false;
    this.#failed = true;
    this.#emit();
  }

  #now(): number {
    return (this.#deps.now ?? Date.now)();
  }

  #snapshot(): GameState {
    return {
      record: this.#record,
      plies: this.#timeline.plies,
      positions: this.#timeline.positions,
      selected: this.#selected,
      notice: this.#notice,
      canAct: this.#canAct(),
      thinking: this.#thinking,
      computerFailed: this.#failed,
    };
  }

  #emit(): void {
    this.#state = this.#snapshot();
    for (const listener of this.#listeners) listener();
  }
}

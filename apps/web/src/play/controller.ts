import { budgetOf } from '@zeroluck/ai-worker';
import { type ClockView, GameClock } from '@zeroluck/clock';
import { type GameRecord, type Seat, versioned } from '@zeroluck/storage';
import { handFor } from './analysis';
import type { Game, Sound } from './definition';
import { EMPTY_HAND, freshHand, type Hand, putBack, tap } from './hand';
import { beforeTurn, rebuild, type Timeline } from './timeline';

export interface Thinker {
  think(game: string, state: Uint8Array, level: 1 | 2 | 3 | 4 | 5, timeScale?: number): Promise<number>;
  cancel(): void;
  dispose(): void;
}

export type GameEvent = Sound | 'won' | 'lost' | 'drawn' | 'refused';

/** What every table shows, whoever the players are. */
export interface TableState {
  readonly record: GameRecord;
  readonly plies: Timeline['plies'];
  readonly positions: Timeline['positions'];
  readonly hand: Hand;
  /** The person at this device may act now. */
  readonly canAct: boolean;
  /** Null without a time control. */
  readonly clock: ClockView | null;
}

/** How a table is played, on this device or online. */
export interface TableInput {
  /** With `aim`, a single press only proposes a move. */
  readonly press: (point: number, aim?: boolean) => void;
  /** Puts back what is in the hand. */
  readonly drop: () => void;
  /** Plays a legal move directly: a confirmed one, or one without a place on the board. */
  readonly act: (code: number) => void;
}

export interface GameDeps {
  readonly thinker: Thinker;
  readonly save: (record: GameRecord) => void;
  readonly onEvent?: (event: GameEvent) => void;
  readonly now?: () => number;
  /** Milliseconds that only ever grow. Clocks go by them, not by the time of day. */
  readonly ticks?: () => number;
  /** Shortest time a computer move takes, so that it can be followed. */
  readonly pace?: number;
  /** Multiplies the thinking time of the computer, to save battery. Asked before every move. */
  readonly thrift?: () => number;
}

/** A page that crashes gives back no more thinking time than this. */
const AUTOSAVE_MS = 10_000;
const STEP_PACE_MS = 250;
/** Who gives advice: good enough for a beginner and quick to answer. */
const ADVISER = 4;

export interface GameState extends TableState {
  readonly thinking: boolean;
  readonly computerFailed: boolean;
  /** Stopped by the person until they go on. */
  readonly paused: boolean;
  /** The engine looks for a move to suggest to the person. */
  readonly advising: boolean;
  /** The suggested move, until the person does something. */
  readonly advice: number | null;
  /** There is a turn that can be taken back now. */
  readonly canTakeBack: boolean;
}

/** One game on this device. Knows nothing about React or the DOM. */
export class GameController implements TableInput {
  readonly game: Game;
  readonly #timeline: Timeline;
  readonly #deps: GameDeps;
  readonly #listeners = new Set<() => void>();
  #record: GameRecord;
  #hand: Hand;
  #thinking = false;
  #failed = false;
  #advising = false;
  #advice: number | null = null;
  readonly #clock: GameClock | null;
  #alarm: ReturnType<typeof setTimeout> | undefined;
  /** The table is on the page. */
  #open = false;
  /** The page is out of sight. */
  #hidden = false;
  #paused = false;
  #discarded = false;
  /** Plays one move although the game is paused. */
  #stepping = false;
  #pace: number;
  /** Grows with every change, so an answer to an old question is recognisable. */
  #epoch = 0;
  #state: GameState;

  constructor(game: Game, record: GameRecord, timeline: Timeline, deps: GameDeps) {
    this.game = game;
    this.#record = record;
    this.#timeline = timeline;
    this.#deps = deps;
    this.#pace = deps.pace ?? 0;
    this.#hand = freshHand(game, timeline.current);
    const { clock } = record;
    const line = { movers: timeline.plies.map((ply) => ply.player), next: timeline.current.player };
    this.#clock = clock ? new GameClock(clock.control, line, clock) : null;
    this.#state = this.#snapshot();
  }

  /** Null when the record does not describe a legal game. */
  static open(game: Game, record: GameRecord, deps: GameDeps): GameController | null {
    const timeline = rebuild(game, record);
    return timeline && new GameController(game, record, timeline, deps);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  readonly getState = (): GameState => this.#state;

  /** Two computers play and the person watches. */
  get watched(): boolean {
    return this.#record.seats.every((s) => s.kind === 'computer');
  }

  /** Lets the computer move if it is its turn, and time pass. Call when the game is shown. */
  readonly start = (): void => {
    this.#failed = false;
    this.#open = true;
    this.#wake();
  };

  /** Call when the game is left. `start` resumes it, with the clocks as they were. */
  readonly stop = (): void => {
    this.#open = false;
    this.#rest();
  };

  readonly pause = (): void => {
    if (this.#record.result) return;
    this.#paused = true;
    this.#rest();
  };

  readonly resume = (): void => {
    this.#paused = false;
    this.#wake();
  };

  /** Lets the computer make one move and pauses. */
  readonly step = (): void => {
    if (this.#record.result) return;
    this.#paused = this.#stepping = true;
    if (!this.#thinking) this.#wake();
    else this.#emit();
  };

  /** Shortest time of the next computer moves. */
  readonly setPace = (pace: number): void => {
    this.#pace = pace;
  };

  /**
   * Tell it whether the page can be seen. A game with a clock, and one that is only
   * watched, stand still while it cannot.
   */
  readonly setHidden = (hidden: boolean): void => {
    if (hidden === this.#hidden || !(this.#clock || this.watched)) return;
    this.#hidden = hidden;
    if (hidden) this.#rest();
    else this.#wake();
  };

  /** Saves how much time is left. */
  readonly keep = (): void => {
    if (!this.#clock || this.#discarded || this.#record.result) return;
    this.#record = this.#timed(this.#record);
    this.#deps.save(this.#record);
  };

  /** Leaves for good: nothing is saved after this. */
  readonly discard = (): void => {
    this.#discarded = true;
    this.stop();
  };

  readonly press = (point: number, aim = false): void => {
    if (!this.#canAct()) return;
    this.#dropAdvice();
    const action = tap(this.game, this.#timeline.current, this.#hand, point, aim);
    if (action.type === 'play') {
      this.#play(action.code);
      return;
    }
    this.#hand = action.hand;
    if (action.type === 'refuse') this.#deps.onEvent?.('refused');
    this.#emit();
  };

  readonly drop = (): void => {
    if (!this.#canAct()) return;
    const hand = putBack(this.game, this.#timeline.current, this.#hand);
    if (hand === this.#hand && this.#advice === null) return;
    this.#advice = null;
    this.#hand = hand;
    this.#emit();
  };

  /** Asks the engine for a good move. The person still makes it. */
  readonly suggest = (): void => {
    if (!this.#canAct() || this.#advising || this.#advice !== null) return;
    const epoch = ++this.#epoch;
    this.#advising = true;
    this.#emit();
    const scale = this.#deps.thrift?.() ?? 1;
    this.#deps.thinker.think(this.game.id, this.#timeline.serialize(), ADVISER, scale).then(
      (code) => {
        if (epoch !== this.#epoch) return;
        this.#advising = false;
        this.#advice = code;
        this.#hand = handFor(this.game, this.#timeline.current, code);
        this.#record = { ...this.#record, helped: true, updatedAt: this.#now() };
        this.#deps.save(this.#record);
        this.#emit();
      },
      () => {
        if (epoch !== this.#epoch) return;
        this.#advising = false;
        this.#emit();
      },
    );
  };

  #dropAdvice(): void {
    this.#advice = null;
    if (!this.#advising) return;
    this.#epoch++;
    this.#advising = false;
    this.#deps.thinker.cancel();
  }

  readonly act = (code: number): void => {
    if (this.#canAct()) this.#play(code);
  };

  /**
   * Takes back the latest turn, or against the computer the latest one of the person
   * and whatever the computer has done since. The clocks go back too.
   */
  readonly takeBack = (): void => {
    const ply = this.#lastTurn();
    if (ply === null || this.#timeIsUp()) return;
    this.#dropAdvice();
    this.#epoch++;
    this.#thinking = this.#failed = false;
    this.#deps.thinker.cancel();
    this.#timeline.takeBack(ply);
    const { plies, current } = this.#timeline;
    this.#hand = freshHand(this.game, current);
    this.#clock?.rewind(this.#ticks(), { movers: plies.map((p) => p.player), next: current.player });
    this.#watchTime();
    const alone = this.#record.seats.some((s) => s.kind === 'computer');
    this.#record = this.#timed(
      versioned({
        ...this.#record,
        moves: this.#record.moves.slice(0, ply),
        updatedAt: this.#now(),
        ...(alone ? { takenBack: true } : {}),
      }),
    );
    this.#deps.save(this.#record);
    this.#emit();
  };

  readonly resign = (): void => {
    if (this.#record.result) return;
    const person = this.#record.seats.findIndex((s) => s.kind === 'human');
    if (person < 0) return;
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
    return !this.#record.result && !this.#paused && this.#seat().kind === 'human';
  }

  /** How many moves would remain. Null if nothing can be taken back. */
  #lastTurn(): number | null {
    if (this.#record.result || this.#paused) return null;
    const people = ([0, 1] as const).filter((side) => this.#record.seats[side].kind === 'human');
    return beforeTurn(this.#timeline.plies, people);
  }

  /** Nothing stands in the way of the next move. */
  #live(): boolean {
    return this.#open && !this.#hidden && (!this.#paused || this.#stepping) && !this.#record.result;
  }

  #wake(): void {
    if (this.#live()) {
      this.#clock?.run(this.#ticks());
      this.#watchTime();
      this.#askComputer();
    }
    this.#emit();
  }

  #rest(): void {
    this.#advising = false;
    this.#epoch++;
    this.#thinking = this.#stepping = false;
    this.#deps.thinker.dispose();
    clearTimeout(this.#alarm);
    this.#clock?.pause(this.#ticks());
    this.keep();
    this.#emit();
  }

  /** Ends the game if the time of the player on move is up. */
  #timeIsUp(): boolean {
    if (this.#record.result || !this.#clock || this.#clock.overrun(this.#ticks()) === null) return false;
    this.#deps.thinker.cancel();
    this.#thinking = false;
    this.#finish({ winner: this.#timeline.current.player === 0 ? 1 : 0, reason: 'time' });
    this.#emit();
    return true;
  }

  /** The timer only wakes the game up. How much time has passed is for the clock to say. */
  #watchTime(): void {
    clearTimeout(this.#alarm);
    const side = this.#clock?.running ?? null;
    if (!this.#clock || side === null) return;
    const left = this.#clock.left(this.#ticks())[side];
    this.#alarm = setTimeout(() => {
      if (this.#timeIsUp()) return;
      this.keep();
      this.#watchTime();
    }, Math.min(left + 1, AUTOSAVE_MS));
  }

  /** The record with the clocks as they are now. */
  #timed(record: GameRecord): GameRecord {
    return this.#clock ? versioned({ ...record, clock: this.#clock.save(this.#ticks()) }) : record;
  }

  #play(code: number): boolean {
    if (this.#timeIsUp()) return true;
    if (!this.#timeline.play(code)) return false;
    this.#dropAdvice();
    this.#epoch++;
    this.#stepping = false;
    const { current } = this.#timeline;
    this.#hand = freshHand(this.game, current);
    this.#clock?.act(this.#ticks(), current.player, current.result !== null);
    this.#watchTime();
    this.#record = this.#timed({
      ...this.#record,
      moves: [...this.#record.moves, code],
      updatedAt: this.#now(),
    });
    this.#deps.onEvent?.(this.game.sound(current));
    if (current.result) this.#finish(current.result);
    else {
      this.#deps.save(this.#record);
      if (this.#live()) this.#askComputer();
    }
    this.#emit();
    return true;
  }

  #finish(result: NonNullable<GameRecord['result']>): void {
    this.#dropAdvice();
    this.#epoch++;
    this.#hand = EMPTY_HAND;
    this.#failed = this.#paused = false;
    clearTimeout(this.#alarm);
    this.#clock?.pause(this.#ticks());
    this.#record = this.#timed({ ...this.#record, result, updatedAt: this.#now() });
    this.#deps.save(this.#record);
    // The worker and its memory are not needed any more.
    this.#deps.thinker.dispose();
    const winner = result.winner === null ? null : this.#record.seats[result.winner];
    this.#deps.onEvent?.(!winner ? 'drawn' : winner.kind === 'human' || this.watched ? 'won' : 'lost');
  }

  #askComputer(): void {
    const seat = this.#seat();
    if (this.#record.result || seat.kind !== 'computer') return;
    const epoch = ++this.#epoch;
    this.#thinking = true;
    // Whoever asked for a single move wants to see it now.
    const pace = this.#stepping ? Math.min(this.#pace, STEP_PACE_MS) : this.#pace;
    // With a clock running, the pause and the search both cost the computer time.
    const timed = this.#clock?.running == null ? null : this.#clock;
    const left = timed?.left(this.#ticks())[this.#timeline.current.player] ?? 0;
    const budget = timed && budgetOf(seat.level, left, timed.control.increment * 1000);
    const pause = new Promise((done) => setTimeout(done, Math.min(pace, budget?.spend ?? Infinity)));
    const scale = (budget?.scale ?? 1) * (this.#deps.thrift?.() ?? 1);
    const answer = this.#deps.thinker.think(this.game.id, this.#timeline.serialize(), seat.level, scale);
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

  #ticks(): number {
    return (this.#deps.ticks ?? (() => performance.now()))();
  }

  #now(): number {
    return (this.#deps.now ?? Date.now)();
  }

  #snapshot(): GameState {
    return {
      record: this.#record,
      plies: this.#timeline.plies,
      positions: this.#timeline.positions,
      hand: this.#hand,
      canAct: this.#canAct(),
      clock: this.#clock?.view(this.#ticks()) ?? null,
      paused: this.#paused,
      advising: this.#advising,
      advice: this.#advice,
      canTakeBack: this.#lastTurn() !== null,
      thinking: this.#thinking,
      computerFailed: this.#failed,
    };
  }

  #emit(): void {
    this.#state = this.#snapshot();
    for (const listener of this.#listeners) listener();
  }
}

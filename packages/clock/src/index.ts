/**
 * Clocks with a Fischer increment, for local and online games alike. The rules are
 * written down in docs/time-control.md.
 *
 * Nothing here reads the time: every caller passes `now`, in milliseconds that only
 * ever grow, such as `performance.now()`.
 */

export type Side = 0 | 1;
export type Pair = readonly [number, number];

/** Both in whole seconds. */
export interface TimeControl {
  readonly initial: number;
  readonly increment: number;
}

export const PRESETS: readonly TimeControl[] = [
  { initial: 180, increment: 2 },
  { initial: 300, increment: 3 },
  { initial: 600, increment: 5 },
  { initial: 900, increment: 10 },
  { initial: 1800, increment: 0 },
];

export const MIN_INITIAL = 60;
export const MAX_INITIAL = 180 * 60;
export const MAX_INCREMENT = 60;

const within = (x: unknown, min: number, max: number): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;

/** Reads a time control from data that may be damaged or hostile. */
export function parseControl(x: unknown): TimeControl | null {
  if (typeof x !== 'object' || x === null) return null;
  const { initial, increment } = x as Record<string, unknown>;
  if (!within(initial, MIN_INITIAL, MAX_INITIAL) || !within(increment, 0, MAX_INCREMENT)) return null;
  return { initial, increment };
}

/** Far more than any honest clock can hold. */
export const MAX_LEFT_MS = 0xffff_ffff;
export const isLeft = (x: unknown): x is number => within(x, 0, MAX_LEFT_MS);

/** Who made each action so far, and who is to act now. */
export interface Line {
  readonly movers: readonly number[];
  readonly next: number;
}

/** What is stored: enough to go on, and to show the clocks of any earlier position. */
export interface SavedClock {
  readonly control: TimeControl;
  /** One entry per action: what the player who made it had left afterwards, in milliseconds. */
  readonly lefts: readonly number[];
  /** What both have left now. */
  readonly left: Pair;
}

/** What a face needs to go on by itself until the next change. */
export interface ClockView {
  readonly control: TimeControl;
  /** Milliseconds each side had left at the moment `at`. */
  readonly left: Pair;
  /** Whose time is passing. Null while the clock stands still. */
  readonly running: Side | null;
  readonly at: number;
  readonly lefts: readonly number[];
}

/** What both sides had left after the first `ply` actions. */
export function leftAfter(
  control: TimeControl,
  movers: readonly number[],
  lefts: readonly number[],
  ply = lefts.length,
): Pair {
  const last = (side: Side) => {
    const index = movers.slice(0, ply).lastIndexOf(side);
    return lefts[index] ?? control.initial * 1000;
  };
  return [last(0), last(1)];
}

/** The first turn of a game costs nobody any time. */
const begun = ({ movers, next }: Line): boolean => movers.length > 0 && (next !== movers[0] || movers.includes(1 - next));

export class GameClock {
  readonly control: TimeControl;
  #movers: number[];
  #next: Side;
  #lefts: number[];
  #left: [number, number];
  #begun: boolean;
  /** Since when time passes. Null while the clock is paused. */
  #since: number | null = null;

  /** Starts paused. `left` may only lower what `lefts` allows. */
  constructor(control: TimeControl, line: Line = { movers: [], next: 0 }, saved?: Partial<Omit<SavedClock, 'control'>>) {
    this.control = control;
    this.#movers = [...line.movers];
    this.#next = line.next as Side;
    this.#lefts = [...(saved?.lefts ?? [])];
    this.#begun = begun(line);
    this.#left = [...this.#settled()];
    saved?.left?.forEach((ms, side) => this.adjust(side as Side, ms));
  }

  get lefts(): readonly number[] {
    return this.#lefts;
  }

  get running(): Side | null {
    return this.#since !== null && this.#begun ? this.#next : null;
  }

  /** Lets time pass, or go on passing. */
  run(now: number): void {
    this.#since ??= now;
  }

  pause(now: number): void {
    this.#left = [...this.left(now)];
    this.#since = null;
  }

  left(now: number): Pair {
    const [a, b] = this.#left;
    const spent = this.#spent(now);
    const less = (ms: number) => Math.max(0, Math.floor(ms - spent));
    return this.#next === 0 ? [less(a), b] : [a, less(b)];
  }

  /** How long ago the time of the player on move ran out. Null if it has not. */
  overrun(now: number): number | null {
    const over = this.#spent(now) - this.#left[this.#next];
    return this.#begun && over >= 0 ? over : null;
  }

  /**
   * Records an action by the player on move and starts the clock of `next`. A turn
   * that ends without ending the game earns the increment.
   *
   * `claim` is what the player says they have left, if their own clock is somewhere
   * else. It is believed, up to what is possible at all. Returns by how much it is
   * above what was measured here.
   */
  act(now: number, next: number, over: boolean, claim?: number): number {
    const mover = this.#next;
    const ends = next !== mover;
    const bonus = this.#begun && ends && !over ? this.control.increment * 1000 : 0;
    const measured = this.left(now)[mover] + bonus;
    // Nobody can have more than at the beginning of the action.
    const most = (leftAfter(this.control, this.#movers, this.#lefts)[mover] ?? 0) + bonus;
    const value = claim === undefined ? measured : Math.min(claim, most);
    this.#left[mover] = value;
    this.#lefts.push(value);
    this.#movers.push(mover);
    this.#next = next as Side;
    this.#begun ||= ends;
    if (this.#since !== null) this.#since = now;
    return value - measured;
  }

  /** Goes back to the moment after `line.movers.length` actions. */
  rewind(now: number, line: Line): void {
    this.#movers = [...line.movers];
    this.#next = line.next as Side;
    this.#lefts.length = Math.min(this.#lefts.length, line.movers.length);
    this.#begun = begun(line);
    this.#left = [...this.#settled()];
    if (this.#since !== null) this.#since = now;
  }

  /** Sets what one side has left, but never to more than after its last action. Only while paused. */
  adjust(side: Side, ms: number): void {
    this.#left[side] = Math.min(ms, this.#settled()[side]);
  }

  save(now: number): SavedClock {
    return { control: this.control, lefts: [...this.#lefts], left: this.left(now) };
  }

  view(now: number): ClockView {
    return { ...this.save(now), running: this.running, at: now };
  }

  #settled(): Pair {
    return leftAfter(this.control, this.#movers, this.#lefts);
  }

  #spent(now: number): number {
    return this.running === null ? 0 : Math.max(0, now - (this.#since ?? now));
  }
}

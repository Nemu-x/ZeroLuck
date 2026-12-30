import { isLeft, parseControl, type SavedClock } from '@zeroluck/clock';

/** What is saved for a game: who played, and every move. Positions are always rebuilt. */

/**
 * Version 2 added clocks and openings. A game without either is still written as
 * version 1, which every version of the site can read.
 */
export const RECORD_VERSION = 2;
const MAX_MOVES = 5_000;

export type Player = 0 | 1;
export type Seat =
  | { readonly kind: 'human' }
  /** Someone on another device. */
  | { readonly kind: 'remote' }
  | { readonly kind: 'computer'; readonly level: 1 | 2 | 3 | 4 | 5 };

export interface GameResult {
  readonly winner: Player | null;
  /** The engine's reason, `resign`, `time`, or for online games `agreement` or `mutual-resignation`. */
  readonly reason: string;
}

/** The first moves of a game the computer plays against itself. */
export interface Opening {
  /** The number they follow from. */
  readonly seed: number;
  readonly plies: number;
}

export interface GameRecord {
  readonly v: 1 | typeof RECORD_VERSION;
  readonly id: string;
  /** Which game, under which version of its rules and in which variant. */
  readonly game: string;
  readonly rules: string;
  readonly variant: string;
  readonly seats: readonly [Seat, Seat];
  readonly moves: readonly number[];
  /** Null while the game is unfinished. */
  readonly result: GameResult | null;
  readonly startedAt: number;
  readonly updatedAt: number;
  /** Absent if the players have all the time in the world. */
  readonly clock?: SavedClock;
  readonly opening?: Opening;
}

/** The version a record has to have, from what is in it. */
export const versioned = (record: Omit<GameRecord, 'v'>): GameRecord => ({
  v: record.clock || record.opening ? RECORD_VERSION : 1,
  ...record,
});

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isTime = (x: unknown): x is number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 && x <= 8.64e15;
const isName = (x: unknown): x is string => typeof x === 'string' && /^[a-z0-9][a-z0-9.-]{0,31}$/.test(x);
const isMove = (x: unknown): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 0xffff_ffff;

function parseSeat(x: unknown): Seat | null {
  if (!isObject(x)) return null;
  if (x['kind'] === 'human' || x['kind'] === 'remote') return { kind: x['kind'] };
  const level = x['level'];
  if (x['kind'] === 'computer' && [1, 2, 3, 4, 5].includes(level as number)) {
    return { kind: 'computer', level: level as 1 };
  }
  return null;
}

function parseResult(x: unknown): GameResult | null | undefined {
  if (x === null) return null;
  if (!isObject(x)) return undefined;
  const { winner, reason } = x;
  if (winner !== null && winner !== 0 && winner !== 1) return undefined;
  if (typeof reason !== 'string' || !/^[a-z-]{1,20}$/.test(reason)) return undefined;
  return { winner, reason };
}

function parseClock(x: unknown, moves: number): SavedClock | null {
  if (!isObject(x)) return null;
  const control = parseControl(x['control']);
  const { lefts, left } = x;
  if (!control || !Array.isArray(lefts) || lefts.length !== moves || !lefts.every(isLeft)) return null;
  if (!Array.isArray(left) || left.length !== 2 || !left.every(isLeft)) return null;
  return { control, lefts: [...lefts], left: [left[0] as number, left[1] as number] };
}

function parseOpening(x: unknown, moves: number): Opening | null {
  if (!isObject(x)) return null;
  const { seed, plies } = x;
  if (!isMove(seed) || !isMove(plies) || plies > moves) return null;
  return { seed, plies };
}

/**
 * Checks the shape only. Which games exist is for the app to know, and whether the
 * moves are legal is for the engine to say.
 */
export function parseRecord(x: unknown): GameRecord | null {
  if (!isObject(x) || (x['v'] !== 1 && x['v'] !== RECORD_VERSION)) return null;
  const { id, game, rules, variant, seats, moves, startedAt, updatedAt } = x;
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) return null;
  if (!isName(game) || !isName(rules) || !isName(variant)) return null;
  if (!Array.isArray(seats) || seats.length !== 2) return null;
  const [first, second] = [parseSeat(seats[0]), parseSeat(seats[1])];
  if (!first || !second) return null;
  // Someone remote always plays against the person at this device.
  if (first.kind === 'remote' && second.kind !== 'human') return null;
  if (second.kind === 'remote' && first.kind !== 'human') return null;
  if (!Array.isArray(moves) || moves.length > MAX_MOVES || !moves.every(isMove)) return null;
  if (!isTime(startedAt) || !isTime(updatedAt)) return null;
  const result = parseResult(x['result']);
  if (result === undefined) return null;
  const extras: { clock?: SavedClock; opening?: Opening } = {};
  if (x['v'] === RECORD_VERSION) {
    if (x['clock'] !== undefined) {
      const clock = parseClock(x['clock'], moves.length);
      if (!clock) return null;
      extras.clock = clock;
    }
    if (x['opening'] !== undefined) {
      const opening = parseOpening(x['opening'], moves.length);
      if (!opening) return null;
      extras.opening = opening;
    }
  }
  return versioned({
    id,
    game,
    rules,
    variant,
    seats: [first, second],
    moves: [...moves],
    result,
    startedAt,
    updatedAt,
    ...extras,
  });
}

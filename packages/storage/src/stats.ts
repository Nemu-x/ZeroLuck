import type { GameRecord } from './record';

export interface Tally {
  readonly won: number;
  readonly lost: number;
  readonly drawn: number;
}

/** Results of the person at this device, by the side they had. */
export type BySide = readonly [Tally, Tally];

export interface Stats {
  /** Results against each computer level, index 0 being level 1. */
  readonly levels: readonly BySide[];
  /** Results against people on other devices. */
  readonly online: BySide;
  /** Finished games between two people on this device. */
  readonly shared: number;
}

export const gamesIn = ({ won, lost, drawn }: Tally): number => won + lost + drawn;

export const sum = (tallies: readonly Tally[]): Tally =>
  tallies.reduce(
    (a, b) => ({ won: a.won + b.won, lost: a.lost + b.lost, drawn: a.drawn + b.drawn }),
    { won: 0, lost: 0, drawn: 0 },
  );

const blank = () => [0, 1].map(() => ({ won: 0, lost: 0, drawn: 0 })) as [Mutable, Mutable];
type Mutable = { -readonly [K in keyof Tally]: number };

/** Derived from the saved games, so it can never disagree with them. */
export function computeStats(games: readonly GameRecord[]): Stats {
  const levels = Array.from({ length: 5 }, blank);
  const online = blank();
  let shared = 0;
  for (const { seats, result, takenBack, helped } of games) {
    // Games the computer plays against itself are nobody's results.
    if (!result || !seats.some((s) => s.kind === 'human')) continue;
    const other = seats.findIndex((s) => s.kind !== 'human');
    const seat = seats[other];
    if (!seat) {
      shared++;
      continue;
    }
    if (takenBack || helped) continue;
    const sides = seat.kind === 'computer' ? levels[seat.level - 1] : online;
    const tally = sides?.[other === 0 ? 1 : 0];
    if (!tally) continue;
    if (result.winner === null) tally.drawn++;
    else if (result.winner === other) tally.lost++;
    else tally.won++;
  }
  return { levels, online, shared };
}

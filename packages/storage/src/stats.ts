import type { GameRecord } from './record';

export interface Tally {
  readonly won: number;
  readonly lost: number;
  readonly drawn: number;
}

export interface Stats {
  /** Results against each computer level, index 0 being level 1. */
  readonly levels: readonly Tally[];
  /** Finished games between two people. */
  readonly shared: number;
}

/** Derived from the saved games, so it can never disagree with them. */
export function computeStats(games: readonly GameRecord[]): Stats {
  const levels = Array.from({ length: 5 }, () => ({ won: 0, lost: 0, drawn: 0 }));
  let shared = 0;
  for (const { seats, result } of games) {
    if (!result) continue;
    const computer = seats.findIndex((s) => s.kind === 'computer');
    const seat = seats[computer];
    if (seat?.kind !== 'computer') {
      shared++;
      continue;
    }
    const tally = levels[seat.level - 1];
    if (!tally) continue;
    if (result.winner === null) tally.drawn++;
    else if (result.winner === computer) tally.lost++;
    else tally.won++;
  }
  return { levels, shared };
}

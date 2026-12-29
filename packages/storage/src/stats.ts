import type { GameRecord } from './record';

export interface Tally {
  readonly won: number;
  readonly lost: number;
  readonly drawn: number;
}

export interface Stats {
  /** Results against each computer level, index 0 being level 1. */
  readonly levels: readonly Tally[];
  /** Results against people on other devices. */
  readonly online: Tally;
  /** Finished games between two people on this device. */
  readonly shared: number;
}

/** Derived from the saved games, so it can never disagree with them. */
export function computeStats(games: readonly GameRecord[]): Stats {
  const levels = Array.from({ length: 5 }, () => ({ won: 0, lost: 0, drawn: 0 }));
  const online = { won: 0, lost: 0, drawn: 0 };
  let shared = 0;
  for (const { seats, result } of games) {
    if (!result) continue;
    const other = seats.findIndex((s) => s.kind !== 'human');
    const seat = seats[other];
    if (!seat) {
      shared++;
      continue;
    }
    const tally = seat.kind === 'computer' ? levels[seat.level - 1] : online;
    if (!tally) continue;
    if (result.winner === null) tally.drawn++;
    else if (result.winner === other) tally.lost++;
    else tally.won++;
  }
  return { levels, online, shared };
}

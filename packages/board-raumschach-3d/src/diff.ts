import type { RaumschachMove, RaumschachView } from './types';

export const PAWN = 1;
export const KING = 7;
const BLACK = 8;

export type Colour = 0 | 1;
export const colourOf = (value: number): Colour => (value > BLACK ? 1 : 0);
/** 1 (pawn) to 7 (king), whatever the colour. */
export const kindOf = (value: number) => value % BLACK;

/** One move as a renderer sees it. */
export interface Step {
  readonly from: number;
  readonly to: number;
  /** The mover took the piece that stood on `to`. */
  readonly takes: boolean;
  /** The mover stands on `to` as another piece than it left `from`. */
  readonly promotes: boolean;
}

/** `none`: nothing moved. `snap`: rebuild without animation. Otherwise animate this step. */
export type Change = Step | 'none' | 'snap';

/** Names the single move that turns `prev` into `next`, if `lastMove` confirms it. */
export function diffViews(
  prev: RaumschachView,
  next: RaumschachView,
  lastMove: RaumschachMove | null,
): Change {
  const changed = next.cells.flatMap((v, p) => (v === prev.cells[p] ? [] : [p]));
  if (changed.length === 0) return 'none';
  if (!lastMove || changed.length !== 2) return 'snap';
  const { from, to } = lastMove;
  if (!changed.includes(from) || !changed.includes(to) || next.cells[from] !== 0) return 'snap';
  const [mover, victim, arrived] = [prev.cells[from] ?? 0, prev.cells[to] ?? 0, next.cells[to] ?? 0];
  if (!mover || !arrived || colourOf(mover) !== colourOf(arrived)) return 'snap';
  if (victim && colourOf(victim) === colourOf(mover)) return 'snap';
  const promotes = mover !== arrived;
  if (promotes && kindOf(mover) !== PAWN) return 'snap';
  return { from, to, takes: victim !== 0, promotes };
}

import type { TaflMove, TaflView } from '@zeroluck/engine';

export const KING = 3;

/** `none`: nothing moved. `snap`: rebuild without animation. Otherwise animate this move. */
export type Change = TaflMove | 'none' | 'snap';

/**
 * Names the single move that turns `prev` into `next`, if `lastMove` confirms it.
 * Its `captured` lists every man that really left the board, nearest to the move
 * first, so a renderer can take them one after another.
 */
export function diffViews(prev: TaflView, next: TaflView, lastMove: TaflMove | null): Change {
  const changed = next.squares.flatMap((v, p) => (v === prev.squares[p] ? [] : [p]));
  if (changed.length === 0) return 'none';
  if (!lastMove) return 'snap';
  const { from, to, captured } = lastMove;
  const moved =
    changed.includes(from) &&
    changed.includes(to) &&
    prev.squares[to] === 0 &&
    next.squares[from] === 0 &&
    prev.squares[from] === next.squares[to];
  const gone = changed.filter((p) => p !== from && p !== to);
  const listed = (p: number) => captured.includes(p) || prev.squares[p] === KING;
  if (
    !moved ||
    gone.some((p) => next.squares[p] !== 0 || !listed(p)) ||
    captured.some((p) => !gone.includes(p))
  ) {
    return 'snap';
  }
  const far = (p: number) => Math.hypot((p % 11) - (to % 11), Math.floor(p / 11) - Math.floor(to / 11));
  return { type: 'move', from, to, captured: gone.sort((a, b) => far(a) - far(b) || a - b) };
}

import type { HexMove, HexView, Side } from '@zeroluck/engine';
import { neighbours } from './layout';

/** `none`: no stone changed. `snap`: rebuild without animation. Otherwise animate this move. */
export type Change = HexMove | 'none' | 'snap';

/** Names the single move that turns `prev` into `next`, if `lastMove` confirms it. */
export function diffViews(prev: HexView, next: HexView, lastMove: HexMove | null): Change {
  if (prev.size !== next.size) return 'snap';
  const changed = next.cells.flatMap((v, cell) => (v === prev.cells[cell] ? [] : [cell]));
  if (changed.length === 0) return 'none';
  if (!lastMove) return 'snap';
  const { to } = lastMove;
  if (lastMove.type === 'place') {
    return changed.length === 1 && changed[0] === to && prev.cells[to] === 0 ? lastMove : 'snap';
  }
  const { from } = lastMove;
  const ok =
    changed.length === (from === to ? 1 : 2) &&
    changed.includes(from) &&
    changed.includes(to) &&
    prev.cells[from] === 1 &&
    next.cells[to] === 2 &&
    (from === to || (prev.cells[to] === 0 && next.cells[from] === 0));
  return ok ? lastMove : 'snap';
}

/**
 * The shortest way through the winning stones from one side to the other, in
 * order. Empty when they do not join the sides.
 */
export function chainOf(winning: readonly number[], size: number, side: Side): number[] {
  const left = new Set(winning);
  const along = (cell: number) => (side === 0 ? Math.floor(cell / size) : cell % size);
  let ways = winning.filter((cell) => along(cell) === 0).map((cell) => [cell]);
  for (const [cell] of ways) left.delete(cell as number);
  while (ways.length > 0) {
    const arrived = ways.find((way) => along(way.at(-1) as number) === size - 1);
    if (arrived) return arrived;
    ways = ways.flatMap((way) =>
      neighbours(way.at(-1) as number, size)
        .filter((cell) => left.delete(cell))
        .map((cell) => [...way, cell]),
    );
  }
  return [];
}

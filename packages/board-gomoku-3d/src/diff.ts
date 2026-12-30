import type { GomokuMove, GomokuView } from '@zeroluck/engine';

/** `none`: nothing moved. `snap`: rebuild without animation. Otherwise animate this stone. */
export type Change = GomokuMove | 'none' | 'snap';

/** A stone only counts as just placed when `lastMove` confirms it; anything else snaps. */
export function diffViews(prev: GomokuView, next: GomokuView, lastMove: GomokuMove | null): Change {
  const changed: number[] = [];
  for (let c = 0; c < next.cells.length; c++) {
    if (prev.cells[c] !== next.cells[c]) changed.push(c);
  }
  if (changed.length === 0) return 'none';
  if (!lastMove || changed.length > 1) return 'snap';
  const { to } = lastMove;
  return changed[0] === to && !prev.cells[to] ? lastMove : 'snap';
}

/**
 * Straight runs of five or more inside the winning cells, as [first, last] pairs.
 * One stone can finish several at once, and a run may be longer than five.
 */
export function winningLines(winning: readonly number[]): (readonly [number, number])[] {
  const cells = new Set(winning);
  const lines: (readonly [number, number])[] = [];
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const step = (cell: number, n: number) => {
      const [x, y] = [(cell % 15) + dx * n, Math.floor(cell / 15) + dy * n];
      return x < 0 || x > 14 || y < 0 || y > 14 ? -1 : x + y * 15;
    };
    for (const start of cells) {
      if (cells.has(step(start, -1))) continue;
      let length = 1;
      while (cells.has(step(start, length))) length++;
      if (length >= 5) lines.push([start, step(start, length - 1)]);
    }
  }
  return lines;
}

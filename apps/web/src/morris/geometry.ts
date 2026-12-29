/** Where the 24 points sit on a 7x7 grid. x runs left to right, y top to bottom. */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

export const SPOTS: readonly Spot[] = [0, 1, 2].flatMap((ring) => {
  const far = 6 - ring;
  return [
    [ring, ring],
    [3, ring],
    [far, ring],
    [far, 3],
    [far, far],
    [3, far],
    [ring, far],
    [ring, 3],
  ].map(([x, y]) => ({ x: x as number, y: y as number }));
});

/** The same names the engine uses in its notation: a1 is the bottom left corner. */
export const POINT_NAMES: readonly string[] = SPOTS.map(({ x, y }) => `${'abcdefg'[x]}${7 - y}`);

export const spotOf = (point: number, flipped = false): Spot => {
  const spot = SPOTS[point];
  if (!spot) throw new Error(`no point ${point}`);
  return flipped ? { x: 6 - spot.x, y: 6 - spot.y } : spot;
};

/** Points in reading order, top-left to bottom-right. */
export const readingOrder = (flipped: boolean): number[] =>
  SPOTS.map((_, i) => i).sort((a, b) => {
    const [p, q] = [spotOf(a, flipped), spotOf(b, flipped)];
    return p.y - q.y || p.x - q.x;
  });

/**
 * The point an arrow key leads to: the closest one that lies that way,
 * preferring to stay on the same line. Null at the edge of the board.
 */
export function neighbour(from: number, dx: number, dy: number, flipped: boolean): number | null {
  const start = spotOf(from, flipped);
  let best: number | null = null;
  let bestCost = Infinity;
  SPOTS.forEach((_, point) => {
    const spot = spotOf(point, flipped);
    const [x, y] = [spot.x - start.x, spot.y - start.y];
    const ahead = x * dx + y * dy;
    const aside = Math.abs(x * dy) + Math.abs(y * dx);
    if (ahead <= 0) return;
    const cost = ahead + aside * 3;
    if (cost < bestCost) [best, bestCost] = [point, cost];
  });
  return best;
}

/** Where a point sits on the grid of a board. x runs left to right, y top to bottom. */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** The points of a flat board: where they are and how the arrow keys walk over them. */
export class Layout {
  readonly points: readonly number[];
  readonly #spots: readonly Spot[];
  readonly #walk: readonly Spot[];
  readonly #turned: readonly Spot[];
  /** Whether a turned board has places of its own instead of being the same one upside down. */
  readonly #own: boolean;

  /**
   * `walk` is the grid the arrow keys follow, if it is not the one that is seen.
   * `turned` are the places for the second player, if turning the board around would not do.
   */
  constructor(spots: readonly Spot[], walk = spots, turned?: readonly Spot[]) {
    this.#spots = spots;
    this.#walk = walk;
    this.points = spots.map((_, i) => i);
    const far = { x: Math.max(...spots.map((s) => s.x)), y: Math.max(...spots.map((s) => s.y)) };
    this.#own = turned !== undefined;
    this.#turned = turned ?? spots.map(({ x, y }) => ({ x: far.x - x, y: far.y - y }));
  }

  spot(point: number, flipped = false): Spot {
    const spot = (flipped ? this.#turned : this.#spots)[point];
    if (!spot) throw new Error(`no point ${point}`);
    return spot;
  }

  /** Points in reading order, top-left to bottom-right. */
  readingOrder(flipped: boolean): number[] {
    return [...this.points].sort((a, b) => {
      const [p, q] = [this.spot(a, flipped), this.spot(b, flipped)];
      return p.y - q.y || p.x - q.x;
    });
  }

  /**
   * The point an arrow key leads to: the closest one that lies that way,
   * preferring to stay on the same line. Null at the edge of the board.
   */
  neighbour(from: number, dx: number, dy: number, flipped: boolean): number | null {
    const own = flipped && this.#own;
    const turn = flipped && !own ? -1 : 1;
    const grid = own ? this.#turned : this.#walk;
    const start = grid[from] as Spot;
    let best: number | null = null;
    let bestCost = Infinity;
    for (const point of this.points) {
      const spot = grid[point] as Spot;
      const [x, y] = [(spot.x - start.x) * turn, (spot.y - start.y) * turn];
      const ahead = x * dx + y * dy;
      const aside = Math.abs(x * dy) + Math.abs(y * dx);
      if (ahead <= 0) continue;
      const cost = ahead + aside * 3;
      if (cost < bestCost) [best, bestCost] = [point, cost];
    }
    return best;
  }

  /** The point closest to a place on the grid, which may lie outside the board. */
  nearest(x: number, y: number, flipped: boolean): number {
    const distance = (point: number) => {
      const spot = this.spot(point, flipped);
      return Math.hypot(spot.x - x, spot.y - y);
    };
    return this.points.reduce((best, point) => (distance(point) < distance(best) ? point : best));
  }
}

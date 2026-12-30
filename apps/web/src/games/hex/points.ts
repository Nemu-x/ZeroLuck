import { Layout, type Spot } from '../../play/layout';

/** Rows stand closer together than cells within a row. */
export const ROW = Math.sqrt(3) / 2;

export interface HexGrid {
  readonly size: number;
  /** Cells row by row from the top left, each row half a cell further right. */
  readonly layout: Layout;
  readonly names: readonly string[];
  readonly across: number;
}

const grids = new Map<number, HexGrid>();

/** The same object every time for a size. */
export function gridOf(size: number): HexGrid {
  let grid = grids.get(size);
  if (!grid) {
    const cells: readonly Spot[] = Array.from({ length: size * size }, (_, i) => ({
      x: i % size,
      y: Math.floor(i / size),
    }));
    // The arrow keys follow columns and rows, so that every step leads to a neighbour.
    const layout = new Layout(cells.map(({ x, y }) => ({ x: x + y / 2, y: y * ROW })), cells);
    const names = cells.map(({ x, y }) => `${String.fromCharCode(97 + x)}${y + 1}`);
    grid = { size, layout, names, across: Math.ceil(size * 1.5) };
    grids.set(size, grid);
  }
  return grid;
}

export const { layout: LAYOUT, names: POINT_NAMES } = gridOf(7);

export function neighbours(cell: number, size: number): number[] {
  const [c, r] = [cell % size, Math.floor(cell / size)];
  return ([[-1, 0], [1, 0], [0, -1], [0, 1], [1, -1], [-1, 1]] as const)
    .map(([dc, dr]) => [c + dc, r + dr] as const)
    .filter(([x, y]) => x >= 0 && y >= 0 && x < size && y < size)
    .map(([x, y]) => y * size + x);
}

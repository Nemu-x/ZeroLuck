import { Layout, type Spot } from '../../play/layout';

export const SIZE = 5;
export const LEVELS = 5;
/** The steps between the first cell of a plate and that of the one beside or below it. */
const [ASIDE, RISE] = [6, 3];

/** The top left corner of a level. The levels climb in two columns: A, C, E on the left, B and D on the right. */
export const plateOf = (level: number): Spot => ({ x: (level % 2) * ASIDE, y: (LEVELS - 1 - level) * RISE });
export const WIDTH = ASIDE + SIZE;
export const HEIGHT = (LEVELS - 1) * RISE + SIZE;

const CELLS = Array.from({ length: LEVELS * SIZE * SIZE }, (_, i) => i);
export const levelOf = (cell: number) => Math.floor(cell / 25);
const spots = (turned: boolean) =>
  CELLS.map((cell): Spot => {
    const plate = plateOf(levelOf(cell));
    const [rank, file] = [Math.floor(cell / 5) % 5, cell % 5];
    return { x: plate.x + (turned ? 4 - file : file), y: plate.y + (turned ? rank : 4 - rank) };
  });

/** For Black each level turns in its place, so that A stays the lowest for both. */
export const LAYOUT = new Layout(spots(false), spots(false), spots(true));
export const POINT_NAMES: readonly string[] = CELLS.map(
  (cell) => `${'ABCDE'[levelOf(cell)]}${'abcde'[cell % 5]}${(Math.floor(cell / 5) % 5) + 1}`,
);

export const BLACK = 8;
export const [PAWN, KNIGHT, BISHOP, UNICORN, ROOK, QUEEN, KING] = [1, 2, 3, 4, 5, 6, 7] as const;
export const kindOf = (piece: number) => piece % BLACK;

const LETTERS = '.PNBURQK';

/** What stands where, written like `Kaa1`: the letter of the piece, then the cell. The second list is Black's. */
export function cellsOf(white: string, black: string): number[] {
  const cells = CELLS.map(() => 0);
  [white, black].forEach((list, side) => {
    for (const piece of list.split(' ').filter(Boolean)) {
      cells[POINT_NAMES.indexOf(piece.slice(1))] = LETTERS.indexOf(piece[0] as string) + side * BLACK;
    }
  });
  return cells;
}

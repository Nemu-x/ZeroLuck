import type { GomokuMove, GomokuView } from '@zeroluck/engine';
import type { Lesson } from '../../play/lesson';
import type { Position } from '../../play/timeline';
import { at, LAYOUT, SIZE } from './points';

type GomokuPosition = Position<GomokuView, GomokuMove>;
type GomokuLesson = Lesson<GomokuView, GomokuMove>;

/** A made-up freestyle position as the engine saves it. Whose turn it is follows from the stones. */
export function stateOf(black: string, white: string): Uint8Array<ArrayBuffer> {
  const data = new DataView(new ArrayBuffer(2 + 4 * SIZE));
  data.setUint8(0, 1);
  [black, white].forEach((stones, side) => {
    for (const cell of at(stones)) {
      const row = 2 + 2 * (side * SIZE + Math.floor(cell / SIZE));
      data.setUint16(row, data.getUint16(row, true) | (1 << (cell % SIZE)), true);
    }
  });
  return new Uint8Array(data.buffer);
}

const place = (names: string): GomokuMove[] => at(names).map((to) => ({ type: 'place', to }));
/** Accepts exactly these points for the learner's last stone. */
const oneOf = (names: string) => ({ lastMove }: GomokuPosition) =>
  lastMove !== null && at(names).includes(lastMove.to);
const won = ({ result }: GomokuPosition) => result?.winner === 0;

const stones = ({ view }: GomokuPosition) => view.cells.filter((owner) => owner === 1).length;

/** Length of the longest row through the last stone. */
function rowOf({ view, lastMove }: GomokuPosition): number {
  if (!lastMove) return 0;
  const { x, y } = LAYOUT.spot(lastMove.to);
  const mine = (i: number, j: number) =>
    i >= 0 && j >= 0 && i < SIZE && j < SIZE && view.cells[j * SIZE + i] === view.cells[lastMove.to];
  const reach = (dx: number, dy: number) => {
    let steps = 0;
    while (mine(x + (steps + 1) * dx, y + (steps + 1) * dy)) steps++;
    return steps;
  };
  const rows = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;
  return Math.max(...rows.map(([dx, dy]) => 1 + reach(dx, dy) + reach(-dx, -dy)));
}

/** The learner's first two stones touch. */
function touching({ view }: GomokuPosition): boolean {
  const [a, b] = LAYOUT.points.filter((cell) => view.cells[cell] === 1).map((cell) => LAYOUT.spot(cell));
  return !a || !b || Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1;
}

export const LESSONS: readonly GomokuLesson[] = [
  {
    id: 'placing',
    side: 0,
    state: () => stateOf('', ''),
    accepts: touching,
    done: ({ plies }) => plies.length >= 3,
    replies: place('h8 i10 f6'),
  },
  {
    id: 'five',
    side: 0,
    state: () => stateOf('f6 g7 h8 i9', 'g8 h7 i8 h10'),
    accepts: won,
    done: ({ current }) => won(current),
  },
  {
    id: 'block',
    side: 0,
    state: () => stateOf('e9 h7 i7 g10', 'f9 g9 h9 i9'),
    accepts: oneOf('j9'),
    done: ({ plies }) => plies.length === 1,
  },
  {
    id: 'answer',
    side: 0,
    state: () => stateOf('h8 i7 f8', 'g7 g8 g9'),
    accepts: oneOf('g6 g10'),
    done: ({ plies }) => plies.length === 1,
  },
  {
    id: 'four',
    side: 0,
    state: () => stateOf('g8 h8 i8', 'g9 i9 h7'),
    accepts: (after) => won(after) || oneOf('f8 j8')(after),
    done: ({ current }) => won(current),
  },
  {
    id: 'double',
    side: 0,
    state: () => stateOf('f8 g8 h9 h10', 'f9 i10 g6 k7'),
    accepts: (after) => (stones(after) === 5 ? oneOf('h8')(after) : rowOf(after) >= 4),
    done: ({ current }) => won(current),
  },
];

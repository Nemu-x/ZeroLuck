import type { HexMove, HexView, Side } from '@zeroluck/engine';
import type { Lesson } from '../../play/lesson';
import type { Position } from '../../play/timeline';
import { gridOf, neighbours } from './points';

type HexPosition = Position<HexView, HexMove>;
type HexLesson = Lesson<HexView, HexMove>;

const WHITE: Side = 0;
const BLACK: Side = 1;

/** Cells are given by name, `c1 b4`. */
const at = (size: number, names: string): number[] =>
  names
    .split(' ')
    .filter(Boolean)
    .map((name) => gridOf(size).names.indexOf(name));

/** A made-up position as the engine saves it. Whose turn it is follows from the stones. */
export function stateOf(size: number, white: string, black: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(4 + Math.ceil((size * size) / 4));
  bytes.set([1, size, 1, 0]);
  [white, black].forEach((names, side) => {
    for (const cell of at(size, names)) {
      const i = 4 + (cell >> 2);
      bytes[i] = (bytes[i] ?? 0) | ((side + 1) << (2 * (cell & 3)));
    }
  });
  return bytes;
}

/** Whether a side would have won with one more stone on `extra`. */
function connects({ size, cells }: HexView, side: Side, extra: number): boolean {
  const line = (cell: number) => (side === WHITE ? Math.floor(cell / size) : cell % size);
  const own = (cell: number) => cell === extra || cells[cell] === side + 1;
  const seen = new Set(cells.flatMap((_, cell) => (line(cell) === 0 && own(cell) ? [cell] : [])));
  for (const cell of seen) for (const next of neighbours(cell, size)) if (own(next)) seen.add(next);
  return [...seen].some((cell) => line(cell) === size - 1);
}

/** Cells where a side could win at once. */
const finishes = (view: HexView, side: Side): number =>
  view.cells.filter((owner, cell) => owner === 0 && connects(view, side, cell)).length;

const won = ({ result }: HexPosition) => result !== null;

/** Pairs of cells that hold a chain together: if Black takes one, White needs the other. */
const PAIRS = ['b3 c3', 'c1 d1', 'a5 b5'].map((names) => at(5, names));
const heldTogether = ({ view }: HexPosition) =>
  PAIRS.every((pair) => {
    const owners = pair.map((cell) => view.cells[cell]);
    return !(owners.includes(2) && owners.includes(0));
  });

export const LESSONS: readonly HexLesson[] = [
  {
    id: 'goal',
    side: WHITE,
    state: () => stateOf(5, 'c1 c2 c3 b4', 'b2 d2 d4 a4'),
    accepts: won,
    done: ({ current }) => won(current),
  },
  {
    id: 'across',
    side: BLACK,
    state: () => stateOf(5, 'b2 c2 b4 e5 d1', 'a4 b3 c3 d3'),
    accepts: won,
    done: ({ current }) => won(current),
  },
  {
    id: 'block',
    side: WHITE,
    state: () => stateOf(5, 'd2 b4 c5 b2', 'a3 b3 d3 e3'),
    accepts: ({ view }) => finishes(view, BLACK) === 0,
    done: ({ plies }) => plies.length === 1,
  },
  {
    id: 'bridge',
    side: WHITE,
    state: () => stateOf(5, 'c2 b4', 'b3 d4'),
    accepts: heldTogether,
    done: ({ current }) => won(current),
    replies: at(5, 'c1 b5').map((to) => ({ type: 'place', to })),
  },
  {
    id: 'build',
    side: WHITE,
    state: () => stateOf(5, 'c1 c2', 'c4 d2'),
    accepts: ({ lastMove }) => lastMove?.to === at(5, 'b4')[0],
    done: ({ plies }) => plies.length === 1,
  },
  {
    id: 'double',
    side: WHITE,
    state: () => stateOf(5, 'c1 c2 a5 c5', 'b3 d4 b2 d2'),
    accepts: (after) => won(after) || finishes(after.view, WHITE) >= 2,
    done: ({ current }) => won(current),
    replies: at(5, 'b4').map((to) => ({ type: 'place', to })),
  },
  {
    id: 'swap',
    side: BLACK,
    state: () => stateOf(7, '', ''),
    intro: [{ type: 'place', to: at(7, 'c4')[0] as number }],
    accepts: ({ lastMove }) => lastMove?.type === 'swap',
    done: ({ current }) => current.lastMove?.type === 'swap',
  },
];

import { Layout } from '../../play/layout';

export const FILES = 9;
export const RANKS = 5;

/** Row by row from a1, the bottom left corner, as the engine counts them. */
export const LAYOUT = new Layout(
  Array.from({ length: FILES * RANKS }, (_, i) => ({ x: i % FILES, y: RANKS - 1 - Math.floor(i / FILES) })),
);
export const POINT_NAMES: readonly string[] = LAYOUT.points.map(
  (i) => `${'abcdefghi'[i % FILES]}${Math.floor(i / FILES) + 1}`,
);

type Line = readonly [number, number, number, number];

/** All lines of the board from end to end, in steps from the top left. Diagonals join every second point. */
export const LINES: readonly Line[] = [
  ...Array.from({ length: RANKS }, (_, y): Line => [0, y, FILES - 1, y]),
  ...Array.from({ length: FILES }, (_, x): Line => [x, 0, x, RANKS - 1]),
  ...[-2, 0, 2, 4, 6].flatMap((x): Line[] => {
    const cut = (from: number): Line => {
      const [start, end] = [Math.max(0, -from), Math.min(RANKS - 1, FILES - 1 - from)];
      return [from + start, start, from + end, end];
    };
    const [a, b, c, d] = cut(x);
    return [
      [a, b, c, d],
      [FILES - 1 - a, b, FILES - 1 - c, d],
    ];
  }),
];

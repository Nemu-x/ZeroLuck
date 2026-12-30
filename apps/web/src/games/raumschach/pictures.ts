import { BISHOP, cellsOf, KING, KNIGHT, POINT_NAMES, QUEEN, ROOK, UNICORN } from './points';

/** The three axes of a cell: level, rank and file. */
const axesOf = (cell: number) => [Math.floor(cell / 25), Math.floor(cell / 5) % 5, cell % 5] as const;

const STEPS = [-2, -1, 0, 1, 2];
const DIRECTIONS = STEPS.flatMap((l) => STEPS.flatMap((r) => STEPS.map((f) => [l, r, f] as const)));
/** Along how many axes a piece goes at once: through a face, an edge or a corner. */
const near = (axes: readonly number[]) => (d: readonly number[]) =>
  d.every((n) => Math.abs(n) < 2) && axes.includes(d.filter((n) => n !== 0).length);

const WAYS: Readonly<Record<number, (d: readonly number[]) => boolean>> = {
  [ROOK]: near([1]),
  [BISHOP]: near([2]),
  [UNICORN]: near([3]),
  [QUEEN]: near([1, 2, 3]),
  [KING]: near([1, 2, 3]),
  [KNIGHT]: (d) => d.map(Math.abs).sort().join('') === '012',
};

/** Where a piece alone in the cube can go. */
export function reachOf(kind: number, from: number): number[] {
  const [l, r, f] = axesOf(from);
  const far = kind === KING || kind === KNIGHT ? 1 : 4;
  return DIRECTIONS.filter((d) => WAYS[kind]?.(d)).flatMap(([dl, dr, df]) =>
    Array.from({ length: far }, (_, i) => [l + dl * (i + 1), r + dr * (i + 1), f + df * (i + 1)] as const)
      .filter((spot) => spot.every((n) => n >= 0 && n < 5))
      .map(([a, b, c]) => a * 25 + b * 5 + c),
  );
}

const at = (names: string) => names.split(' ').map((name) => POINT_NAMES.indexOf(name));
const alone = (piece: string, kind: number) => ({
  cells: cellsOf(piece, ''),
  marks: reachOf(kind, POINT_NAMES.indexOf(piece.slice(1))),
});

/** The positions on the rules page, with the cells a piece can go to. */
export const PICTURES = {
  rook: alone('RCc3', ROOK),
  bishop: alone('BCc3', BISHOP),
  unicorn: alone('UCc3', UNICORN),
  queen: alone('KCc3', KING),
  knight: alone('NCc3', KNIGHT),
  pawn: {
    cells: cellsOf('PBc2', 'PBb3 PBd3 PCb2 PCd2 PCc3'),
    marks: at('Bc3 Cc2 Bb3 Bd3 Cb2 Cd2 Cc3'),
  },
  promotion: { cells: cellsOf('PDb5', ''), marks: at('Eb5') },
} as const;

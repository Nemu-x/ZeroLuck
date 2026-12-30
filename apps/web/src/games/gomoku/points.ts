import { Layout } from '../../play/layout';

export const SIZE = 15;

/** Row by row from a15, the top left corner, as the engine counts them. */
export const LAYOUT = new Layout(
  Array.from({ length: SIZE * SIZE }, (_, i) => ({ x: i % SIZE, y: Math.floor(i / SIZE) })),
);
export const POINT_NAMES: readonly string[] = LAYOUT.points.map(
  (i) => `${'abcdefghijklmno'[i % SIZE]}${SIZE - Math.floor(i / SIZE)}`,
);
/** Points are given by name, `h8 i8`. */
export const at = (names: string): number[] =>
  names
    .split(' ')
    .filter(Boolean)
    .map((name) => POINT_NAMES.indexOf(name));

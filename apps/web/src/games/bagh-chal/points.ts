import { Layout } from '../../play/layout';

const SIZE = 5;

/** Row by row from a1, the bottom left corner, as the engine counts them. */
export const LAYOUT = new Layout(
  Array.from({ length: SIZE * SIZE }, (_, i) => ({ x: i % SIZE, y: SIZE - 1 - Math.floor(i / SIZE) })),
);
export const POINT_NAMES: readonly string[] = LAYOUT.points.map(
  (i) => `${'abcde'[i % SIZE]}${Math.floor(i / SIZE) + 1}`,
);

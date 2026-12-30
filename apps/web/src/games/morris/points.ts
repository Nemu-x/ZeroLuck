import { Layout, type Spot } from '../../play/layout';

/** Where the 24 points sit on a 7x7 grid: three rings of eight, clockwise from the top left. */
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

export const LAYOUT = new Layout(SPOTS);

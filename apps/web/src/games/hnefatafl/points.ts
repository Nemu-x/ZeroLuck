import { Layout } from '../../play/layout';

export const SIZE = 11;

/** Row by row from a1, the bottom left corner, as the engine counts them. */
export const LAYOUT = new Layout(
  Array.from({ length: SIZE * SIZE }, (_, i) => ({ x: i % SIZE, y: SIZE - 1 - Math.floor(i / SIZE) })),
);
export const POINT_NAMES: readonly string[] = LAYOUT.points.map(
  (i) => `${'abcdefghijk'[i % SIZE]}${Math.floor(i / SIZE) + 1}`,
);

export const THRONE = 60;
export const CORNERS: readonly number[] = [0, 10, 110, 120];
/** Only the king may stop here. */
export const ROYAL: readonly number[] = [THRONE, ...CORNERS];

export const ATTACKER = 1;
export const DEFENDER = 2;
export const KING = 3;

/** Squares by name, `a1 c3`. */
export const at = (names: string): number[] =>
  names
    .split(' ')
    .filter(Boolean)
    .map((name) => POINT_NAMES.indexOf(name));

/** What stands where, from names. */
export function squaresOf(attackers: string, defenders: string, king: string): number[] {
  const squares = POINT_NAMES.map(() => 0);
  for (const p of at(attackers)) squares[p] = ATTACKER;
  for (const p of at(defenders)) squares[p] = DEFENDER;
  for (const p of at(king)) squares[p] = KING;
  return squares;
}

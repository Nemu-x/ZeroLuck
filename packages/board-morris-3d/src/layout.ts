import { boxCorners, type Framing } from '@zeroluck/board-kit-3d';
import { MORRIS_MILLS, type Side } from '@zeroluck/engine';
import { Vector3 } from 'three';

/** World units: neighbouring lines of the board are 1 apart, the playing surface is y = 0. */
export const SLAB = 3.52;
export const FRAME = 0.34;
export const TRAY_HALF_WIDTH = 0.5;
export const TRAY_HALF_LENGTH = 3.62;
export const TRAY_CENTRE = 4.78;
export const TRAY_Y = -0.12;
export const TABLE_Y = -0.52;
const TRAY_PITCH = 0.785;

/** `rows`: trays in front of and behind the board. `columns`: trays at its sides. */
export type Arrangement = 'rows' | 'columns';

export const arrangementFor = (aspect: number): Arrangement => (aspect > 1.2 ? 'columns' : 'rows');

const DIRECTIONS = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
] as const;

export function pointPosition(point: number, flipped: boolean): Vector3 {
  const [x, z] = DIRECTIONS[point % 8] ?? [0, 0];
  const r = (3 - Math.floor(point / 8)) * (flipped ? -1 : 1);
  return new Vector3(x * r, 0, z * r);
}

/** +1 for the tray nearest the viewer (rows) or on the right (columns). */
export const traySign = (side: Side, flipped: boolean) => ((side === 0) === flipped ? -1 : 1);

export function trayPosition(
  side: Side,
  index: number,
  arrangement: Arrangement,
  flipped: boolean,
): Vector3 {
  const sign = traySign(side, flipped);
  const along = (index - 4) * TRAY_PITCH;
  const across = sign * TRAY_CENTRE;
  return arrangement === 'rows'
    ? new Vector3(along, TRAY_Y, across)
    : new Vector3(across, TRAY_Y, -along);
}

/** Every drawn segment between neighbouring points. */
export const EDGES: readonly (readonly [number, number])[] = MORRIS_MILLS.flatMap(
  ([a, b, c]) =>
    [
      [a, b],
      [b, c],
    ] as const,
);

export const areNeighbours = (a: number, b: number) =>
  EDGES.some(([p, q]) => (p === a && q === b) || (p === b && q === a));

/** Complete mills inside a set of points: closing two at once reports five points. */
export const millsWithin = (points: readonly number[]) =>
  MORRIS_MILLS.filter((mill) => mill.every((p) => points.includes(p)));

/** Board and trays, seen a little steeper where the trays lie in front and behind. */
export function framing(arrangement: Arrangement): Framing {
  const long = TRAY_CENTRE + TRAY_HALF_WIDTH + 0.14;
  const short = SLAB + FRAME;
  const [x, z] = arrangement === 'rows' ? [short, long] : [long, short];
  return {
    corners: boxCorners(x, z, TABLE_Y, 0.3),
    elevation: arrangement === 'rows' ? 1.13 : 1.0,
  };
}

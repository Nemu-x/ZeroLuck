import { boxCorners, type Framing } from '@zeroluck/board-kit-3d';
import type { Side } from '@zeroluck/engine';
import { Vector3 } from 'three';

/** Distance between neighbouring points. The playing surface is y = 0. */
export const GAP = 1.5;
export const SLAB = 3.62;
export const FRAME = 0.42;
export const TRAY_HALF_WIDTH = 0.55;
export const TRAY_HALF_LENGTH = 3.82;
export const TRAY_CENTRE = 4.92;
export const TRAY_Y = -0.12;
export const TABLE_Y = -0.56;
/** Goats waiting beside the board are smaller than those on it. */
export const HERD_SCALE = 0.66;
export const PREY_SCALE = 0.86;
export const PREY_PITCH = 1.08;
/** Goats in one row of the herd's tray; there are two rows. */
const HERD_ROW = 10;
const HERD_PITCH = 0.645;

/** `rows`: trays in front of and behind the board. `columns`: trays at its sides. */
export type Arrangement = 'rows' | 'columns';

export const arrangementFor = (aspect: number): Arrangement => (aspect > 1.2 ? 'columns' : 'rows');

/** Points run row by row from a1, which is nearest to the goats' player on the left. */
export function pointPosition(point: number, flipped: boolean): Vector3 {
  const s = flipped ? -GAP : GAP;
  return new Vector3(((point % 5) - 2) * s, 0, (2 - Math.floor(point / 5)) * s);
}

/** +1 for the tray nearest the viewer (rows) or on the right (columns). */
export const traySign = (side: Side, flipped: boolean) => ((side === 0) === flipped ? -1 : 1);

/** Places beside the board: the goats' tray holds the herd, the tigers' tray the prey. */
export function trayPosition(
  tray: 'herd' | 'prey',
  index: number,
  arrangement: Arrangement,
  flipped: boolean,
): Vector3 {
  const sign = traySign(tray === 'herd' ? 0 : 1, flipped);
  const along =
    tray === 'herd'
      ? ((index % HERD_ROW) - (HERD_ROW - 1) / 2) * HERD_PITCH
      : (index - 2) * PREY_PITCH;
  // The herd leaves from the row nearer to the board first.
  const across = tray === 'herd' ? (index < HERD_ROW ? 0.26 : -0.24) : 0;
  return arrangement === 'rows'
    ? new Vector3(along, TRAY_Y, sign * (TRAY_CENTRE + across))
    : new Vector3(sign * (TRAY_CENTRE + across), TRAY_Y, -along);
}

/** Every drawn segment: rows and columns, and diagonals through the even points. */
export const EDGES: readonly (readonly [number, number])[] = Array.from({ length: 25 }, (_, p) => {
  const [x, y] = [p % 5, Math.floor(p / 5)];
  const steps: (readonly [number, number])[] = [
    [1, 0],
    [0, 1],
  ];
  if ((x + y) % 2 === 0) steps.push([1, 1], [-1, 1]);
  return steps
    .map(([dx, dy]) => [x + dx, y + dy] as const)
    .filter(([a, b]) => a >= 0 && a < 5 && b < 5)
    .map(([a, b]) => [p, a + b * 5] as const);
}).flat();

export function framing(arrangement: Arrangement): Framing {
  const long = TRAY_CENTRE + TRAY_HALF_WIDTH + 0.12;
  const short = SLAB + FRAME;
  const [x, z] = arrangement === 'rows' ? [short, long] : [long, short];
  return {
    corners: boxCorners(x, z, TABLE_Y, 0.42),
    elevation: arrangement === 'rows' ? 1.1 : 0.97,
  };
}

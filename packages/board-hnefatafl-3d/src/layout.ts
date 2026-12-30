import { boxCorners, type Framing } from '@zeroluck/board-kit-3d';
import { Vector3 } from 'three';

/**
 * Board units: squares are 1 wide and the men stand on y = 0. The whole board is
 * scaled to fit the shadow camera and the table.
 */
export const FILES = 11;
export const SQUARES = FILES * FILES;
export const HALF = FILES / 2;
export const FRAME = 0.42;
export const SCALE = 0.84;
export const TABLE_Y = -0.42;

export const THRONE = 60;
export const CORNERS = [0, 10, 110, 120] as const;
/** Squares where only the king may stand. */
export const ROYAL = [THRONE, ...CORNERS] as const;

/** a1 is at the bottom left, as the first player sees it. */
export const squarePosition = (square: number) =>
  new Vector3((square % FILES) - 5, 0, 5 - Math.floor(square / FILES));

export const toWorld = (at: Vector3, flipped: boolean) => {
  const scale = flipped ? -SCALE : SCALE;
  return new Vector3(at.x * scale, at.y * SCALE, at.z * scale);
};

/** Seen steeper in tall viewports, where width decides the size of the squares. */
export function framing(aspect: number): Framing {
  const side = (HALF + FRAME) * SCALE;
  return {
    corners: boxCorners(side, side, TABLE_Y, 0.3),
    elevation: aspect > 1.15 ? 0.98 : 1.08,
  };
}

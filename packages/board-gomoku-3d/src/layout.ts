import { boxCorners, type Framing } from '@zeroluck/board-kit-3d';
import type { Side } from '@zeroluck/engine';
import { Vector3 } from 'three';

export const SIZE = 15;
/** Distance between neighbouring lines. The playing surface is y = 0. */
export const GAP = 0.47;
/** Half the width of the ruled field, of the flat top and of the whole block. */
export const FIELD = (GAP * (SIZE - 1)) / 2;
export const TOP = FIELD + GAP * 0.66;
export const EDGE = 0.11;
export const TABLE_Y = -0.78;
export const STONE_RADIUS = GAP * 0.465;
export const STONE_HEIGHT = 0.19;

export const BOWL_RADIUS = 1.12;
export const BOWL_Y = TABLE_Y;
/** Height at which stones lie in a bowl. */
export const BOWL_FILL = 0.52;

/**
 * Bowls stand in front and behind on tall screens and at the sides on wide ones.
 * In between they would shrink the board, so they are left out.
 */
export type Arrangement = 'rows' | 'columns' | 'bare';

export const arrangementFor = (aspect: number): Arrangement =>
  aspect > 1.45 ? 'columns' : aspect < 0.66 ? 'rows' : 'bare';

/** Cells run row by row from a15, far left for the first player. */
export function cellPosition(cell: number, flipped: boolean): Vector3 {
  const s = flipped ? -GAP : GAP;
  return new Vector3(((cell % SIZE) - 7) * s, 0, (Math.floor(cell / SIZE) - 7) * s);
}

/** +1 for the side nearest the viewer (rows) or on the right (columns). */
export const sideSign = (side: Side, flipped: boolean) => ((side === 0) === flipped ? -1 : 1);

export function bowlPosition(side: Side, arrangement: Arrangement, flipped: boolean): Vector3 {
  const sign = sideSign(side, flipped);
  const away = TOP + EDGE + BOWL_RADIUS + 0.22;
  // Each player's bowl is by the right hand, so the two stand diagonally.
  return arrangement === 'rows'
    ? new Vector3(sign * (TOP - BOWL_RADIUS - 0.75), BOWL_Y, sign * away)
    : new Vector3(sign * away, BOWL_Y, sign * (TOP - BOWL_RADIUS));
}

export function framing(arrangement: Arrangement): Framing {
  const board = TOP + EDGE + 0.04;
  const corners = boxCorners(board, board, TABLE_Y * 0.7, 0.12);
  if (arrangement !== 'bare') {
    // The bowls' own outline, not a box round everything: a tall screen then
    // gives its whole width to the board.
    for (const side of [0, 1] as const) {
      const { x, z } = bowlPosition(side, arrangement, false);
      for (const corner of boxCorners(BOWL_RADIUS, BOWL_RADIUS, TABLE_Y * 0.6, 0.08)) {
        corners.push(corner.add(new Vector3(x, 0, z)));
      }
    }
  }
  return {
    corners,
    // Steep, so that cells far away are as easy to hit as near ones.
    elevation: arrangement === 'columns' ? 1.08 : 1.38,
  };
}

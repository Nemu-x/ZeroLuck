import { boxCorners, type Framing, frameCamera } from '@zeroluck/board-kit-3d';
import { PerspectiveCamera, Vector3 } from 'three';

/**
 * Board units: neighbouring points of a rank are 1 apart and the men stand on
 * y = 0. Files run along x, the first player sits at +z. The whole board is then
 * scaled, and turned a quarter in tall viewports.
 */
export const FILES = 9;
export const RANKS = 5;
export const POINTS = FILES * RANKS;
export const MARGIN = 0.72;
export const HALF_X = (FILES - 1) / 2 + MARGIN;
export const HALF_Z = (RANKS - 1) / 2 + MARGIN;
export const FRAME = 0.36;
export const SCALE = 1.1;
export const TABLE_Y = -0.44;

/** a1 is at the bottom left, as the first player sees it. */
export const pointPosition = (point: number) =>
  new Vector3((point % FILES) - 4, 0, 2 - Math.floor(point / FILES));

/** Strong points have diagonals. */
export const isStrong = (point: number) => ((point % FILES) + Math.floor(point / FILES)) % 2 === 0;

/** The step between two points joined by a line, or null. */
export function stepBetween(a: number, b: number): readonly [number, number] | null {
  const dx = (b % FILES) - (a % FILES);
  const dy = Math.floor(b / FILES) - Math.floor(a / FILES);
  if (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) return null;
  return dx !== 0 && dy !== 0 && !isStrong(a) ? null : [dx, dy];
}

/** Every straight line of the board, end to end. */
export const LINES: readonly (readonly [number, number])[] = (() => {
  const lines: (readonly [number, number])[] = [];
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ] as const) {
    const next = (p: number) => {
      const [x, y] = [(p % FILES) + dx, Math.floor(p / FILES) + dy];
      const inside = x >= 0 && x < FILES && y >= 0 && y < RANKS;
      return inside && stepBetween(p, y * FILES + x) ? y * FILES + x : null;
    };
    const reached = new Set(Array.from({ length: POINTS }, (_, p) => next(p)));
    for (let p = 0; p < POINTS; p++) {
      if (reached.has(p) || next(p) === null) continue;
      let end = p;
      for (let q = next(p); q !== null; q = next(q)) end = q;
      lines.push([p, end]);
    }
  }
  return lines;
})();

/** How the board lies on the table. `turned`: a quarter clockwise, rank 1 on the left. */
export interface Stand {
  readonly turned: boolean;
  readonly flipped: boolean;
}

export const standAngle = ({ turned, flipped }: Stand) =>
  (turned ? -Math.PI / 2 : 0) + (flipped ? Math.PI : 0);

export const toWorld = (at: Vector3, stand: Stand) =>
  at.clone().multiplyScalar(SCALE).applyAxisAngle(new Vector3(0, 1, 0), standAngle(stand));

export function framing(turned: boolean): Framing {
  const [x, z] = [(HALF_X + FRAME) * SCALE, (HALF_Z + FRAME) * SCALE];
  return {
    corners: turned ? boxCorners(z, x, TABLE_Y, 0.25) : boxCorners(x, z, TABLE_Y, 0.25),
    elevation: turned ? 1.14 : 1.02,
  };
}

/** Whether a quarter turn brings the points further apart on screen. */
export function turnedFor(aspect: number): boolean {
  const camera = new PerspectiveCamera(26);
  const distance = (turned: boolean) => {
    frameCamera(camera, aspect, framing(turned), { azimuth: 0, tilt: 0 });
    return camera.position.length();
  };
  return distance(true) < distance(false);
}

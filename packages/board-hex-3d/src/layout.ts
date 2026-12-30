import { frameCamera, type Framing } from '@zeroluck/board-kit-3d';
import type { Side } from '@zeroluck/engine';
import { PerspectiveCamera, Vector2, Vector3 } from 'three';

/**
 * Board units: neighbouring cells are 1 apart and the stones stand on y = 0.
 * Cells are pointy-topped, the first player's sides run along x. The whole
 * board is then scaled and turned to suit the viewport.
 */
export const ROW = Math.sqrt(3) / 2;
/** From the centre of a cell to its corners. */
export const CORNER = 1 / Math.sqrt(3);
/** Width of the owned edges and of the wooden frame around them. */
export const BORDER = 0.41;
export const FRAME = 0.2;
export const TABLE_Y = -0.4;
/** The shadow camera and the table are made for boards of about this radius. */
const RADIUS = 6.7;

/** Clockwise turns of the board that suit wide, square and tall viewports. */
export const TURNS = [0, Math.PI / 12, Math.PI / 6] as const;

const middle = (size: number) => [(size - 1) * 0.75, ((size - 1) * ROW) / 2] as const;

export function cellPosition(cell: number, size: number): Vector3 {
  const [c, r] = [cell % size, Math.floor(cell / size)];
  const [x, z] = middle(size);
  return new Vector3(c + r / 2 - x, 0, r * ROW - z);
}

/** Column and row change places. */
export const mirrorCell = (cell: number, size: number) =>
  (cell % size) * size + Math.floor(cell / size);

export function neighbours(cell: number, size: number): number[] {
  const [c, r] = [cell % size, Math.floor(cell / size)];
  return (
    [
      [c - 1, r],
      [c + 1, r],
      [c, r - 1],
      [c, r + 1],
      [c + 1, r - 1],
      [c - 1, r + 1],
    ] as const
  )
    .filter(([x, y]) => x >= 0 && y >= 0 && x < size && y < size)
    .map(([x, y]) => y * size + x);
}

/** Rounds off the two sharp corners of the rhombus: distance of the cut from the corner cell. */
const CUT = CORNER + BORDER * 1.1;
const OUT = CORNER + BORDER;

/** Along the sharp corner's diagonal, away from the board. */
const SHARP = new Vector2(-ROW, -0.5);

const cutPoint = () => new Vector2((CUT - OUT / 2) / -ROW, -OUT);

/** The top edge: follows the cells inside, straight outside. In board units, y down the board. */
function topEdge(size: number): Vector2[] {
  const points: Vector2[] = [];
  for (let c = 0; c < size; c++) {
    points.push(new Vector2(c - 0.5, -CORNER / 2), new Vector2(c, -CORNER));
  }
  points.push(new Vector2(size - 0.75, -CORNER * 0.75));
  points.push(new Vector2(size - 1 + (0.5 * OUT) / ROW, -OUT));
  points.push(cutPoint(), SHARP.clone().multiplyScalar(CUT));
  return points;
}

/** Reflection in the long diagonal, which swaps the players' edges. */
export const reflect = (p: Vector2) =>
  new Vector2(p.x / 2 + p.y * ROW, p.x * ROW - p.y / 2);

const centred = (size: number) => {
  const [x, y] = middle(size);
  return (p: Vector2) => new Vector2(p.x - x, p.y - y);
};

/** Outlines of a player's two edges, around the centre of the board. */
export function ownedEdges(side: Side, size: number): readonly [Vector2[], Vector2[]] {
  const near = topEdge(size)
    .map((p) => (side === 0 ? p : reflect(p)))
    .map(centred(size));
  return [near, near.map((p) => p.clone().negate())];
}

/** Ends of the lamp along a player's first edge; the second is opposite. */
export function lampLine(side: Side, size: number): readonly [Vector2, Vector2] {
  const ends = [
    cutPoint().add(new Vector2(0.12, 0)),
    new Vector2(size - 1 + (0.5 * OUT) / ROW - 0.12, -OUT),
  ].map((p) => centred(size)(side === 0 ? p : reflect(p)));
  return ends as [Vector2, Vector2];
}

/** The six corners where the owned edges end and the frame begins, clockwise from above. */
export function rim(size: number): Vector2[] {
  const place = centred(size);
  const top = [cutPoint(), new Vector2(size - 1 + (0.5 * OUT) / ROW, -OUT)].map(place);
  const cut = place(reflect(cutPoint()));
  const [a, b] = top as [Vector2, Vector2];
  return [a, b, cut.clone().negate(), a.clone().negate(), b.clone().negate(), cut];
}

export const scaleFor = (size: number) =>
  RADIUS / (Math.max(...rim(size).map((p) => p.length())) + FRAME);

/** Where the board stands: its size on the table and its turn. */
export interface Stand {
  readonly size: number;
  readonly turn: number;
  readonly flipped: boolean;
}

export const standAngle = ({ turn, flipped }: Stand) => (flipped ? Math.PI : 0) - turn;

export const toWorld = (at: Vector3, stand: Stand) =>
  at
    .clone()
    .multiplyScalar(scaleFor(stand.size))
    .applyAxisAngle(new Vector3(0, 1, 0), standAngle(stand));

export function framing(stand: Stand): Framing {
  const grow = 1 + FRAME / BORDER / stand.size;
  const corners = rim(stand.size).flatMap((p) => {
    const out = p.clone().multiplyScalar(grow);
    const low = toWorld(new Vector3(out.x, 0, out.y), stand);
    return [low.clone().setY(TABLE_Y), low.setY(0.2)];
  });
  return { corners, elevation: 1.06 + stand.turn * 0.22 };
}

/** The turn that makes cells largest on screen. */
export function turnFor(aspect: number, size: number): number {
  const camera = new PerspectiveCamera(26);
  let best = 0;
  let largest = 0;
  for (const turn of TURNS) {
    const stand = { size, turn, flipped: false };
    frameCamera(camera, aspect, framing(stand), { azimuth: 0, tilt: 0 });
    const zoom = 1 / camera.position.length();
    // Only turn for a real gain: a straight board is easier to read.
    if (zoom > largest * 1.02) [best, largest] = [turn, zoom];
  }
  return best;
}

import type { Framing } from '@zeroluck/board-kit-3d';
import { Vector3 } from 'three';

/**
 * Board units: cells are 1 wide. The five levels hang one step above each other like
 * the flights of a staircase, turning left and right, so that the camera sees every
 * cell of every level. How they are fanned out depends on the shape of the viewport;
 * the heights always rise from A to E.
 */
export const SIDE = 5;
export const LEVELS = 5;
export const CELLS = SIDE * SIDE * LEVELS;

/** Rim around the cells of a plate, and the sloping lip in front that carries its letter. */
export const RIM = 0.075;
export const LIP = 0.37;
/** Height of a plate. */
export const THICK = 0.17;
/** Free space between plates as the player sees it. */
const GAP = 0.1;
/** The same between a plate and the one above it in its column: the heads in the last rank have to show. */
const HEADS = 0.5;
/** The same beside the plates of a straight flight, whose edges run aslant past each other. */
const SLANT = 0.42;
/** Field of view of the kit's camera, in degrees. */
const FOV = 26;
/** Room for the tallest piece. */
const HEADROOM = 1.24;
/** The kit leaves a margin around what it frames; this gives most of it back. */
const SHRINK = 0.972;
/** What the shadow camera and the table have room for. */
const REACH = 6.6;

export const levelOf = (cell: number) => Math.floor(cell / (SIDE * SIDE));
export const rankOf = (cell: number) => Math.floor(cell / SIDE) % SIDE;
export const fileOf = (cell: number) => cell % SIDE;

/** How the plates stand for one shape of viewport. */
export interface Stand {
  /** Middle of each plate's surface, from A to E. */
  readonly levels: readonly Vector3[];
  /** One straight flight of stairs instead of two winding columns. */
  readonly flight: boolean;
  /** Length of a cell from front to back. */
  readonly depth: number;
  /** World units per board unit. The table is at y = 0. */
  readonly scale: number;
  readonly framing: Framing;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));

export function standFor(aspect: number): Stand {
  // Wide viewports have room for one straight flight of stairs, where a step up looks the
  // same from every level. Elsewhere the stairs wind in two columns, which keeps the cells large.
  const flight = aspect > 1.5;
  const elevation = flight ? 0.96 : mix(1.08, 1, (aspect - 0.7) / 0.4);
  const [sin, cos] = [Math.sin(elevation), Math.cos(elevation)];
  const width = SIDE + 2 * RIM;
  const [columns, rows] = flight ? [LEVELS, 1] : [2, 3];
  const beside = flight ? SLANT : GAP;

  // Heights and lengths as they appear on the screen, in board units.
  const across = columns * (width + beside) - beside;
  const tall = (depth: number) => (SIDE * depth + RIM + LIP) * sin + THICK * cos;
  const spare = across / aspect - HEADROOM * cos;
  // On a tall phone the width decides. Longer cells then look square again from above,
  // even in the last rank, and what is still left goes between the plates.
  const fitting = (((spare - (rows - 1) * HEADS) / rows - THICK * cos) / sin - RIM - LIP) / SIDE;
  const depth = Math.min(1.09 / sin, Math.max(1, fitting));
  const left = spare - rows * tall(depth);
  const step = flight
    ? Math.min(2.4, Math.max(1.2, left / (LEVELS - 1)))
    : (tall(depth) + Math.min(0.8, Math.max(HEADS, left / (rows - 1)))) / 2;
  // Along the plane of the picture, so that all levels look the same size.
  const rise = step * cos;
  const high = tall(depth) + HEADROOM * cos + step * (LEVELS - 1);
  const far = Math.max(high, across / aspect) / 2 / Math.tan((FOV * Math.PI) / 360);
  const camera = new Vector3(0, sin, cos).multiplyScalar(far);

  const middle = (LEVELS - 1) / 2;
  const levels = Array.from({ length: LEVELS }, (_, level) => {
    const y = (level - middle) * rise;
    const up = (level - middle) * step;
    // Where the ray through this place in the picture passes the height of the level.
    const ray = new Vector3(0, up * cos, -up * sin).sub(camera);
    const reach = (y - camera.y) / ray.y;
    // Plates nearer to the camera look larger and need more room.
    const room = width + beside * reach;
    const right = flight ? (level - middle) * room : (level % 2 ? 0.5 : -0.5) * room;
    return camera.clone().addScaledVector(ray, reach).setX(right);
  });
  const extent = (at: Vector3) =>
    Math.max(Math.abs(at.x) + width / 2, Math.abs(at.z) + (SIDE / 2) * depth + LIP);
  const scale = REACH / Math.max(...levels.map(extent));
  for (const at of levels) at.y += middle * rise + 0.75;

  const corners = levels.flatMap((at) =>
    [-1, 1].flatMap((side) => {
      const x = at.x + (side * width) / 2;
      const [near, far] = [at.z + (SIDE / 2) * depth, at.z - (SIDE / 2) * depth];
      return [
        new Vector3(x, at.y - THICK, near + LIP),
        new Vector3(x, at.y, far - RIM),
        new Vector3(x - side * 0.45, at.y + HEADROOM, far + depth / 2),
      ];
    }),
  );
  const heart = corners.reduce((sum, at) => sum.add(at), new Vector3()).divideScalar(corners.length);
  return {
    levels,
    flight,
    depth,
    scale,
    framing: {
      corners: corners.map((at) => at.lerp(heart, 1 - SHRINK).multiplyScalar(scale)),
      elevation,
    },
  };
}

/**
 * Middle of a cell in board units. Turning the board turns every plate where it
 * hangs: A stays the lowest level for both players.
 */
export function cellPosition(cell: number, { levels, depth }: Stand, flipped: boolean): Vector3 {
  const way = flipped ? -1 : 1;
  const at = levels[levelOf(cell)] as Vector3;
  return new Vector3(
    at.x + way * (fileOf(cell) - 2),
    at.y,
    at.z - way * (rankOf(cell) - 2) * depth,
  );
}

/** A step from one level to another, as a line of light shows it. */
export interface Leg {
  readonly from: number;
  readonly to: number;
  /** The target this leg leads to, itself or further on. */
  readonly way: readonly number[];
}

const divisor = (a: number, b: number): number => (b === 0 ? a : divisor(b, a % b));

/**
 * The steps from `origin` that change the level, cell by cell along each line of
 * `targets`. Pure geometry: a target that a straight line reaches through other
 * targets hangs on the one before it, any other directly on the origin.
 */
export function legs(origin: number, targets: Iterable<number>): Leg[] {
  const wanted = new Set(targets);
  const before = new Map<number, number>();
  for (const to of wanted) {
    if (levelOf(to) === levelOf(origin)) continue;
    const d = [fileOf(to) - fileOf(origin), rankOf(to) - rankOf(origin), levelOf(to) - levelOf(origin)] as const;
    const steps = d.map(Math.abs).reduce(divisor);
    const step = (d[0] + d[1] * SIDE + d[2] * SIDE * SIDE) / steps;
    before.set(to, steps > 1 && wanted.has(to - step) ? to - step : origin);
  }
  const ways = new Map<number, number[]>();
  for (const end of before.keys()) {
    for (let at: number | undefined = end; at !== undefined && at !== origin; at = before.get(at)) {
      ways.set(at, [...(ways.get(at) ?? []), end]);
    }
  }
  return [...before].map(([to, from]) => ({ from, to, way: ways.get(to) ?? [] }));
}

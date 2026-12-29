import { MORRIS_MILLS, type Side } from '@zeroluck/engine';
import { PerspectiveCamera, Vector3 } from 'three';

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

function extent(arrangement: Arrangement): Vector3[] {
  const long = TRAY_CENTRE + TRAY_HALF_WIDTH + 0.14;
  const short = SLAB + FRAME;
  const [x, z] = arrangement === 'rows' ? [short, long] : [long, short];
  return [-x, x].flatMap((cx) =>
    [-z, z].flatMap((cz) => [TABLE_Y, 0.3].map((y) => new Vector3(cx, y, cz))),
  );
}

export interface Orbit {
  readonly azimuth: number;
  readonly tilt: number;
}

export const ORBIT_LIMIT: Orbit = { azimuth: 0.5, tilt: 0.24 };

/** Places the camera so that board and trays fill the viewport and always stay inside it. */
export function frameCamera(
  camera: PerspectiveCamera,
  aspect: number,
  arrangement: Arrangement,
  orbit: Orbit,
) {
  const elevation = (arrangement === 'rows' ? 1.13 : 1.0) + orbit.tilt;
  const direction = new Vector3(
    Math.sin(orbit.azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(orbit.azimuth) * Math.cos(elevation),
  );
  camera.aspect = aspect;
  camera.updateProjectionMatrix();

  const corners = extent(arrangement);
  const target = new Vector3();
  const up = new Vector3();
  const right = new Vector3();
  const margin = 0.955;
  let distance = 24;
  for (let i = 0; i < 12; i++) {
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const corner of corners) {
      const p = corner.clone().project(camera);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const half = Math.tan((camera.fov * Math.PI) / 360) * distance;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    target.addScaledVector(right, ((minX + maxX) / 2) * half * aspect);
    target.addScaledVector(up, ((minY + maxY) / 2) * half);
    distance *= Math.max(maxX - minX, maxY - minY) / 2 / margin;
  }
  camera.position.copy(target).addScaledVector(direction, distance);
  camera.lookAt(target);
  camera.near = distance * 0.3;
  camera.far = distance * 4;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

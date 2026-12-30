import { type PerspectiveCamera, Vector3 } from 'three';

export interface Orbit {
  readonly azimuth: number;
  readonly tilt: number;
}

export const ORBIT_LIMIT: Orbit = { azimuth: 0.5, tilt: 0.24 };

/** What must be visible, and the height of the camera above the horizon at rest, in radians. */
export interface Framing {
  readonly corners: readonly Vector3[];
  readonly elevation: number;
}

/** Corners of a box centred on the board's axis. */
export const boxCorners = (x: number, z: number, low: number, high: number): Vector3[] =>
  [-x, x].flatMap((cx) =>
    [-z, z].flatMap((cz) => [low, high].map((y) => new Vector3(cx, y, cz))),
  );

/** Places the camera so that `corners` fill the viewport and always stay inside it. */
export function frameCamera(
  camera: PerspectiveCamera,
  aspect: number,
  { corners, elevation: rest }: Framing,
  orbit: Orbit,
) {
  // Never quite overhead, where the camera would lose its sense of up.
  const elevation = Math.min(1.5, rest + orbit.tilt);
  const direction = new Vector3(
    Math.sin(orbit.azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(orbit.azimuth) * Math.cos(elevation),
  );
  camera.aspect = aspect;
  camera.updateProjectionMatrix();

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

import { round } from '@zeroluck/board-kit-3d';
import { type BufferGeometry, CylinderGeometry, LatheGeometry, TorusGeometry, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Outline = readonly (readonly [number, number])[];

/** Turns a profile of (radius, height), listed from the top centre outward and down. */
const turned = (profile: Outline, segments: number) =>
  new LatheGeometry(
    [...profile].reverse().map(([r, y]) => new Vector2(r, y)),
    segments,
  );

/** Round foot under a goat. */
export const goatFoot = (segments: number) =>
  turned(
    [
      [0, 0.045],
      [0.29, 0.045],
      [0.315, 0.038],
      [0.325, 0.022],
      [0.318, 0.004],
    ],
    segments,
  );

/** Eight-sided foot under a tiger, with hard facets. */
export function tigerFoot(): BufferGeometry {
  const foot = turned(
    [
      [0, 0.06],
      [0.46, 0.06],
      [0.49, 0.045],
      [0.515, 0.02],
      [0.515, 0.003],
    ],
    8,
  );
  foot.rotateY(Math.PI / 8);
  const faceted = foot.toNonIndexed();
  foot.dispose();
  faceted.computeVertexNormals();
  return faceted;
}

/** Brass stud where lines meet: a small dish that a hint can fill with light. */
export const stud = (segments: number) =>
  turned(
    [
      [0.092, 0.003],
      [0.1, 0.014],
      [0.116, 0.02],
      [0.138, 0.018],
      [0.152, 0.01],
      [0.158, 0.001],
    ],
    segments,
  );

/** Domed boss that covers a mitred corner of the frame. */
export function boss(segments: number): BufferGeometry {
  const dome = round(0, 0.02, 0.085, Math.PI / 2, 0.2, 5).map((p) => [Math.max(0, p.x), p.y] as const);
  return turned(
    [...dome, [0.1, 0.035], [0.125, 0.045], [0.15, 0.035], [0.165, 0.012], [0.166, -0.01]],
    segments,
  );
}

/** A small oil lamp. */
export const lampBowl = (segments: number) =>
  turned(
    [
      [0, 0.055],
      [0.1, 0.07],
      [0.145, 0.115],
      [0.165, 0.122],
      [0.172, 0.108],
      [0.13, 0.045],
      [0.075, 0.02],
      [0.1, 0],
    ],
    segments,
  );

export const flame = (segments: number) =>
  turned(
    [
      [0, 0.36],
      [0.018, 0.29],
      [0.048, 0.2],
      [0.072, 0.12],
      [0.064, 0.05],
      [0.028, 0.008],
      [0, 0],
    ],
    segments,
  );

/** Palisade that shuts a tiger in: posts under a ring. */
export function cage(segments: number): BufferGeometry {
  const [radius, height, posts] = [0.66, 0.24, 16];
  const parts: BufferGeometry[] = [
    new TorusGeometry(radius, 0.024, 6, segments).rotateX(Math.PI / 2).translate(0, height, 0),
    new TorusGeometry(radius, 0.018, 6, segments).rotateX(Math.PI / 2).translate(0, 0.014, 0),
  ];
  for (let i = 0; i < posts; i++) {
    const a = ((i + 0.5) / posts) * Math.PI * 2;
    parts.push(
      new CylinderGeometry(0.014, 0.018, height, 6).translate(
        Math.cos(a) * radius,
        height / 2,
        Math.sin(a) * radius,
      ),
    );
  }
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

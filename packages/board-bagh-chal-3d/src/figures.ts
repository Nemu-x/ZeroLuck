import type { BufferGeometry } from 'three';
import { carve, ellipsoid, type Field, limb, mesh, mirrored, tube, union } from '@zeroluck/board-kit-3d/sculpt';

/** Figures stand on y = 0 and look along +z. Grid cells from coarse to fine. */
export type Detail = 'low' | 'medium' | 'high';
const TIGER_CELL: Record<Detail, number> = { low: 0.046, medium: 0.032, high: 0.023 };
const GOAT_CELL: Record<Detail, number> = { low: 0.044, medium: 0.03, high: 0.022 };

/** A crouching tiger, low and long, with a broad head and a raised tail. */
export function tiger(detail: Detail): BufferGeometry {
  const trunk = union(
    [
      ellipsoid([0, 0.31, -0.14], [0.2, 0.185, 0.4]),
      mirrored(ellipsoid([0.1, 0.3, 0.16], [0.155, 0.2, 0.2])),
      mirrored(ellipsoid([0.155, 0.23, -0.36], [0.125, 0.2, 0.2])),
      mirrored(limb([0.17, 0.2, 0.2], [0.185, 0.07, 0.44], 0.085, 0.07)),
      mirrored(limb([0.23, 0.1, -0.34], [0.265, 0.055, -0.08], 0.075, 0.06)),
      limb([0, 0.36, 0.1], [0, 0.46, 0.32], 0.17, 0.15),
    ],
    0.09,
  );
  const paws = mirrored(
    union(
      [
        ellipsoid([0.19, 0.055, 0.5], [0.095, 0.06, 0.11]),
        ellipsoid([0.27, 0.05, -0.02], [0.08, 0.05, 0.1]),
      ],
      0.02,
    ),
  );
  const skull = union(
    [
      ellipsoid([0, 0.54, 0.38], [0.215, 0.185, 0.18]),
      mirrored(ellipsoid([0.15, 0.48, 0.36], [0.115, 0.14, 0.085])),
      mirrored(ellipsoid([0.05, 0.47, 0.545], [0.07, 0.06, 0.065])),
      ellipsoid([0, 0.535, 0.5], [0.06, 0.06, 0.1]),
      ellipsoid([0, 0.415, 0.5], [0.06, 0.04, 0.07]),
    ],
    0.06,
  );
  const eyes = mirrored(ellipsoid([0.095, 0.572, 0.555], [0.04, 0.03, 0.05]));
  const mouth = ellipsoid([0, 0.438, 0.585], [0.085, 0.011, 0.06]);
  const ears = mirrored(
    carve(
      ellipsoid([0.155, 0.715, 0.32], [0.075, 0.08, 0.045]),
      ellipsoid([0.165, 0.725, 0.36], [0.045, 0.05, 0.035]),
      0.02,
    ),
  );
  const tail = tube(
    [
      [0, 0.34, -0.5],
      [0.1, 0.27, -0.68],
      [0.33, 0.28, -0.66],
      [0.45, 0.4, -0.46],
      [0.4, 0.56, -0.3],
      [0.3, 0.6, -0.31],
    ],
    0.055,
    0.05,
  );
  const head = union([carve(carve(skull, eyes, 0.02), mouth, 0.02), ears], 0.03);
  const whole = union([union([trunk, paws], 0.03), head, tail], 0.035);
  return mesh(whole, [-0.42, -0.03, -0.8], [0.56, 0.84, 0.68], TIGER_CELL[detail]);
}

/** A goat at rest with its head up. The horns are a separate body of brass. */
export function goat(detail: Detail): BufferGeometry {
  const whole = union(
    [
      ellipsoid([0, 0.19, -0.08], [0.175, 0.165, 0.26]),
      ellipsoid([0, 0.2, -0.23], [0.165, 0.165, 0.15]),
      ellipsoid([0, 0.22, 0.1], [0.14, 0.165, 0.13]),
      mirrored(limb([0.12, 0.07, -0.2], [0.17, 0.05, 0.02], 0.06, 0.035)),
      mirrored(limb([0.09, 0.08, 0.12], [0.1, 0.045, 0.27], 0.05, 0.036)),
      limb([0, 0.28, 0.1], [0, 0.5, 0.19], 0.115, 0.08),
      limb([0, 0.55, 0.19], [0, 0.47, 0.385], 0.087, 0.05),
      limb([0, 0.42, 0.35], [0, 0.31, 0.36], 0.03, 0.012),
      mirrored(limb([0.07, 0.55, 0.17], [0.2, 0.49, 0.17], 0.028, 0.026)),
      limb([0, 0.32, -0.35], [0, 0.39, -0.39], 0.035, 0.025),
    ],
    0.05,
  );
  return mesh(whole, [-0.26, -0.03, -0.46], [0.26, 0.68, 0.48], GOAT_CELL[detail]);
}

export function horns(detail: Detail): BufferGeometry {
  const horn: Field = mirrored(
    tube(
      [
        [0.04, 0.58, 0.2],
        [0.075, 0.72, 0.13],
        [0.14, 0.77, -0.02],
        [0.215, 0.7, -0.15],
        [0.265, 0.58, -0.17],
      ],
      0.043,
      0.018,
    ),
  );
  return mesh(horn, [-0.33, 0.5, -0.26], [0.33, 0.84, 0.3], GOAT_CELL[detail] * 0.8);
}

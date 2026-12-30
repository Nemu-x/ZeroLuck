import {
  carve,
  ellipsoid,
  type Field,
  limb,
  mesh,
  mirrored,
  tube,
  union,
} from '@zeroluck/board-kit-3d/sculpt';
import type { BufferGeometry } from 'three';

/** Heads stand on their foot at y = 0.12 and look along +z. `cell` is the grid they are cut on. */

/** A stocky horse with a bowed head and a hogged mane. */
export function knightHead(cell: number): BufferGeometry {
  const neck = union(
    [
      ellipsoid([0, 0.2, -0.02], [0.19, 0.13, 0.2]),
      tube(
        [
          [0, 0.18, -0.06],
          [0, 0.42, -0.11],
          [0, 0.62, -0.04],
          [0, 0.66, 0.08],
        ],
        0.175,
        0.115,
      ),
    ],
    0.08,
  );
  const mane: Field = (x, y, z) => {
    const r = Math.hypot(y - 0.42, z - 0.02);
    // A crest around the back of the neck, notched so that it reads as hair.
    const notch = 0.012 * Math.sin(Math.atan2(y - 0.42, z - 0.02) * 22);
    const ring = Math.max(Math.abs(r - 0.265) - 0.055 - notch, z - 0.1, 0.24 - y);
    return Math.max(ring, Math.abs(x) - 0.045);
  };
  const head = union(
    [
      limb([0, 0.63, 0.06], [0, 0.45, 0.29], 0.115, 0.075),
      mirrored(ellipsoid([0.055, 0.6, 0.07], [0.075, 0.105, 0.1])),
      ellipsoid([0, 0.43, 0.31], [0.078, 0.072, 0.075]),
    ],
    0.05,
  );
  const ears = mirrored(limb([0.06, 0.72, 0.02], [0.085, 0.85, 0.0], 0.043, 0.014));
  const eyes = mirrored(ellipsoid([0.125, 0.625, 0.125], [0.035, 0.026, 0.034]));
  const mouth = ellipsoid([0, 0.405, 0.375], [0.12, 0.013, 0.07]);
  const body = union([neck, carve(carve(head, eyes, 0.02), mouth, 0.02), ears], 0.045);
  return mesh(union([body, mane], 0.015), [-0.24, 0.09, -0.34], [0.24, 0.92, 0.44], cell);
}

/** A slender horse with its head held high and a mane that flies. The horn is a part of its own. */
export function unicornHead(cell: number): BufferGeometry {
  const neck = union(
    [
      ellipsoid([0, 0.2, 0], [0.165, 0.12, 0.17]),
      tube(
        [
          [0, 0.18, 0.02],
          [0, 0.44, -0.04],
          [0, 0.7, -0.1],
          [0, 0.88, -0.02],
        ],
        0.15,
        0.095,
      ),
    ],
    0.08,
  );
  const head = union(
    [
      limb([0, 0.87, 0.0], [0, 0.72, 0.26], 0.1, 0.062),
      mirrored(ellipsoid([0.045, 0.84, 0.02], [0.065, 0.09, 0.09])),
      ellipsoid([0, 0.7, 0.28], [0.063, 0.06, 0.065]),
    ],
    0.045,
  );
  const locks = [0.9, 0.74, 0.58, 0.42].map((y, i) =>
    tube(
      [
        [0, y, -0.1 - 0.012 * i],
        [0.02 * (i % 2 ? 1 : -1), y + 0.03, -0.22],
        [0.03 * (i % 2 ? 1 : -1), y - 0.07, -0.33 + 0.03 * i],
      ],
      0.062,
      0.018,
      3,
    ),
  );
  const ears = mirrored(limb([0.055, 0.95, -0.02], [0.085, 1.06, -0.06], 0.036, 0.012));
  const eyes = mirrored(ellipsoid([0.108, 0.86, 0.07], [0.03, 0.023, 0.03]));
  const body = union([neck, carve(head, eyes, 0.02), ears], 0.04);
  return mesh(union([body, ...locks], 0.03), [-0.22, 0.09, -0.4], [0.22, 1.1, 0.4], cell);
}

/** A mitre: a pointed drop with a deep cleft across its top, two peaks when seen from above. */
export function mitre(cell: number): BufferGeometry {
  const drop: Field = (x, y, z) => {
    const t = Math.min(1, Math.max(0, (y - 0.5) / 0.6));
    // Widest low down, drawn to a point at the top.
    const r = 0.25 * Math.sqrt(Math.max(0, 1 - ((t - 0.3) / 0.7) ** 2)) * (1 - 0.3 * Math.max(0, t - 0.3));
    const side = (Math.hypot(x, z) - r) * 0.72;
    return Math.max(side, 0.48 - y, y - 1.1);
  };
  // The cleft leans towards the player, who looks right into it.
  const cleft: Field = (_, y, z) =>
    Math.max(Math.abs(z * 0.88 - (y - 0.84) * 0.47) - 0.026 - 0.11 * Math.max(0, y - 0.7), 0.68 - y);
  return mesh(carve(drop, cleft, 0.02), [-0.3, 0.44, -0.3], [0.3, 1.14, 0.3], cell);
}

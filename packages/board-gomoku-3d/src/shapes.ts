import { type BufferGeometry, LatheGeometry, Vector2 } from 'three';
import { BOWL_RADIUS, STONE_HEIGHT, STONE_RADIUS } from './layout';

const turned = (profile: readonly (readonly [number, number])[], segments: number) =>
  new LatheGeometry(
    [...profile].reverse().map(([r, y]) => new Vector2(r, y)),
    segments,
  );

/** Height of a lens at a distance from its axis, above its own foot. */
export const crown = (r: number, sign = 1) => {
  const t = Math.min(1, r / STONE_RADIUS);
  return STONE_HEIGHT / 2 + (sign * STONE_HEIGHT * Math.sqrt(1 - t ** 2.35)) / 2;
};

/**
 * A lens-shaped stone. `ringed` cuts a groove into its crown: the second
 * player's stones can be told by it without their colour.
 */
export function stone(segments: number, ringed: boolean): BufferGeometry {
  const steps = segments > 40 ? 14 : 8;
  const cut = ringed ? [0.4, 0.44, 0.5, 0.55, 0.6] : [];
  const radii = [
    ...Array.from({ length: steps }, (_, i) => Math.sin(((i + 0.0) / steps) * (Math.PI / 2))),
    ...cut,
    0.985,
  ].sort((a, b) => a - b);
  const top = radii.map((t) => {
    const depth = ringed && t > 0.42 && t < 0.58 ? 0.016 : 0;
    return [t * STONE_RADIUS, crown(t * STONE_RADIUS) - depth] as const;
  });
  const below = [1, 0.985, 0.9, 0.7, 0].map(
    (t) => [t * STONE_RADIUS, Math.max(0.004, crown(t * STONE_RADIUS, -1))] as const,
  );
  return turned([...top, ...below], segments);
}

/** The groove's inlay. */
export const ring = (segments: number) => {
  const r = STONE_RADIUS;
  return turned(
    [
      [r * 0.43, crown(r * 0.43) - 0.012],
      [r * 0.46, crown(r * 0.46) + 0.001],
      [r * 0.54, crown(r * 0.54) + 0.001],
      [r * 0.57, crown(r * 0.57) - 0.012],
    ],
    segments,
  );
};

/** A turned bowl with a full belly and a rolled lip. */
export function bowl(segments: number): BufferGeometry {
  const r = BOWL_RADIUS;
  return turned(
    [
      [0, 0.16],
      [r * 0.6, 0.2],
      [r * 0.82, 0.4],
      [r * 0.84, 0.66],
      [r * 0.79, 0.8],
      [r * 0.81, 0.845],
      [r * 0.855, 0.86],
      [r * 0.895, 0.835],
      [r * 0.9, 0.79],
      [r * 0.965, 0.64],
      [r, 0.46],
      [r * 0.96, 0.26],
      [r * 0.8, 0.09],
      [r * 0.62, 0.05],
      [r * 0.62, 0],
    ],
    segments,
  );
}

/** Ring let into the lip of a bowl; it glows while its player is on move. */
export const collar = (segments: number) => {
  const r = BOWL_RADIUS;
  return turned(
    [
      [r * 0.834, 0.856],
      [r * 0.842, 0.866],
      [r * 0.866, 0.866],
      [r * 0.874, 0.856],
    ],
    segments,
  );
};

export const star = (segments: number) =>
  turned(
    [
      [0, 0.006],
      [0.03, 0.005],
      [0.04, 0.001],
    ],
    segments,
  );

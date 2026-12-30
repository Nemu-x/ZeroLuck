import { round } from '@zeroluck/board-kit-3d';
import { type BufferGeometry, Color, Float32BufferAttribute, LatheGeometry, Vector2 } from 'three';

/** First player: a turned ivory draughtsman, round, with a raised lip and a domed centre. */
export function ivoryPiece(segments: number): BufferGeometry {
  const steps = segments > 40 ? 6 : 3;
  const dome = Array.from({ length: steps + 1 }, (_, i) => {
    const x = 0.17 * (i / steps);
    return new Vector2(x, 0.158 + 0.035 * Math.sqrt(Math.max(0, 1 - (x / 0.19) ** 2)));
  });
  const profile = [
    ...dome,
    new Vector2(0.185, 0.146),
    new Vector2(0.2, 0.146),
    new Vector2(0.212, 0.166),
    new Vector2(0.238, 0.17),
    new Vector2(0.25, 0.156),
    new Vector2(0.262, 0.156),
    new Vector2(0.276, 0.19),
    ...round(0.325, 0.165, 0.045, Math.PI / 2, 0, steps),
    new Vector2(0.352, 0.112),
    ...round(0.335, 0.05, 0.045, 0.6, -Math.PI / 2, steps),
    new Vector2(0, 0.005),
  ];
  profile.reverse();
  const piece = new LatheGeometry(profile, segments);
  // Old ivory darkens where fingers do not polish it.
  const worn = new Color(1, 1, 1);
  const patina = new Color(0.5, 0.31, 0.16);
  const colour: number[] = [];
  for (let s = 0; s <= segments; s++) {
    for (const { x, y } of profile) {
      const groove = Math.max(0, 1 - Math.abs(y - 0.146) / 0.018) * (x > 0.18 && x < 0.27 ? 1 : 0);
      const foot = Math.max(0, 1 - y / 0.1) * 0.7;
      const waist = Math.max(0, 1 - Math.abs(y - 0.108) / 0.02) * 0.6;
      const c = worn.clone().lerp(patina, Math.min(1, Math.max(groove, foot, waist)));
      colour.push(c.r, c.g, c.b);
    }
  }
  piece.setAttribute('color', new Float32BufferAttribute(colour, 3));
  return piece;
}

/** Second player: a hexagonal onyx block with cut facets, told apart by outline alone. */
export function onyxPiece(): BufferGeometry {
  const profile = [
    new Vector2(0, 0.005),
    new Vector2(0.37, 0.005),
    new Vector2(0.405, 0.04),
    new Vector2(0.405, 0.13),
    new Vector2(0.392, 0.152),
    new Vector2(0.315, 0.205),
    new Vector2(0.298, 0.21),
    new Vector2(0.22, 0.21),
    new Vector2(0.195, 0.182),
    new Vector2(0, 0.17),
  ];
  const faceted = new LatheGeometry(profile, 6).toNonIndexed();
  faceted.computeVertexNormals();
  return faceted;
}

/** Brass ring let into the onyx block. */
export function onyxInlay(segments: number): BufferGeometry {
  const profile = [
    new Vector2(0.088, 0.172),
    new Vector2(0.094, 0.189),
    new Vector2(0.13, 0.189),
    new Vector2(0.136, 0.172),
  ];
  return new LatheGeometry(profile.reverse(), segments);
}

/** Brass eyelet where lines meet. */
export function eyelet(segments: number): BufferGeometry {
  const profile = [
    new Vector2(0.128, 0.001),
    new Vector2(0.134, 0.013),
    new Vector2(0.145, 0.017),
    new Vector2(0.166, 0.017),
    new Vector2(0.177, 0.012),
    new Vector2(0.182, 0.001),
  ];
  return new LatheGeometry(profile.reverse(), segments);
}

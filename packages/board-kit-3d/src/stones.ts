import {
  type BufferGeometry,
  Color,
  Float32BufferAttribute,
  LatheGeometry,
  Vector2,
} from 'three';
import { round } from './shapes';

/** First player: a round ivory stone with a dished top. */
export function ivoryStone(segments: number): BufferGeometry {
  const steps = segments > 30 ? 4 : 2;
  const profile = [
    new Vector2(0, 0.175),
    new Vector2(0.13, 0.18),
    new Vector2(0.2, 0.19),
    new Vector2(0.222, 0.176),
    new Vector2(0.244, 0.176),
    new Vector2(0.262, 0.2),
    ...round(0.33, 0.13, 0.082, Math.PI / 2, 0, steps),
    ...round(0.37, 0.05, 0.045, 0.7, -Math.PI / 2, steps),
    new Vector2(0.3, 0.004),
  ].reverse();
  const stone = new LatheGeometry(profile, segments);
  const patina = new Color(0.46, 0.28, 0.14);
  const colour: number[] = [];
  for (let s = 0; s <= segments; s++) {
    for (const { x, y } of profile) {
      const groove = x > 0.21 && x < 0.25 ? 1 : 0;
      const foot = Math.max(0, 1 - y / 0.09) * 0.6;
      const c = new Color(1, 1, 1).lerp(patina, Math.max(groove, foot));
      colour.push(c.r, c.g, c.b);
    }
  }
  stone.setAttribute('color', new Float32BufferAttribute(colour, 3));
  return stone;
}

/** Second player: a faceted onyx hexagon. */
export function onyxStone(): BufferGeometry {
  const profile = [
    new Vector2(0.36, 0.004),
    new Vector2(0.455, 0.035),
    new Vector2(0.455, 0.12),
    new Vector2(0.37, 0.205),
    new Vector2(0.27, 0.205),
    new Vector2(0.24, 0.175),
    new Vector2(0, 0.175),
  ];
  const stone = new LatheGeometry(profile, 6).toNonIndexed();
  stone.computeVertexNormals();
  return stone;
}

/** Brass ring let into the onyx stone, or into an owned edge. */
export function inlay(inner: number, outer: number, height: number, segments: number) {
  const bevel = 0.012;
  return new LatheGeometry(
    [
      new Vector2(outer, height - 0.03),
      new Vector2(outer - bevel * 0.4, height),
      new Vector2(inner + bevel * 0.4, height),
      new Vector2(inner, height - 0.03),
    ],
    segments,
  );
}

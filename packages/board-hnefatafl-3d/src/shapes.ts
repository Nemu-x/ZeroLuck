import { finish, round } from '@zeroluck/board-kit-3d';
import {
  type BufferGeometry,
  Color,
  Float32BufferAttribute,
  LatheGeometry,
  SphereGeometry,
  Vector2,
} from 'three';

const flat = (geometry: BufferGeometry) => {
  const faceted = geometry.toNonIndexed();
  faceted.computeVertexNormals();
  geometry.dispose();
  return faceted;
};

/** Attacker: a cut onyx pyramid standing on its corner, all edges and no curves. */
export const attackerBody = () =>
  flat(
    new LatheGeometry(
      [
        new Vector2(0.36, 0.004),
        new Vector2(0.43, 0.04),
        new Vector2(0.43, 0.13),
        new Vector2(0.38, 0.175),
        new Vector2(0.17, 0.42),
        new Vector2(0, 0.42),
      ],
      4,
    ),
  );

/** Brass point of the pyramid. */
export const attackerTip = () =>
  flat(
    new LatheGeometry(
      [new Vector2(0.185, 0.4), new Vector2(0.185, 0.43), new Vector2(0, 0.56)],
      4,
    ),
  );

/** Turned ivory: old ivory darkens where fingers do not polish it. */
function turned(profile: Vector2[], segments: number, grooves: readonly number[]) {
  const up = [...profile].reverse();
  const piece = new LatheGeometry(up, segments);
  const patina = new Color(0.44, 0.27, 0.13);
  const colour: number[] = [];
  for (let s = 0; s <= segments; s++) {
    for (const { y } of up) {
      const near = Math.max(0, ...grooves.map((g) => 1 - Math.abs(y - g) / 0.03));
      const foot = Math.max(0, 1 - y / 0.08) * 0.6;
      const c = new Color(1, 1, 1).lerp(patina, Math.max(near, foot));
      colour.push(c.r, c.g, c.b);
    }
  }
  piece.setAttribute('color', new Float32BufferAttribute(colour, 3));
  return piece;
}

/** Defender: a round-headed ivory man on a wide foot. */
export function defenderBody(segments: number) {
  const steps = segments > 30 ? 6 : 4;
  return turned(
    [
      new Vector2(0, 0.45),
      ...round(0, 0.255, 0.195, Math.PI * 0.42, -Math.PI * 0.16, steps),
      new Vector2(0.19, 0.155),
      new Vector2(0.215, 0.135),
      new Vector2(0.27, 0.125),
      ...round(0.3, 0.085, 0.04, Math.PI / 2, 0, 2),
      new Vector2(0.345, 0.05),
      new Vector2(0.335, 0.004),
    ],
    segments,
    [0.15],
  );
}

/** King: a tall ivory column, twice as high as his men. */
export function kingBody(segments: number) {
  const steps = segments > 30 ? 4 : 2;
  return turned(
    [
      new Vector2(0, 0.74),
      new Vector2(0.25, 0.74),
      new Vector2(0.262, 0.7),
      new Vector2(0.235, 0.62),
      new Vector2(0.185, 0.5),
      new Vector2(0.18, 0.4),
      new Vector2(0.2, 0.31),
      new Vector2(0.255, 0.25),
      new Vector2(0.255, 0.225),
      new Vector2(0.3, 0.19),
      ...round(0.36, 0.12, 0.05, Math.PI / 2, 0, steps),
      new Vector2(0.42, 0.06),
      new Vector2(0.4, 0.004),
    ],
    segments,
    [0.237, 0.6],
  );
}

/** Crown: a flared band with eight points, a star when seen from above. */
export function crown(): BufferGeometry {
  const points = 8;
  const around = points * 2;
  const position: number[] = [];
  const index: number[] = [];
  // Outer foot, outer rim, inner rim, inner foot.
  for (let i = 0; i <= around; i++) {
    const a = (i / around) * Math.PI * 2;
    const high = i % 2 === 0;
    const [rim, top] = high ? [0.4, 1.03] : [0.292, 0.84];
    for (const [r, y] of [
      [0.262, 0.7],
      [rim, top],
      [rim - 0.035, top],
      [0.215, 0.73],
    ] as const) {
      position.push(Math.sin(a) * r, y, Math.cos(a) * r);
    }
    if (i === around) continue;
    for (let k = 0; k < 3; k++) {
      const at = i * 4 + k;
      index.push(at, at + 4, at + 1, at + 1, at + 4, at + 5);
    }
  }
  return flat(finish(position, index));
}

/** The stone in the crown. */
export const jewel = (segments: number) =>
  new SphereGeometry(0.17, Math.max(12, segments / 2), 10).scale(1, 0.72, 1).translate(0, 0.78, 0);

/** A closed ribbon with bevelled edges along a curve, lying on the board. */
export function ribbon(
  curve: (t: number) => readonly [number, number],
  steps: number,
  width: number,
  height: number,
): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  const outline = [
    [-width, 0.001],
    [-width * 0.55, height],
    [width * 0.55, height],
    [width, 0.001],
  ] as const;
  for (let i = 0; i <= steps; i++) {
    const [x, z] = curve(i / steps);
    const [xa, za] = curve((i - 0.01) / steps);
    const [xb, zb] = curve((i + 0.01) / steps);
    const length = Math.hypot(xb - xa, zb - za) || 1;
    const [nx, nz] = [-(zb - za) / length, (xb - xa) / length];
    for (const [out, y] of outline) position.push(x + nx * out, y, z + nz * out);
    if (i === steps) continue;
    for (let k = 0; k < 3; k++) {
      const at = i * 4 + k;
      index.push(at, at + 1, at + 4, at + 1, at + 5, at + 4);
    }
  }
  return finish(position, index);
}

/** The looped square of old Norse carvings: one line without an end. */
export const loopedSquare =
  (size: number) =>
  (t: number): readonly [number, number] => {
    const a = t * Math.PI * 2 + Math.PI / 4;
    return [size * (Math.cos(a) + 0.62 * Math.cos(3 * a)), size * (Math.sin(a) - 0.62 * Math.sin(3 * a))];
  };

/** Four straight sides, for the frame around a royal square. */
export const squareLine =
  (half: number) =>
  (t: number): readonly [number, number] => {
    const side = ((t * 4) % 4 + 4) % 4;
    const k = (side % 1) * 2 - 1;
    const turns = [
      [k, -1],
      [1, k],
      [-k, 1],
      [-1, -k],
    ] as const;
    const [x, z] = turns[Math.floor(side)] ?? [0, 0];
    return [x * half, z * half];
  };

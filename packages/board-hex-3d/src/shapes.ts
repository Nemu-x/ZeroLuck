import { finish, round } from '@zeroluck/board-kit-3d';
import {
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Shape,
  ShapeGeometry,
  Vector2,
} from 'three';
import { CORNER, cellPosition } from './layout';

/** Repeats of the stone texture: board units per tile of texture. */
const STONE = 11;

/** Spokes from the centre of a cell to its corners, starting at the top. */
const SPOKES = Array.from({ length: 6 }, (_, i) => {
  const a = (i * Math.PI) / 3;
  return [Math.sin(a), -Math.cos(a)] as const;
});

/** All cells in one piece: bevelled hexagons cut from one slab, then shuffled a little. */
export function cellTiles(size: number): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  for (let cell = 0; cell < size * size; cell++) {
    const { x, z } = cellPosition(cell, size);
    const [c, r] = [cell % size, Math.floor(cell / size)];
    const chance = Math.abs(Math.sin(cell * 91.7 + 3.1) * 43758.5) % 1;
    // Three tones in rotation, so that no two neighbours match and lines are easy to follow.
    const tone = [0.8, 1, 1.24][(c - r + size * 3) % 3] as number;
    const shade = tone * (0.92 + 0.16 * chance);
    const rings = [
      [CORNER * 0.9, 0],
      [CORNER * 0.955, -0.012],
      [CORNER * 0.962, -0.06],
    ] as const;
    const vertex = (px: number, y: number, pz: number) => {
      position.push(px, y, pz);
      uv.push(px / STONE + chance * 0.13, pz / STONE + chance * 0.21);
      colour.push(shade, shade, shade);
    };
    const start = position.length / 3;
    // Separate vertices per ring, so the top stays flat and the bevel crisp.
    for (const [sx, sz] of SPOKES) vertex(x + sx * rings[0][0], 0, z + sz * rings[0][0]);
    for (let i = 1; i < 5; i++) index.push(start, start + i + 1, start + i);
    for (let ring = 0; ring < 2; ring++) {
      const [a, ya] = rings[ring] as readonly [number, number];
      const [b, yb] = rings[ring + 1] as readonly [number, number];
      for (let i = 0; i < 6; i++) {
        const at = position.length / 3;
        for (const [sx, sz] of [SPOKES[i], SPOKES[(i + 1) % 6]] as (readonly [number, number])[]) {
          vertex(x + sx * a, ya, z + sz * a);
          vertex(x + sx * b, yb, z + sz * b);
        }
        index.push(at, at + 2, at + 1, at + 1, at + 2, at + 3);
      }
    }
  }
  const geometry = finish(position, index, uv);
  geometry.setAttribute('color', new Float32BufferAttribute(colour, 3));
  return geometry;
}

/** A flat polygon with a bevelled rim, `height` thick, lying on y = 0. */
export function slab(outline: readonly Vector2[], height: number, bevel: number, steps: number) {
  // Extruding works towards +z; turning it upright mirrors y, so mirror first.
  const shape = new Shape(outline.map((p) => new Vector2(p.x, -p.y)));
  const geometry = new ExtrudeGeometry(shape, {
    depth: height - bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel - 0.018,
    bevelSegments: steps,
    steps: 1,
  }).rotateX(-Math.PI / 2);
  // Extrusion measures texture in board units.
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / STONE, uv.getY(i) / STONE);
  return geometry;
}

/** A flat polygon at one height. */
export const sheet = (outline: readonly Vector2[], y: number) =>
  new ShapeGeometry(new Shape(outline.map((p) => new Vector2(p.x, -p.y))))
    .rotateX(-Math.PI / 2)
    .translate(0, y, 0);

/**
 * Sweeps a profile of (outward distance, height) around a convex polygon given
 * clockwise from above, with mitred corners. The grain runs along each side.
 */
export function polygonFrame(
  points: readonly Vector2[],
  profile: readonly (readonly [number, number])[],
): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const count = points.length;
  const at = (i: number) => points[(i + count) % count] as Vector2;
  const normal = (i: number) => {
    const along = at(i + 1).clone().sub(at(i)).normalize();
    return new Vector2(along.y, -along.x);
  };
  const corner = (i: number, out: number) => {
    const [a, b] = [normal(i - 1), normal(i)];
    return a
      .clone()
      .add(b)
      .multiplyScalar(out / (1 + a.dot(b)))
      .add(at(i));
  };
  for (let side = 0; side < count; side++) {
    const along = at(side + 1).clone().sub(at(side)).normalize();
    let travelled = side * 0.37;
    for (let i = 0; i + 1 < profile.length; i++) {
      const a = profile[i] as readonly [number, number];
      const b = profile[i + 1] as readonly [number, number];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const first = position.length / 3;
      for (const [[out, y], v] of [
        [a, travelled],
        [b, travelled + length],
      ] as const) {
        for (const end of [side, side + 1]) {
          const p = corner(end, out);
          position.push(p.x, y, p.y);
          uv.push(p.dot(along) / 8 + side * 0.23, v);
        }
      }
      index.push(first, first + 1, first + 3, first, first + 3, first + 2);
      travelled += length;
    }
  }
  return finish(position, index, uv);
}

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

/** Second player: a faceted onyx hexagon that lies square in its cell. */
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

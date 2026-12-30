import type { Side } from '@zeroluck/engine';
import {
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Path,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PART, type PartName } from './skins';
import type { WorldName } from './worlds';

/**
 * Round men of the worlds. Like the ivory and onyx ones they are 0.8 across, stand on y = 0
 * and end at 0.21, so that every board can use them. The sides differ in outline.
 */
const part = (geometry: BufferGeometry, name: PartName) => {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  if (plain !== geometry) geometry.dispose();
  const count = plain.getAttribute('position').count;
  const colour = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colour.set(PART[name], i * 3);
  return plain.setAttribute('color', new Float32BufferAttribute(colour, 3));
};

function join(parts: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return whole;
}

const polar = (r: number, a: number) => new Vector2(Math.cos(a) * r, Math.sin(a) * r);

/** A flat outline of the given thickness, lying on y. */
export const plate = (outline: readonly Vector2[], y: number, height: number, bevel: number, fine: boolean, holes: readonly Vector2[][] = []) => {
  const shape = new Shape([...outline]);
  shape.holes.push(...holes.map((hole) => new Path(hole)));
  return new ExtrudeGeometry(shape, {
    depth: height - bevel * 2,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: fine ? 2 : 1,
    curveSegments: 1,
  })
    .translate(0, 0, bevel)
    .rotateX(-Math.PI / 2)
    .translate(0, y, 0);
};

/** Outline of a gear. A tooth points along x. */
export const gearOutline = (radius: number, teeth: number, depth: number) =>
  Array.from({ length: teeth }, (_, i) =>
    ([[-0.27, 0], [-0.16, 1], [0.16, 1], [0.27, 0]] as const).map(([at, out]) =>
      polar(radius - depth * (1 - out), ((i + at) / teeth) * Math.PI * 2),
    ),
  ).flat();

/** From the foot up to the axis, so that faces look outwards. */
const turned = (profile: readonly (readonly [number, number])[], segments: number) =>
  new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    segments,
  );

const ring = (radius: number, thick: number, y: number, segments: number, around = 8) =>
  new TorusGeometry(radius, thick, around, segments).rotateX(-Math.PI / 2).translate(0, y, 0);

/** The upper part of a ball that has sunk into the board. */
const dome = (radius: number, top: number, segments: number) =>
  new SphereGeometry(radius, segments, Math.ceil(segments / 3), 0, Math.PI * 2, 0, Math.acos(1 - top / radius)).translate(0, top - radius, 0);

const TOKENS: Record<WorldName, readonly [(segments: number) => BufferGeometry, (segments: number) => BufferGeometry]> = {
  steampunk: [
    // A brass gear with an enamel button.
    (n) =>
      join([
        part(plate(gearOutline(0.415, 12, 0.07), 0.004, 0.12, 0.014, n > 40), 'body'),
        part(turned([[0.29, 0.12], [0.285, 0.15], [0.25, 0.165], [0.235, 0.15]], n), 'body'),
        part(turned([[0.235, 0.14], [0.21, 0.178], [0.13, 0.202], [0, 0.21]], n), 'cap'),
      ]),
    // A steel nut with a copper washer.
    (n) => {
      const nut = turned([[0.37, 0.004], [0.44, 0.035], [0.44, 0.115], [0.38, 0.16], [0, 0.16]], 6).toNonIndexed();
      nut.computeVertexNormals();
      return join([
        part(nut, 'body'),
        part(ring(0.255, 0.04, 0.165, n), 'trim'),
        part(turned([[0.17, 0.15], [0.17, 0.195], [0.15, 0.21], [0, 0.21]], n), 'body'),
        part(new CylinderGeometry(0.05, 0.05, 0.012, 6).translate(0, 0.211, 0), 'trim'),
      ]);
    },
  ],
  orbit: [
    // A planet in its ring.
    (n) =>
      join([
        part(dome(0.262, 0.215, n), 'body'),
        part(turned([[0.31, 0.062], [0.44, 0.062], [0.44, 0.074], [0.31, 0.078], [0.31, 0.062]], n), 'trim'),
      ]),
    // A moon.
    (n) => part(dome(0.36, 0.215, n), 'body'),
  ],
  city: [
    // A round drone with a dark canopy.
    (n) =>
      join([
        part(turned([[0.27, 0.03], [0.38, 0.06], [0.415, 0.095], [0.4, 0.12], [0.3, 0.155], [0.15, 0.165]], n), 'body'),
        part(ring(0.405, 0.017, 0.096, n), 'trim'),
        part(turned([[0.165, 0.155], [0.15, 0.185], [0.09, 0.207], [0, 0.21]], n), 'cap'),
      ]),
    // A three-cornered one.
    (n) => {
      const corners = (r: number) => [0, 1, 2].flatMap((i) => [-0.2, 0.2].map((d) => polar(r, (i / 3) * Math.PI * 2 + Math.PI / 2 + d)));
      const fine = n > 40;
      return join([
        part(plate(corners(0.45), 0.02, 0.06, 0.016, fine), 'body'),
        part(plate(corners(0.455), 0.082, 0.022, 0.006, fine), 'trim'),
        part(plate(corners(0.42), 0.104, 0.05, 0.018, fine), 'body'),
        part(plate(corners(0.26), 0.15, 0.045, 0.014, fine), 'body'),
        part(plate(corners(0.13), 0.194, 0.016, 0.004, fine), 'trim'),
      ]);
    },
  ],
};

export const tokenOf = (world: WorldName, side: Side, segments: number) => TOKENS[world][side](segments);

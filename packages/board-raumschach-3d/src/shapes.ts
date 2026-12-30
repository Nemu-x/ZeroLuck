import { finish, round } from '@zeroluck/board-kit-3d';
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Path,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { knightHead, mitre, unicornHead } from './figures';
import { LIP, RIM, SIDE, THICK } from './layout';

type Outline = readonly (readonly [number, number])[];
const outline = (points: readonly Vector2[]) => points.map((p) => [Math.max(0, p.x), p.y] as const);

/** How finely the pieces are cut. */
export interface Cut {
  readonly segments: number;
  /** Grid of the sculpted heads. */
  readonly cell: number;
}

/** Linear colours. Gilding is brighter than white because it only reflects. */
const GILT = new Color(1.25, 0.84, 0.42);
const PATINA = new Color(0.46, 0.29, 0.15);
const WHITE = new Color(1, 1, 1);

/**
 * One colour's workshop. White is turned: round, smooth, polished by hands. Black is
 * cut: eight flat sides and a gilded band around the foot, so the two can be told
 * apart by their outline alone.
 */
class Lathe {
  private readonly parts: BufferGeometry[] = [];
  constructor(
    private readonly cut: Cut,
    private readonly black: boolean,
  ) {}

  /** `gilt` marks the metal; `grooves` are heights where old ivory has darkened. */
  add(geometry: BufferGeometry, gilt = false, grooves: readonly number[] = []) {
    const at = geometry.getAttribute('position');
    const colour = new Float32Array(at.count * 3);
    const trim = new Float32Array(at.count).fill(gilt ? 1 : 0);
    const c = new Color();
    for (let i = 0; i < at.count; i++) {
      const y = at.getY(i);
      const near = Math.max(0, ...grooves.map((g) => 1 - Math.abs(y - g) / 0.035));
      const low = Math.max(0, 1 - y / 0.07) * 0.6;
      if (gilt) c.copy(GILT);
      else c.copy(WHITE).lerp(PATINA, this.black ? 0 : Math.max(near, low));
      c.toArray(colour, i * 3);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colour, 3));
    geometry.setAttribute('aTrim', new Float32BufferAttribute(trim, 1));
    geometry.deleteAttribute('uv');
    if (!geometry.index) geometry.setIndex(Array.from({ length: at.count }, (_, i) => i));
    this.parts.push(geometry);
    return this;
  }

  /** Turns, or cuts, a profile of (radius, height) listed from the top centre outward and down. */
  turn(profile: Outline, gilt = false, grooves: readonly number[] = []) {
    const up = [...profile].reverse().map(([r, y]) => new Vector2(r, y));
    if (!this.black) return this.add(new LatheGeometry(up, this.cut.segments), gilt, grooves);
    const cut = new LatheGeometry(up, 8, Math.PI / 8);
    const flat = cut.toNonIndexed();
    flat.computeVertexNormals();
    cut.dispose();
    return this.add(flat, gilt, grooves);
  }

  foot(radius: number) {
    if (this.black) {
      const r = radius * 1.09;
      this.turn([[0, 0.125], [r * 0.72, 0.125], [r * 0.86, 0.09]]);
      this.turn([[r * 0.86, 0.09], [r * 0.99, 0.076], [r, 0.03], [r * 0.95, 0.003]], true);
      return this;
    }
    return this.turn(
      [
        [0, 0.13],
        [radius * 0.7, 0.13],
        [radius * 0.76, 0.105],
        ...outline(round(radius - 0.05, 0.055, 0.05, Math.PI / 2, -0.3, 4)),
        [radius * 0.94, 0.003],
      ],
      false,
      [0.11],
    );
  }

  ball(radius: number, at: readonly [number, number, number], gilt = true) {
    const n = Math.max(8, Math.round(this.cut.segments / 4));
    return this.add(new SphereGeometry(radius, n, Math.max(6, n / 2)).translate(...at), gilt);
  }

  finish(): BufferGeometry {
    const merged = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    return merged;
  }
}

/** A cone with a ridge winding around it, from `a` to its tip `b`. */
function horn(a: Vector3, b: Vector3, radius: number, rings: number, around: number): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  const way = b.clone().sub(a);
  const right = new Vector3(1, 0, 0);
  const up = way.clone().normalize().cross(right);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    for (let j = 0; j <= around; j++) {
      const angle = (j / around) * Math.PI * 2;
      const r = radius * (1 - 0.9 * t) * (1 + 0.24 * Math.cos(angle - t * Math.PI * 9));
      const p = a.clone().addScaledVector(way, t);
      p.addScaledVector(right, Math.cos(angle) * r).addScaledVector(up, Math.sin(angle) * r);
      position.push(p.x, p.y, p.z);
      if (i === rings || j === around) continue;
      const at = i * (around + 1) + j;
      const next = at + around + 1;
      index.push(at, next, at + 1, at + 1, next, next + 1);
    }
  }
  return finish(position, index);
}

/** Raised pieces of a rook's wall, one `count`-th of the round each with gaps between. */
function battlements(inner: number, outer: number, low: number, high: number, steps: number) {
  const position: number[] = [];
  const index: number[] = [];
  const quad = (...p: Vector3[]) => {
    const at = position.length / 3;
    for (const v of p) position.push(v.x, v.y, v.z);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  const at = (r: number, y: number, a: number) => new Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
  for (let k = 0; k < 4; k++) {
    const middle = Math.PI / 4 + (k * Math.PI) / 2;
    const [from, to] = [middle - 0.55, middle + 0.55];
    for (let s = 0; s < steps; s++) {
      const a = from + ((to - from) * s) / steps;
      const b = from + ((to - from) * (s + 1)) / steps;
      quad(at(outer, low, a), at(outer, low, b), at(outer, high, b), at(outer, high, a));
      quad(at(outer, high, a), at(outer, high, b), at(inner, high, b), at(inner, high, a));
      quad(at(inner, low, b), at(inner, low, a), at(inner, high, a), at(inner, high, b));
    }
    quad(at(inner, low, from), at(outer, low, from), at(outer, high, from), at(inner, high, from));
    quad(at(outer, low, to), at(inner, low, to), at(inner, high, to), at(outer, high, to));
  }
  return finish(position, index);
}

const pawn = (l: Lathe) =>
  l
    .foot(0.29)
    .turn(
      [
        ...outline(round(0, 0.42, 0.165, Math.PI / 2, -Math.PI * 0.27, 7)),
        [0.09, 0.285],
        [0.165, 0.265],
        [0.165, 0.24],
        [0.105, 0.215],
        [0.13, 0.17],
        [0.2, 0.125],
      ],
      false,
      [0.285, 0.21],
    );

const rook = (l: Lathe, { segments }: Cut, black: boolean) => {
  l
    .foot(0.37)
    .turn(
      [
        [0, 0.6],
        [0.2, 0.6],
        [0.215, 0.66],
        [0.315, 0.66],
        [0.32, 0.56],
        [0.25, 0.5],
        [0.215, 0.4],
        [0.23, 0.22],
        [0.29, 0.125],
      ],
      false,
      [0.6, 0.5, 0.14],
    )
    .add(battlements(0.2, 0.317, 0.62, 0.82, black ? 1 : Math.max(3, Math.round(segments / 9))));
  // Black's tower keeps a light burning, or its top would be lost in the dark.
  return black ? l.turn([[0, 0.62], [0.195, 0.61]], true) : l;
};

const bishop = (l: Lathe, { cell }: Cut) =>
  l
    .foot(0.33)
    .turn(
      [
        [0.13, 0.56],
        [0.12, 0.52],
        [0.23, 0.485],
        [0.235, 0.45],
        [0.12, 0.42],
        [0.105, 0.34],
        [0.135, 0.22],
        [0.22, 0.125],
      ],
      false,
      [0.52, 0.41],
    )
    .turn([[0.2, 0.53], [0.25, 0.515], [0.265, 0.49], [0.25, 0.465], [0.2, 0.45]], true)
    .add(mitre(cell), false, [0.53]);

const knight = (l: Lathe, { cell }: Cut) => l.foot(0.36).add(knightHead(cell), false, [0.13]);

const unicorn = (l: Lathe, { cell, segments }: Cut) =>
  l
    .foot(0.36)
    .add(unicornHead(cell), false, [0.13])
    .add(
      horn(
        new Vector3(0, 0.92, 0.05),
        new Vector3(0, 1.24, 0.56),
        0.066,
        segments > 30 ? 28 : 16,
        segments > 30 ? 10 : 7,
      ),
      true,
    );

function queen(l: Lathe) {
  l.foot(0.38)
    .turn(
      [
        [0, 0.8],
        [0.17, 0.79],
        [0.225, 0.89],
        [0.262, 0.88],
        [0.225, 0.74],
        [0.145, 0.6],
        [0.225, 0.565],
        [0.23, 0.535],
        [0.13, 0.5],
        [0.125, 0.4],
        [0.165, 0.24],
        [0.27, 0.125],
      ],
      false,
      [0.6, 0.5, 0.79],
    )
    .ball(0.1, [0, 0.86, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    l.ball(0.062, [Math.sin(a) * 0.248, 0.925, Math.cos(a) * 0.248]);
  }
  return l;
}

function king(l: Lathe, { segments }: Cut) {
  l.foot(0.41).turn(
    [
      [0, 0.98],
      [0.1, 0.965],
      [0.18, 0.91],
      [0.215, 0.82],
      [0.21, 0.76],
      [0.165, 0.6],
      [0.255, 0.56],
      [0.26, 0.525],
      [0.165, 0.49],
      [0.16, 0.38],
      [0.2, 0.24],
      [0.3, 0.125],
    ],
    false,
    [0.6, 0.49],
  );
  const steps = Math.max(8, Math.round(segments / 5));
  l.add(new TorusGeometry(0.225, 0.034, 6, steps * 2).rotateX(Math.PI / 2).translate(0, 0.79, 0), true);
  for (const turn of [0, Math.PI / 2]) {
    l.add(
      new TorusGeometry(0.222, 0.036, 6, steps, Math.PI).rotateY(turn).translate(0, 0.79, 0),
      true,
    );
  }
  return l
    .add(new BoxGeometry(0.075, 0.27, 0.075).translate(0, 1.13, 0), true)
    .add(new BoxGeometry(0.23, 0.075, 0.078).translate(0, 1.16, 0), true);
}

const MAKERS = [pawn, knight, bishop, unicorn, rook, queen, king] as const;

/** A piece by kind, 1 (pawn) to 7 (king), in one geometry. `aTrim` is 1 where it is metal. */
export function piece(kind: number, black: boolean, cut: Cut): BufferGeometry {
  const make = MAKERS[kind - 1];
  if (!make) throw new Error(`no piece ${kind}`);
  return make(new Lathe(cut, black), cut, black).finish();
}

/** Surface of a plate, 1 deep per rank. `shift` starts the pattern one column later. */
export function plateTop(shift: 0 | 1, columns: number): BufferGeometry {
  const half = SIDE / 2;
  const [a, b] = [shift / columns, (shift + SIDE) / columns];
  return finish(
    [-half, 0, half, half, 0, half, half, 0, -half, -half, 0, -half],
    [0, 1, 2, 0, 2, 3],
    [a, 0, b, 0, b, 1, a, 1],
  );
}

/** The slab under a plate for cells of the given depth, open at the top. Its lip slopes to the player. */
export function plateBody(depth: number): BufferGeometry {
  const [x, near, far] = [SIDE / 2 + RIM, (SIDE / 2) * depth, -(SIDE / 2) * depth - RIM];
  const inner = SIDE / 2;
  const front = near + LIP;
  const [top, drop] = [0.012, -0.07];
  const position: number[] = [];
  const index: number[] = [];
  const quad = (...p: readonly (readonly [number, number, number])[]) => {
    const at = position.length / 3;
    for (const v of p) position.push(...v);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  const b = -THICK;
  quad([-x, top, far], [-x, top, near], [-inner, top, near], [-inner, top, far]);
  quad([inner, top, far], [inner, top, near], [x, top, near], [x, top, far]);
  quad([-inner, top, far], [-inner, top, far + RIM], [inner, top, far + RIM], [inner, top, far]);
  quad([-x, drop, front], [x, drop, front], [x, top, near], [-x, top, near]);
  // Underneath, for the shadow it casts.
  quad([-x, b, far], [x, b, far], [x, b, front], [-x, b, front]);
  return finish(position, index);
}

/**
 * The cut edge of the glass. Vertex colours let the light in it fade downwards. `beside` is
 * the light in the sides, which would flicker where plates hang close to each other.
 */
export function plateEdge(depth: number, beside: number): BufferGeometry {
  const [x, near, far] = [SIDE / 2 + RIM, (SIDE / 2) * depth, -(SIDE / 2) * depth - RIM];
  const front = near + LIP;
  const [top, drop, b] = [0.012, -0.07, -THICK];
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const wall = (p: readonly (readonly [number, number, number])[], side = false) => {
    const at = position.length / 3;
    p.forEach(([px, y, z]) => {
      position.push(px, y, z);
      const k = (y === b ? 0.35 : 1) * (side ? beside : 1);
      colour.push(k, k, k);
    });
    for (let i = 0; i + 1 < p.length / 2; i++) {
      const k = at + i * 2;
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  };
  wall([[-x, drop, front], [-x, b, front], [x, drop, front], [x, b, front]]);
  wall([[x, drop, front], [x, b, front], [x, top, near], [x, b, near], [x, top, far], [x, b, far]], true);
  wall([[-x, top, far], [-x, b, far], [-x, top, near], [-x, b, near], [-x, drop, front], [-x, b, front]], true);
  wall([[x, top, far], [x, b, far], [-x, top, far], [-x, b, far]]);
  const geometry = finish(position, index);
  geometry.setAttribute('color', new Float32BufferAttribute(colour, 3));
  return geometry;
}

const poly = (points: Outline) => new Shape(points.map(([x, y]) => new Vector2(x, y)));

/** Capital letters A to E, 1 high, drawn for these plates. */
function letterShape(level: number): Shape {
  const w = 0.17;
  switch (level) {
    case 0: {
      const a = poly([[-0.42, 0], [-0.23, 0], [-0.155, 0.22], [0.155, 0.22], [0.23, 0], [0.42, 0], [0.1, 1], [-0.1, 1]]);
      a.holes.push(new Path([[-0.102, 0.37], [0, 0.72], [0.102, 0.37]].map(([x, y]) => new Vector2(x, y))));
      return a;
    }
    case 1: {
      const b = new Shape().moveTo(-0.34, 0).lineTo(0.06, 0);
      b.absarc(0.06, 0.29, 0.29, -Math.PI / 2, Math.PI / 2 - 0.35, false);
      b.absarc(0.03, 0.75, 0.25, -Math.PI / 2 + 0.55, Math.PI / 2, false);
      b.lineTo(-0.34, 1);
      const low = new Path().moveTo(-0.34 + w, w).lineTo(-0.34 + w, 0.44).lineTo(0.06, 0.44);
      low.absarc(0.06, 0.305, 0.135, Math.PI / 2, -Math.PI / 2, true);
      const high = new Path().moveTo(-0.34 + w, 0.6).lineTo(-0.34 + w, 1 - w).lineTo(0.03, 1 - w);
      high.absarc(0.03, 0.715, 0.115, Math.PI / 2, -Math.PI / 2, true);
      b.holes.push(low, high);
      return b;
    }
    case 2: {
      const [r, open] = [0.5, 0.75];
      const c = new Shape();
      c.absarc(0.06, 0.5, r, open, Math.PI * 2 - open, false);
      c.absarc(0.06, 0.5, r - w, Math.PI * 2 - open, open, true);
      return c;
    }
    case 3: {
      const d = new Shape().moveTo(-0.38, 0).lineTo(-0.08, 0);
      d.absarc(-0.08, 0.5, 0.5, -Math.PI / 2, Math.PI / 2, false);
      d.lineTo(-0.38, 1);
      const hole = new Path().moveTo(-0.38 + w, w).lineTo(-0.38 + w, 1 - w).lineTo(-0.08, 1 - w);
      hole.absarc(-0.08, 0.5, 0.5 - w, Math.PI / 2, -Math.PI / 2, true);
      d.holes.push(hole);
      return d;
    }
    default:
      return poly([
        [-0.32, 0], [0.32, 0], [0.32, w], [-0.32 + w, w], [-0.32 + w, 0.42], [0.24, 0.42],
        [0.24, 0.58], [-0.32 + w, 0.58], [-0.32 + w, 1 - w], [0.32, 1 - w], [0.32, 1], [-0.32, 1],
      ]);
  }
}

/** The letter of a level, lying on its back with its foot towards the player. */
export const letter = (level: number, height: number): BufferGeometry =>
  new ExtrudeGeometry(letterShape(level), {
    depth: 0.05,
    bevelEnabled: true,
    bevelSize: 0.018,
    bevelThickness: 0.03,
    bevelSegments: 1,
    curveSegments: 12,
  })
    .translate(0, -0.5, 0)
    .scale(height, height, height)
    .rotateX(-Math.PI / 2);

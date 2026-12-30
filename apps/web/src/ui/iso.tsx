import type { ReactNode } from 'react';

/** Boards of the library seen from above and to one side, in parallel projection. */
const TURN = -0.5;
export const TILT = 0.56;
/** Every board is drawn at the same size, whatever the number of its points. */
const SPAN = 348;
/** From the outer line to the edge of the slab. */
const MARGIN = 41;

export type Point = readonly [number, number];

export const pathOf = (points: readonly Point[], close = true) =>
  `M${points.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}${close ? 'Z' : ''}`;

/** A board that is not a square: sizes in steps, turned and scaled to fill the picture. */
export interface Shape {
  readonly width: number;
  readonly depth: number;
  /** How far each step down leans to the right. */
  readonly lean?: number;
  /** Length of a step. */
  readonly unit: number;
  readonly turn?: number;
}
const SQUARE: Shape = { width: 1, depth: 1, unit: SPAN };

/** Places the grid of a board of any shape. `x` counts from the left end of the row `y`. */
export function place({ width, depth, lean = 0, unit, turn = TURN }: Shape) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return (x: number, y: number, height = 0): Point => {
    const down = y - depth / 2;
    const [u, v] = [(x - width / 2 + lean * down) * unit, down * unit];
    return [u * cos - v * sin, (u * sin + v * cos) * TILT - height];
  };
}

/** Places the grid of a square board with `steps` steps along each side. */
export const projection = (steps: number) => place({ width: steps, depth: steps, unit: SPAN / steps });

/** Outline of the slab at some height, with rounded corners. */
function plate(shape: Shape, corner: number, height: number): string {
  const { width, depth, unit } = shape;
  const at = place(shape);
  const [w, d] = [(width * unit) / 2 + MARGIN - corner, (depth * unit) / 2 + MARGIN - corner];
  const points = Array.from({ length: 64 }, (_, i) => {
    const angle = ((i + 0.5) / 64) * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const [x, y] = [Math.sign(c) * w + c * corner, Math.sign(s) * d + s * corner];
    return at(width / 2 + x / unit, depth / 2 + y / unit, height);
  });
  return pathOf(points);
}

/** Men with a brass ring on the dark side, the hindmost first. `id` is the one of the board. */
export function IsoMen({ id, r, men }: { id: string; r: number; men: readonly { spot: Point; white: boolean }[] }) {
  const [ry, h] = [r * TILT, 8];
  return [...men]
    .sort((a, b) => a.spot[1] - b.spot[1])
    .map(({ spot: [x, y], white }) => {
      const tone = white ? 'ivory' : 'graphite';
      return (
        <g key={`${x} ${y}`} className={tone} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
          <ellipse className="hero-shadow" cx="5" cy="4" rx={r + 3} ry={ry + 3} />
          <path className="piece-side" d={`M${-r} ${-h}V-1A${r} ${ry} 0 0 0 ${r} -1V${-h}Z`} />
          <ellipse className="piece-face" cy={-h} rx={r} ry={ry} fill={`url(#${id}-${tone})`} />
          {!white && <ellipse className="art-brass" cy={-h} rx={r * 0.55} ry={ry * 0.55} />}
        </g>
      );
    });
}

/** The slab with its shadow. `id` keeps the gradients of several pictures on a page apart, `stone` is a class that colours the slab. */
export function IsoBoard({
  id,
  stone = '',
  shape = SQUARE,
  children,
}: {
  id: string;
  stone?: string;
  shape?: Shape;
  children: ReactNode;
}) {
  const edges = Array.from({ length: 11 }, (_, i) => plate(shape, 29, i * 2 - 22));
  return (
    <svg className={`hero-board ${stone}`.trim()} viewBox="-272 -176 544 366" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-slab`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="slab-light" />
          <stop offset="1" className="slab-dark" />
        </linearGradient>
        {(['ivory', 'graphite'] as const).map((name) => (
          <linearGradient key={name} id={`${id}-${name}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className={`${name}-light`} />
            <stop offset="1" className={`${name}-dark`} />
          </linearGradient>
        ))}
        <filter id={`${id}-blur`} x="-20%" y="-20%" width="140%" height="160%">
          <feGaussianBlur stdDeviation="12" />
        </filter>
      </defs>
      <path className="hero-ground" d={plate(shape, 35, -30)} filter={`url(#${id}-blur)`} />
      {edges.map((d) => (
        <path key={d} className="slab-edge" d={d} />
      ))}
      <path className="slab" d={plate(shape, 29, 0)} fill={`url(#${id}-slab)`} />
      {children}
    </svg>
  );
}

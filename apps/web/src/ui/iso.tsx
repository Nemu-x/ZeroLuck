import type { ReactNode } from 'react';

/** Boards of the library seen from above and to one side, in parallel projection. */
const TURN = -0.5;
export const TILT = 0.56;
const [COS, SIN] = [Math.cos(TURN), Math.sin(TURN)];
/** Every board is drawn at the same size, whatever the number of its points. */
const SPAN = 348;
/** From the outer line to the edge of the slab. */
const MARGIN = 41;

export type Point = readonly [number, number];

export const pathOf = (points: readonly Point[], close = true) =>
  `M${points.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}${close ? 'Z' : ''}`;

/** Places the grid of a board with `steps` steps along each side. */
export const projection =
  (steps: number) =>
  (x: number, y: number, height = 0): Point => {
    const [u, v] = [(x / steps - 0.5) * SPAN, (y / steps - 0.5) * SPAN];
    return [u * COS - v * SIN, (u * SIN + v * COS) * TILT - height];
  };

/** Outline of the slab at some height, with rounded corners. */
function plate(corner: number, height: number): string {
  const project = projection(SPAN);
  const [middle, inner] = [SPAN / 2, SPAN / 2 + MARGIN - corner];
  const points = Array.from({ length: 64 }, (_, i) => {
    const angle = ((i + 0.5) / 64) * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return project(middle + Math.sign(c) * inner + c * corner, middle + Math.sign(s) * inner + s * corner, height);
  });
  return pathOf(points);
}
const GROUND = plate(35, -30);
const EDGES = Array.from({ length: 11 }, (_, i) => plate(29, i * 2 - 22));
const TOP = plate(29, 0);

/** The slab with its shadow. `id` keeps the gradients of several pictures on a page apart, `stone` is a class that colours the slab. */
export function IsoBoard({ id, stone = '', children }: { id: string; stone?: string; children: ReactNode }) {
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
      <path className="hero-ground" d={GROUND} filter={`url(#${id}-blur)`} />
      {EDGES.map((d) => (
        <path key={d} className="slab-edge" d={d} />
      ))}
      <path className="slab" d={TOP} fill={`url(#${id}-slab)`} />
      {children}
    </svg>
  );
}

import type { Side } from '@zeroluck/engine';
import { SPOTS } from '../morris/geometry';

/** The board seen from above and to one side, in parallel projection. */
const TURN = -0.5;
const TILT = 0.56;
const SCALE = 58;
const [COS, SIN] = [Math.cos(TURN), Math.sin(TURN)];

function project(x: number, y: number, height = 0): [number, number] {
  const [u, v] = [x - 3, y - 3];
  return [(u * COS - v * SIN) * SCALE, (u * SIN + v * COS) * SCALE * TILT - height];
}
const path = (points: readonly (readonly [number, number])[]) =>
  `M${points.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}Z`;

/** Outline of a square with rounded corners, reaching `r` from the centre. */
function plate(reach: number, corner: number, height: number): string {
  const inner = reach - corner;
  const points = Array.from({ length: 64 }, (_, i) => {
    const angle = ((i + 0.5) / 64) * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return project(3 + Math.sign(c) * inner + c * corner, 3 + Math.sign(s) * inner + s * corner, height);
  });
  return path(points);
}

const ring = (r: number) =>
  path([project(r, r), project(6 - r, r), project(6 - r, 6 - r), project(r, 6 - r)]);
const LINKS = [
  [3, 0, 3, 2],
  [3, 4, 3, 6],
  [0, 3, 2, 3],
  [4, 3, 6, 3],
] as const;

const PIECES: readonly (readonly [number, Side])[] = [
  [6, 0],
  [5, 0],
  [4, 0],
  [15, 0],
  [18, 0],
  [1, 1],
  [9, 1],
  [3, 1],
  [22, 1],
  [8, 1],
];

function Piece({ point, side }: { point: number; side: Side }) {
  const spot = SPOTS[point] as (typeof SPOTS)[number];
  const [x, y] = project(spot.x, spot.y);
  const [r, h] = [23, 13];
  const ry = r * TILT;
  return (
    <g className={side === 0 ? 'ivory' : 'graphite'} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      <ellipse className="hero-shadow" cx="7" cy="5" rx={r + 5} ry={ry + 4} />
      <path className="piece-side" d={`M${-r} ${-h}V0A${r} ${ry} 0 0 0 ${r} 0V${-h}Z`} />
      <ellipse className="piece-face" cy={-h} rx={r} ry={ry} fill={`url(#hero-${side})`} />
      {side === 0 ? (
        <g className="engraving">
          <ellipse cy={-h} rx={r * 0.68} ry={ry * 0.68} />
          <ellipse cy={-h} rx={r * 0.26} ry={ry * 0.26} />
        </g>
      ) : (
        <path className="engraving" d={`M0 ${-h - ry * 0.5}L${r * 0.5} ${-h} 0 ${-h + ry * 0.5} ${-r * 0.5} ${-h}Z`} />
      )}
    </g>
  );
}

export function HeroBoard() {
  const depth = (point: number) => {
    const spot = SPOTS[point] as (typeof SPOTS)[number];
    return project(spot.x, spot.y)[1];
  };
  const [from, to] = [project(0, 6), project(6, 6)];
  return (
    <svg className="hero-board" viewBox="-272 -176 544 366" aria-hidden="true">
      <defs>
        <linearGradient id="hero-slab" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="slab-light" />
          <stop offset="1" className="slab-dark" />
        </linearGradient>
        {([0, 1] as const).map((side) => (
          <linearGradient key={side} id={`hero-${side}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className={side === 0 ? 'ivory-light' : 'graphite-light'} />
            <stop offset="1" className={side === 0 ? 'ivory-dark' : 'graphite-dark'} />
          </linearGradient>
        ))}
        <filter id="hero-blur" x="-20%" y="-20%" width="140%" height="160%">
          <feGaussianBlur stdDeviation="12" />
        </filter>
      </defs>
      <path className="hero-ground" d={plate(3.7, 0.6, -30)} filter="url(#hero-blur)" />
      {Array.from({ length: 11 }, (_, i) => (
        <path key={i} className="slab-edge" d={plate(3.7, 0.5, i * 2 - 22)} />
      ))}
      <path className="slab" d={plate(3.7, 0.5, 0)} fill="url(#hero-slab)" />
      <g className="inlay">
        {[0, 1, 2].map((r) => (
          <path key={r} d={ring(r)} />
        ))}
        {LINKS.map(([a, b, c, d]) => (
          <path key={`${a}${b}`} d={path([project(a, b), project(c, d)])} />
        ))}
      </g>
      {SPOTS.map((spot, i) => {
        const [x, y] = project(spot.x, spot.y);
        return <ellipse key={i} className="socket" cx={x} cy={y} rx="5" ry={5 * TILT} />;
      })}
      <line className="mill" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
      {[...PIECES]
        .sort((a, b) => depth(a[0]) - depth(b[0]))
        .map(([point, side]) => (
          <Piece key={point} point={point} side={side} />
        ))}
    </svg>
  );
}

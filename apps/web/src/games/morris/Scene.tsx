import type { Side } from '@zeroluck/engine';
import { IsoBoard, pathOf, projection, TILT } from '../../ui/iso';
import { SPOTS } from './points';

const project = projection(6);
const place = (point: number) => {
  const spot = SPOTS[point] as (typeof SPOTS)[number];
  return project(spot.x, spot.y);
};

const ring = (r: number) =>
  pathOf([project(r, r), project(6 - r, r), project(6 - r, 6 - r), project(r, 6 - r)]);
const SIDE_LINKS = [
  [3, 0, 3, 2],
  [3, 4, 3, 6],
  [0, 3, 2, 3],
  [4, 3, 6, 3],
] as const;
const DIAGONALS = [
  [0, 0, 2, 2],
  [6, 0, 4, 2],
  [6, 6, 4, 4],
  [0, 6, 2, 4],
] as const;

function Piece({ id, point, side }: { id: string; point: number; side: Side }) {
  const [x, y] = place(point);
  const [r, h] = [23, 13];
  const ry = r * TILT;
  const name = side === 0 ? 'ivory' : 'graphite';
  return (
    <g className={name} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      <ellipse className="hero-shadow" cx="7" cy="5" rx={r + 5} ry={ry + 4} />
      <path className="piece-side" d={`M${-r} ${-h}V0A${r} ${ry} 0 0 0 ${r} 0V${-h}Z`} />
      <ellipse className="piece-face" cy={-h} rx={r} ry={ry} fill={`url(#${id}-${name})`} />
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

export interface SceneProps {
  /** Keeps the colours of several pictures on a page apart. */
  readonly id: string;
  readonly diagonals?: boolean;
  readonly stone?: string;
  readonly pieces: readonly (readonly [number, Side])[];
  /** Both ends of the mill that lights up. */
  readonly mill: readonly [number, number];
}

/** A Morris board in the library. */
export function Scene({ id, diagonals = false, stone, pieces, mill }: SceneProps) {
  const [from, to] = [place(mill[0]), place(mill[1])];
  return (
    <IsoBoard id={id} stone={stone}>
      <g className="inlay">
        {[0, 1, 2].map((r) => (
          <path key={r} d={ring(r)} />
        ))}
        {[...SIDE_LINKS, ...(diagonals ? DIAGONALS : [])].map(([a, b, c, d]) => (
          <path key={`${a}${b}`} d={pathOf([project(a, b), project(c, d)], false)} />
        ))}
      </g>
      {SPOTS.map((_, i) => {
        const [x, y] = place(i);
        return <ellipse key={i} className="socket" cx={x} cy={y} rx="5" ry={5 * TILT} />;
      })}
      <line className="mill" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
      {[...pieces]
        .sort((a, b) => place(a[0])[1] - place(b[0])[1])
        .map(([point, side]) => (
          <Piece key={point} id={id} point={point} side={side} />
        ))}
    </IsoBoard>
  );
}

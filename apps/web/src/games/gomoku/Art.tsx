import { IsoBoard, pathOf, projection, TILT } from '../../ui/iso';
import { at, LAYOUT } from './points';

const project = projection(14);
const GRID = Array.from(
  { length: 15 },
  (_, i) =>
    pathOf([project(0, i), project(14, i)], false) + pathOf([project(i, 0), project(i, 14)], false),
).join('');

const BLACK = at('e4 f5 g6 h7 i8 j6 i10 f9 k9 d7');
const WHITE = at('d3 j9 g7 h6 i6 h9 g9 k7 e8 l10');
const [FIRST, LAST] = at('e4 i8') as [number, number];

const place = (cell: number) => {
  const { x, y } = LAYOUT.spot(cell);
  return project(x, y);
};

export default function Art() {
  const [from, to] = [place(FIRST), place(LAST)];
  const [r, h] = [12, 6];
  const ry = r * TILT;
  return (
    <IsoBoard id="gomoku">
      <path className="inlay fine" d={GRID} />
      {at('d12 l12 h8 d4 l4').map((cell) => {
        const [x, y] = place(cell);
        return <ellipse key={cell} className="socket" cx={x} cy={y} rx="3.5" ry={3.5 * TILT} />;
      })}
      <line className="mill" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
      {[...BLACK, ...WHITE]
        .sort((a, b) => place(a)[1] - place(b)[1])
        .map((cell) => {
          const [x, y] = place(cell);
          const name = BLACK.includes(cell) ? 'graphite' : 'ivory';
          return (
            <g key={cell} className={name} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
              <ellipse className="hero-shadow" cx="4" cy="3" rx={r + 3} ry={ry + 2.5} />
              <path className="piece-side" d={`M${-r} ${-h}V-1A${r} ${ry} 0 0 0 ${r} -1V${-h}Z`} />
              <ellipse className="piece-face" cy={-h} rx={r} ry={ry} fill={`url(#gomoku-${name})`} />
            </g>
          );
        })}
    </IsoBoard>
  );
}

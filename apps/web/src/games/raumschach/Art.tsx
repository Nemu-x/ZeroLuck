import { pathOf, place, TILT } from '../../ui/iso';
import { BLACK, cellsOf, SIZE } from './points';

const UNIT = 25;
const PLATE = { width: SIZE, depth: SIZE, unit: UNIT, turn: -0.42 };
const project = place(PLATE);
/** Each level stands to the right of the one below it, and higher. */
const SHIFT = (level: number) => [(level - 2) * 82, (2 - level) * 47 + 6] as const;

const square = (c: number, r: number, size = 1) =>
  pathOf([project(c, r), project(c + size, r), project(c + size, r + size), project(c, r + size)]);

/** The unicorn in the middle and the queen of the other side look at each other through three levels. */
const CELLS = cellsOf(
  'KAc1 RAa1 RAe1 PAb2 PAd3 QBc1 PBb2 PBd2 UCb2 PCd3',
  'KEc5 REa5 REe5 PEb4 PEd4 QDd4 PDb4 BDb5 PCc4',
);
const HEIGHTS = [0, 9, 17, 15, 19, 14, 22, 24];

export default function Art() {
  const spot = (level: number, rank: number, file: number, lift = 0) => {
    const [x, y] = project(file + 0.5, 4 - rank + 0.5);
    const [dx, dy] = SHIFT(level);
    return [x + dx, y + dy - lift] as const;
  };
  // From the unicorn on Cb2 up through Dc3 to Ed4.
  const [start, middle, end] = [spot(2, 1, 1, 14), spot(3, 2, 2, 14), spot(4, 3, 3, 14)];
  return (
    <svg className="hero-board" viewBox="-272 -176 544 366" aria-hidden="true">
      <defs>
        <linearGradient id="raumschach-slab" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="slab-light" />
          <stop offset="1" className="slab-dark" />
        </linearGradient>
        {(['ivory', 'graphite'] as const).map((name) => (
          <linearGradient key={name} id={`raumschach-${name}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className={`${name}-light`} />
            <stop offset="1" className={`${name}-dark`} />
          </linearGradient>
        ))}
        <filter id="raumschach-blur" x="-30%" y="-30%" width="160%" height="170%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>
      {[4, 3, 2, 1, 0].map((level) => {
        const [dx, dy] = SHIFT(level);
        return (
          <g key={level} transform={`translate(${dx} ${dy})`}>
            <path className="hero-ground" d={square(-0.1, -0.1, SIZE + 0.2)} transform="translate(8 26)" filter="url(#raumschach-blur)" />
            {[9, 7, 5, 3, 1].map((n) => (
              <path key={n} className="slab-edge" d={square(-0.18, -0.18, SIZE + 0.36)} transform={`translate(0 ${n})`} />
            ))}
            <path className="slab" d={square(-0.18, -0.18, SIZE + 0.36)} fill="url(#raumschach-slab)" />
            <path
              className="raum-dark"
              d={Array.from({ length: 25 }, (_, i) => [i % 5, Math.floor(i / 5)] as const)
                .filter(([x, y]) => (x + 4 - y + level) % 2 === 0)
                .map(([x, y]) => square(x, y))
                .join('')}
            />
            {CELLS.slice(level * 25, level * 25 + 25)
              .flatMap((piece, i) => (piece ? [{ piece, at: project((i % 5) + 0.5, 4 - Math.floor(i / 5) + 0.5) }] : []))
              .sort((p, q) => p.at[1] - q.at[1])
              .map(({ piece, at: [x, y] }) => {
                const h = HEIGHTS[piece % BLACK] ?? 10;
                const r = piece % BLACK === 1 ? 6.5 : 8;
                const tone = piece < BLACK ? 'ivory' : 'graphite';
                return (
                  <g key={`${x} ${y}`} className={tone} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
                    <ellipse className="hero-shadow" cx="3" cy="2" rx={r + 1} ry={(r + 1) * TILT} />
                    <path className="piece-side" d={`M${-r} -1A${r} ${r * TILT} 0 0 0 ${r} -1L${r * 0.55} ${-h}H${-r * 0.55}Z`} />
                    <circle className="piece-face" cy={-h} r={r * 0.66} fill={`url(#raumschach-${tone})`} />
                    {piece % BLACK === 4 && <path className="tafl-tip" d={`M-3 ${-h - 3}L-9 ${-h - 17}L3 ${-h - 5}Z`} />}
                    {piece % BLACK > 5 && <path className="tafl-tip" d={`M-5 ${-h - 3}L-6 ${-h - 11}L0 ${-h - 7}L6 ${-h - 11}L5 ${-h - 3}Z`} />}
                  </g>
                );
              })}
          </g>
        );
      })}
      <path
        className="raum-flight"
        d={`M${start.join(' ')}Q${(start[0] + middle[0]) / 2} ${middle[1] - 26} ${middle.join(' ')}T${end.join(' ')}`}
      />
    </svg>
  );
}

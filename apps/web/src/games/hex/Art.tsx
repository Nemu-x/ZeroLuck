import { IsoBoard, pathOf, place, type Point, type Shape, TILT } from '../../ui/iso';
import { gridOf, ROW } from './points';

const SIZE = 7;
const LAST = SIZE - 1;
const SHAPE: Shape = { width: LAST, depth: LAST * ROW, lean: 0.5 / ROW, unit: 55, turn: 0.2 };
const project = place(SHAPE);
const { names } = gridOf(SIZE);

const at = (cell: number) => project(cell % SIZE, Math.floor(cell / SIZE) * ROW);
/** A point of the plane, given from the centre of a cell. */
const near = (c: number, r: number, dx: number, dy: number): Point =>
  project(c + dx - (0.5 / ROW) * dy, r * ROW + dy);
const R = 1 / Math.sqrt(3);
const corners = (c: number, r: number) =>
  ([[0, -R], [0.5, -R / 2], [0.5, R / 2], [0, R], [-0.5, R / 2], [-0.5, -R / 2]] as const).map(([x, y]) => near(c, r, x, y));

const CELLS = names.map((_, i) => pathOf(corners(i % SIZE, Math.floor(i / SIZE)))).join('');
const along = (cells: readonly (readonly [number, number])[], sides: readonly number[]) =>
  pathOf(cells.flatMap(([c, r]) => sides.map((i) => corners(c, r)[i] as Point)), false);
const line = Array.from({ length: SIZE }, (_, i) => i);
const WHITE_EDGES =
  along(line.map((c) => [c, 0]), [5, 0, 1]) + along(line.map((c) => [c, LAST]), [4, 3, 2]);
const BLACK_EDGES =
  along(line.map((r) => [LAST, r]), [1, 2]) + along(line.map((r) => [0, r]), [5, 4]);

const WHITE = ['e1', 'd2', 'd3', 'c4', 'c5', 'c6', 'b7'];
const BLACK = ['c2', 'e3', 'e5', 'b4', 'f2', 'd6', 'b6', 'g4'];

export default function Art() {
  const [r, h] = [19, 8];
  const ry = r * TILT;
  const cell = (name: string) => at(names.indexOf(name));
  return (
    <IsoBoard id="hex" shape={SHAPE}>
      <path className="art-edge white" d={WHITE_EDGES} />
      <path className="art-edge black" d={BLACK_EDGES} />
      <path className="inlay" d={CELLS} />
      <path className="mill" fill="none" d={pathOf(WHITE.map(cell), false)} />
      {[...WHITE, ...BLACK]
        .map((name) => ({ name, spot: cell(name) }))
        .sort((a, b) => a.spot[1] - b.spot[1])
        .map(({ name, spot: [x, y] }) => {
          const tone = WHITE.includes(name) ? 'ivory' : 'graphite';
          return (
            <g key={name} className={tone} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
              <ellipse className="hero-shadow" cx="5" cy="4" rx={r + 3} ry={ry + 3} />
              <path className="piece-side" d={`M${-r} ${-h}V-1A${r} ${ry} 0 0 0 ${r} -1V${-h}Z`} />
              <ellipse className="piece-face" cy={-h} rx={r} ry={ry} fill={`url(#hex-${tone})`} />
              {tone === 'graphite' && <ellipse className="art-brass" cy={-h} rx={r * 0.55} ry={ry * 0.55} />}
            </g>
          );
        })}
    </IsoBoard>
  );
}

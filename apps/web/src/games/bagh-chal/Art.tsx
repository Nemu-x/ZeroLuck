import { IsoBoard, pathOf, projection, TILT } from '../../ui/iso';
import { Goat, Tiger } from './figures';
import { LAYOUT, POINT_NAMES } from './points';

const project = projection(4);
const line = (...points: readonly (readonly [number, number])[]) =>
  pathOf(points.map(([x, y]) => project(x, y)), false);
const LINES = [
  ...[0, 1, 2, 3, 4].flatMap((i) => [line([0, i], [4, i]), line([i, 0], [i, 4])]),
  line([0, 0], [4, 4]),
  line([4, 0], [0, 4]),
  line([2, 0], [4, 2], [2, 4], [0, 2], [2, 0]),
].join('');

const TIGERS = ['b3', 'e5', 'd2', 'a1'];
const GOATS = ['a5', 'b5', 'c5', 'a4', 'c3', 'e3', 'e2', 'c1', 'd4'];

/** The animals stand upright on the slab, each on a small round base. */
export default function Art() {
  const pieces = [...TIGERS, ...GOATS]
    .map((name) => {
      const { x, y } = LAYOUT.spot(POINT_NAMES.indexOf(name));
      return { name, at: project(x, y) };
    })
    .sort((a, b) => a.at[1] - b.at[1]);
  return (
    <IsoBoard id="bagh-chal">
      <path className="inlay" d={LINES} />
      {LAYOUT.points.map((p) => {
        const { x, y } = LAYOUT.spot(p);
        const [cx, cy] = project(x, y);
        return <ellipse key={p} className="socket" cx={cx} cy={cy} rx="5" ry={5 * TILT} />;
      })}
      {pieces.map(({ name, at: [x, y] }) => {
        const tiger = TIGERS.includes(name);
        const r = tiger ? 24 : 17;
        return (
          <g key={name} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
            <ellipse className="hero-shadow" cx="6" cy="4" rx={r + 4} ry={(r + 4) * TILT} />
            <g transform={tiger ? 'translate(0 -22) scale(0.8)' : 'translate(0 -20) scale(0.68)'}>
              {tiger ? <Tiger /> : <Goat />}
            </g>
          </g>
        );
      })}
    </IsoBoard>
  );
}

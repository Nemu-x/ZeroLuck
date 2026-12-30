import { IsoBoard, pathOf, projection, TILT } from '../../ui/iso';
import { ATTACKER, KING, LAYOUT, ROYAL, SIZE, squaresOf } from './points';

/** Squares are counted by their middles, so the board reaches half a step further. */
const project = projection(SIZE - 1);
const LOW = -0.5;
const HIGH = SIZE - 0.5;
const LINES = Array.from({ length: SIZE + 1 }, (_, i) => i + LOW)
  .flatMap((n) => [pathOf([project(LOW, n), project(HIGH, n)], false), pathOf([project(n, LOW), project(n, HIGH)], false)])
  .join('');
const square = (x: number, y: number, r: number) =>
  pathOf([project(x - r, y - r), project(x + r, y - r), project(x + r, y + r), project(x - r, y + r)]);

const SQUARES = squaresOf(
  'd11 e11 f11 g11 i11 f10 a4 a5 a7 a8 b6 k4 k5 k6 k8 h6 d1 e1 f1 g1 h1 f3',
  'f8 e7 f7 g7 d6 e6 g6 e5 g5 f5',
  'h4',
);

/** A cut stone on its corner with a brass tip, as on the 3D board. */
function Pyramid() {
  const [r, ry] = [15, 15 * TILT];
  return (
    <>
      <path className="tafl-stone left" d={`M${-r} -3L0 ${ry - 3}V-25Z`} />
      <path className="tafl-stone right" d={`M${r} -3L0 ${ry - 3}V-25Z`} />
      <path className="tafl-tip" d="M-4 -19L0 -17L4 -19L0 -28Z" />
    </>
  );
}

function Turned({ r, h }: { r: number; h: number }) {
  const ry = r * TILT;
  return (
    <>
      <path className="piece-side" d={`M${-r} ${-h}V-1A${r} ${ry} 0 0 0 ${r} -1V${-h}Z`} />
      <ellipse className="piece-face" cy={-h} rx={r} ry={ry} fill="url(#hnefatafl-ivory)" />
    </>
  );
}

/** The king has left the middle and looks for a way out. */
export default function Art() {
  const pieces = SQUARES.flatMap((kind, p) => {
    if (kind === 0) return [];
    const { x, y } = LAYOUT.spot(p);
    return [{ kind, p, at: project(x, y) }];
  }).sort((a, b) => a.at[1] - b.at[1]);
  return (
    <IsoBoard id="hnefatafl">
      <path className="inlay fine" d={LINES} />
      {ROYAL.map((p) => {
        const { x, y } = LAYOUT.spot(p);
        return (
          <g key={p}>
            <path className="tafl-seat" d={square(x, y, 0.42)} />
            <path className="art-brass" d={square(x, y, 0.22)} />
          </g>
        );
      })}
      {pieces.map(({ kind, p, at: [x, y] }) => (
        <g
          key={p}
          className={kind === ATTACKER ? 'graphite' : 'ivory'}
          transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
        >
          <ellipse className="hero-shadow" cx="4" cy="3" rx="15" ry={15 * TILT} />
          {kind === ATTACKER ? <Pyramid /> : kind === KING ? (
            <>
              <Turned r={14} h={24} />
              <path className="tafl-tip" d="M-11 -24L-13 -39L-6 -33L0 -43L6 -33L13 -39L11 -24Q0 -18 -11 -24Z" />
            </>
          ) : (
            <Turned r={12} h={11} />
          )}
        </g>
      ))}
    </IsoBoard>
  );
}

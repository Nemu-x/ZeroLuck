import {
  type BoardProps,
  MORRIS_DIAGONALS,
  MORRIS_MILLS,
  type MorrisMove,
  type MorrisView,
  type Side,
} from '@zeroluck/engine';
import { type CSSProperties, useId } from 'react';
import { useGame } from '../../app/game';
import { boxOf, FlatBoard, FreeMark, MoverMark, placeOf, PreyMark, Slab, UNIT } from '../../ui/FlatBoard';
import { LAYOUT, POINT_NAMES } from './points';

/** What tells the boards of the Morris games apart. */
export interface Lines {
  readonly mills: readonly (readonly [number, number, number])[];
  /** The lines between the rings, as an SVG path. */
  readonly links: string;
  /** A class that colours the slab. */
  readonly stone?: string;
}
const SIDE_LINKS = 'M350 50V250M350 450V650M50 350H250M450 350H650';
export const NINE: Lines = { mills: MORRIS_MILLS, links: SIDE_LINKS };
export const TWELVE: Lines = {
  mills: [...MORRIS_MILLS, ...MORRIS_DIAGONALS],
  links: `${SIDE_LINKS}M50 50L250 250M650 50L450 250M650 650L450 450M50 650L250 450`,
  stone: 'green-stone',
};

/** Points of the mills closed by the last action, while the capture is still due. */
export function closedMill(
  view: MorrisView,
  lastMove: MorrisMove | null,
  { mills }: Lines = NINE,
): readonly number[] {
  if (!view.capturing || !lastMove || lastMove.type === 'capture') return [];
  const { to } = lastMove;
  const closed = mills.filter(
    (mill) => mill.includes(to) && mill.every((p) => view.points[p] === view.points[to]),
  );
  return [...new Set(closed.flat())];
}

/** Ivory carries rings and Graphite a diamond, so the sides differ without colour. */
export function PieceShape({ side }: { side: Side }) {
  const id = useId();
  return (
    <g className={side === 0 ? 'ivory' : 'graphite'}>
      <defs>
        <linearGradient id={id} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" className="face-light" />
          <stop offset="1" className="face-dark" />
        </linearGradient>
      </defs>
      <circle className="piece-shadow" cy="7" r="36" />
      <circle className="piece-side" cy="3" r="35" />
      <circle className="piece-face" r="34" fill={`url(#${id})`} />
      {side === 0 ? (
        <g className="engraving">
          <circle r="23" />
          <circle r="9" />
        </g>
      ) : (
        <path className="engraving" d="M0-17L17 0 0 17-17 0z" />
      )}
    </g>
  );
}

export function PieceIcon({ side }: { side: Side }) {
  return (
    <svg className="piece-icon" viewBox="-38 -37 76 80" aria-hidden="true">
      <PieceShape side={side} />
    </svg>
  );
}

interface FaceProps {
  readonly lines: Lines;
  readonly view: MorrisView;
  readonly player: Side;
  readonly selected: number | null;
  readonly lastMove: MorrisMove | null;
  readonly closedMill: readonly number[];
  readonly winner: Side | null;
  readonly flipped: boolean;
  readonly animate: boolean;
}

/** Slab, lines and pieces: everything that is only looked at. */
function Face(props: FaceProps) {
  const { lines, view, player, selected, lastMove, closedMill, winner, flipped, animate } = props;
  const slab = useId();
  const mills = lines.mills.filter((mill) => mill.every((p) => closedMill.includes(p)));
  const from = lastMove?.type === 'slide' ? placeOf(LAYOUT, lastMove.from, flipped) : null;
  const landed = lastMove && lastMove.type !== 'capture' ? lastMove.to : null;
  return (
    <>
      <g className={lines.stone}>
        <Slab id={slab} width={6} height={6} />
      </g>
      {['groove', 'inlay'].map((name) => (
        <g key={name} className={name}>
          {[0, 1, 2].map((ring) => (
            <rect
              key={ring}
              x={50 + ring * UNIT}
              y={50 + ring * UNIT}
              width={(6 - 2 * ring) * UNIT}
              height={(6 - 2 * ring) * UNIT}
              rx="3"
            />
          ))}
          <path d={lines.links} />
        </g>
      ))}
      {POINT_NAMES.map((name, p) => {
        const { x, y } = placeOf(LAYOUT, p, flipped);
        return <circle key={name} className="socket" cx={x} cy={y} r="11" />;
      })}
      <g className="coordinates">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <g key={i}>
            <text x={50 + i * UNIT} y="708">
              {'abcdefg'[flipped ? 6 - i : i]}
            </text>
            <text x="-6" y={55 + i * UNIT}>
              {flipped ? i + 1 : 7 - i}
            </text>
          </g>
        ))}
      </g>
      {from && landed !== null && (
        <g className="trail">
          <line x1={from.x} y1={from.y} x2={placeOf(LAYOUT, landed, flipped).x} y2={placeOf(LAYOUT, landed, flipped).y} />
          <circle cx={from.x} cy={from.y} r="20" />
        </g>
      )}
      {mills.map((mill) => {
        const [a, b] = [placeOf(LAYOUT, mill[0], flipped), placeOf(LAYOUT, mill[2], flipped)];
        return <line key={mill.join()} className="mill" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
      })}
      {view.points.map((owner, p) => {
        if (owner === 0) return null;
        const { x, y } = placeOf(LAYOUT, p, flipped);
        const arrived = animate && p === landed;
        const style =
          arrived && from
            ? ({ '--dx': `${from.x - x}px`, '--dy': `${from.y - y}px` } as CSSProperties)
            : undefined;
        const motion = arrived ? (from ? 'slides' : 'drops') : '';
        const state = [
          p === selected && 'lifted',
          p === landed && 'latest',
          closedMill.includes(p) && 'milled',
          winner === owner - 1 && 'victorious',
        ];
        return (
          <g key={`${POINT_NAMES[p]}${owner}`} transform={`translate(${x} ${y})`}>
            <g className={`piece ${motion}`} style={style}>
              <g className={['pose', ...state.filter(Boolean)].join(' ')}>
                <circle className="halo" r="41" />
                <PieceShape side={(owner - 1) as Side} />
              </g>
            </g>
          </g>
        );
      })}
      {animate && lastMove?.type === 'capture' && (
        <g
          key={`taken${lastMove.at}`}
          transform={`translate(${placeOf(LAYOUT, lastMove.at, flipped).x} ${placeOf(LAYOUT, lastMove.at, flipped).y})`}
        >
          <g className="taken">
            <PieceShape side={player} />
          </g>
        </g>
      )}
    </>
  );
}

const VIEW_BOX = boxOf(6, 6);

/** A still picture of a position. */
export function Picture({
  lines,
  view,
  closedMill = [],
}: {
  lines: Lines;
  view: MorrisView;
  closedMill?: readonly number[];
}) {
  return (
    <svg className="board diagram" viewBox={VIEW_BOX} aria-hidden="true">
      <Face
        lines={lines}
        view={view}
        player={0}
        selected={null}
        lastMove={null}
        closedMill={closedMill}
        winner={null}
        flipped={false}
        animate={false}
      />
    </svg>
  );
}

export function MorrisBoard({ lines, ...props }: BoardProps<MorrisView, MorrisMove> & { lines: Lines }) {
  const { view, player, selected, lastMove, winner, flipped, reducedMotion } = props;
  const { t } = useGame();
  return (
    <FlatBoard
      {...props}
      layout={LAYOUT}
      names={POINT_NAMES}
      viewBox={VIEW_BOX}
      describe={(point) => t(['board.empty', 'board.first', 'board.second'][view.points[point] ?? 0] as string)}
      mark={(point) => (view.capturing ? <PreyMark /> : view.points[point] ? <MoverMark /> : <FreeMark />)}
    >
      {() => (
        <Face
          lines={lines}
          view={view}
          player={player}
          selected={selected}
          lastMove={lastMove}
          closedMill={closedMill(view, lastMove, lines)}
          winner={winner}
          flipped={flipped}
          animate={!reducedMotion}
        />
      )}
    </FlatBoard>
  );
}

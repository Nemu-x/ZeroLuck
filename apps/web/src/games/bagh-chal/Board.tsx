import type { BaghChalMove, BaghChalView, BoardProps, Side } from '@zeroluck/engine';
import { type CSSProperties, useId } from 'react';
import { useGame } from '../../app/game';
import { boxOf, FlatBoard, FreeMark, MoverMark, placeOf, Slab } from '../../ui/FlatBoard';
import { Goat, Tiger } from './figures';
import { LAYOUT, POINT_NAMES } from './points';

const VIEW_BOX = boxOf(4, 4);
const GOAT: Side = 0;

export function PieceIcon({ side }: { side: Side }) {
  return (
    <svg className="piece-icon" viewBox="-42 -42 84 84" aria-hidden="true">
      {side === GOAT ? <Goat /> : <Tiger />}
    </svg>
  );
}

const LINES = [
  // The frame and the lines across.
  'M50 50H450V450H50ZM150 50V450M250 50V450M350 50V450M50 150H450M50 250H450M50 350H450',
  // The long diagonals and the diamond between the middles of the sides.
  'M50 50L450 450M450 50L50 450M250 50L450 250L250 450L50 250Z',
].join('');

interface FaceProps {
  readonly view: BaghChalView;
  readonly selected?: number | null;
  readonly lastMove?: BaghChalMove | null;
  readonly winner?: Side | null;
  readonly flipped?: boolean;
  readonly animate?: boolean;
}

/** Slab, lines and pieces: everything that is only looked at. */
function Face({ view, selected = null, lastMove = null, winner = null, flipped = false, animate = false }: FaceProps) {
  const slab = useId();
  const at = (point: number) => placeOf(LAYOUT, point, flipped);
  const from = lastMove && lastMove.type !== 'place' ? at(lastMove.from) : null;
  const landed = lastMove?.to ?? null;
  return (
    <>
      <Slab id={slab} width={4} height={4} />
      <path className="groove" d={LINES} />
      <path className="inlay" d={LINES} />
      {LAYOUT.points.map((p) => (
        <circle key={p} className="socket" cx={at(p).x} cy={at(p).y} r="9" />
      ))}
      <g className="coordinates">
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <text x={50 + i * 100} y="508">
              {'abcde'[flipped ? 4 - i : i]}
            </text>
            <text x="-6" y={55 + i * 100}>
              {flipped ? i + 1 : 5 - i}
            </text>
          </g>
        ))}
      </g>
      {from && landed !== null && (
        <g className="trail">
          <line x1={from.x} y1={from.y} x2={at(landed).x} y2={at(landed).y} />
          <circle cx={from.x} cy={from.y} r="20" />
        </g>
      )}
      {view.points.map((owner, p) => {
        if (owner === 0) return null;
        const { x, y } = at(p);
        const arrived = animate && p === landed;
        const style =
          arrived && from
            ? ({ '--dx': `${from.x - x}px`, '--dy': `${from.y - y}px` } as CSSProperties)
            : undefined;
        const trapped = view.trapped.includes(p);
        const state = [
          p === selected && 'lifted',
          p === landed && 'latest',
          trapped && 'shut-in',
          winner === owner - 1 && 'victorious',
        ];
        return (
          <g key={`${POINT_NAMES[p]}${owner}`} transform={`translate(${x} ${y})`}>
            <g className={`piece ${arrived ? (from ? 'slides' : 'drops') : ''}`} style={style}>
              <g className={['pose', ...state.filter(Boolean)].join(' ')}>
                <circle className="halo" r="44" />
                <g transform="scale(0.9)">{owner === 1 ? <Goat /> : <Tiger />}</g>
              </g>
            </g>
          </g>
        );
      })}
      {animate && lastMove?.type === 'jump' && (
        <g key={`taken${lastMove.over}`} transform={`translate(${at(lastMove.over).x} ${at(lastMove.over).y})`}>
          <g className="taken" transform="scale(0.9)">
            <Goat />
          </g>
        </g>
      )}
    </>
  );
}

/** A still picture of a position. */
export function Diagram({ view }: { view: BaghChalView }) {
  return (
    <svg className="board diagram" viewBox={VIEW_BOX} aria-hidden="true">
      <Face view={view} />
    </svg>
  );
}

export function Board(props: BoardProps<BaghChalView, BaghChalMove>) {
  const { view, selected, lastMove, winner, flipped, reducedMotion } = props;
  const { t } = useGame();
  return (
    <FlatBoard
      {...props}
      layout={LAYOUT}
      names={POINT_NAMES}
      viewBox={VIEW_BOX}
      describe={(point) => {
        const what = t(['board.empty', 'board.first', 'board.second'][view.points[point] ?? 0] as string);
        return view.trapped.includes(point) ? `${what}, ${t('board.trapped')}` : what;
      }}
      mark={(point) => (view.points[point] ? <MoverMark /> : <FreeMark />)}
    >
      {() => (
        <Face
          view={view}
          selected={selected}
          lastMove={lastMove}
          winner={winner}
          flipped={flipped}
          animate={!reducedMotion}
        />
      )}
    </FlatBoard>
  );
}

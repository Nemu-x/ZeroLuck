import type { BoardProps, Side, TaflMove, TaflView } from '@zeroluck/engine';
import { type CSSProperties, useId } from 'react';
import { useGame } from '../../app/game';
import { boxOf, FlatBoard, FreeMark, HALF, MoverMark, placeOf, Slab, UNIT } from '../../ui/FlatBoard';
import { Attacker, Defender, King } from './figures';
import { ATTACKER, KING, LAYOUT, POINT_NAMES, ROYAL, SIZE } from './points';

const VIEW_BOX = boxOf(SIZE - 1, SIZE - 1);
const EDGE = SIZE * UNIT;

export function Man({ kind }: { kind: number }) {
  return kind === ATTACKER ? <Attacker /> : kind === KING ? <King /> : <Defender />;
}

export function PieceIcon({ side }: { side: Side }) {
  return (
    <svg className="piece-icon" viewBox="-42 -42 84 84" aria-hidden="true">
      {side === 0 ? <Attacker /> : <King />}
    </svg>
  );
}

/** The lines between the squares, without the frame. */
const LINES = Array.from({ length: SIZE - 1 }, (_, i) => (i + 1) * UNIT)
  .map((n) => `M${n} 0V${EDGE}M0 ${n}H${EDGE}`)
  .join('');

/** Where the attackers set out from, one camp in the middle of each side. */
const CAMP = 'M300 0H800V100H600V200H500V100H300Z';

const sideOf = (kind: number): Side => (kind === ATTACKER ? 0 : 1);

interface FaceProps {
  readonly view: TaflView;
  readonly selected?: number | null;
  readonly aim?: number | null;
  readonly lastMove?: TaflMove | null;
  readonly winner?: Side | null;
  readonly flipped?: boolean;
  readonly animate?: boolean;
}

/** Slab, squares and pieces: everything that is only looked at. */
function Face({ view, selected = null, aim = null, lastMove = null, winner = null, flipped = false, animate = false }: FaceProps) {
  const slab = useId();
  const at = (point: number) => placeOf(LAYOUT, point, flipped);
  const from = lastMove && at(lastMove.from);
  const mover = lastMove && sideOf(view.squares[lastMove.to] ?? 0);
  return (
    <>
      <Slab id={slab} width={SIZE - 1} height={SIZE - 1} />
      {[0, 90, 180, 270].map((turn) => (
        <path key={turn} className="tafl-camp" d={CAMP} transform={`rotate(${turn} ${EDGE / 2} ${EDGE / 2})`} />
      ))}
      <path className="inlay grid" d={LINES} />
      {ROYAL.map((p) => (
        <g key={p} className="tafl-royal" transform={`translate(${at(p).x} ${at(p).y})`}>
          <rect x="-44" y="-44" width="88" height="88" rx="8" />
          {/* An endless knot. */}
          <path d="M-30-10H10V30H-10V-30H30V10H-30ZM-30-10V10M30 10V-10M-10-30H10M-10 30H10" />
        </g>
      ))}
      <g className="coordinates small">
        {Array.from({ length: SIZE }, (_, i) => (
          <g key={i}>
            <text x={i * UNIT + 86} y={EDGE - 8}>
              {'abcdefghijk'[flipped ? SIZE - 1 - i : i]}
            </text>
            <text x="16" y={i * UNIT + 28}>
              {flipped ? i + 1 : SIZE - i}
            </text>
          </g>
        ))}
      </g>
      {from && lastMove && (
        <g className="trail">
          <line x1={from.x} y1={from.y} x2={at(lastMove.to).x} y2={at(lastMove.to).y} />
          <circle cx={from.x} cy={from.y} r="20" />
        </g>
      )}
      {view.squares.map((kind, p) => {
        if (kind === 0) return null;
        const { x, y } = at(p);
        const arrived = animate && p === lastMove?.to;
        const style =
          arrived && from
            ? ({ '--dx': `${from.x - x}px`, '--dy': `${from.y - y}px` } as CSSProperties)
            : undefined;
        const state = [p === selected && 'lifted', p === lastMove?.to && 'latest', winner === sideOf(kind) && 'victorious'];
        return (
          <g key={`${p}-${kind}`} transform={`translate(${x} ${y})`}>
            <g className={arrived ? 'piece slides' : 'piece'} style={style}>
              <g className={['pose', ...state.filter(Boolean)].join(' ')}>
                <circle className="halo" r="45" />
                <Man kind={kind} />
              </g>
            </g>
          </g>
        );
      })}
      {animate &&
        lastMove?.captured.map((p) => (
          <g key={`taken-${lastMove.from}-${p}`} transform={`translate(${at(p).x} ${at(p).y})`}>
            <g className="taken">{mover === 0 ? <Defender /> : <Attacker />}</g>
          </g>
        ))}
      {aim !== null && selected !== null && (
        <g className="ghost tafl-aim" transform={`translate(${at(aim).x} ${at(aim).y})`}>
          <Man kind={view.squares[selected] ?? ATTACKER} />
          <circle className="latest-stone" r={HALF - 4} />
        </g>
      )}
    </>
  );
}

/** A still picture of a position, on request with the move that is about to happen. */
export function Diagram({ view, step }: { view: TaflView; step?: readonly [number, number] }) {
  const [from, to] = step ? [placeOf(LAYOUT, step[0], false), placeOf(LAYOUT, step[1], false)] : [];
  return (
    <svg className="board diagram" viewBox={VIEW_BOX} aria-hidden="true">
      <Face view={view} />
      {from && to && (
        <g className="step">
          <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
          <circle cx={to.x} cy={to.y} r="24" />
        </g>
      )}
    </svg>
  );
}

const KINDS = ['board.empty', 'board.first', 'board.second', 'board.king'] as const;

export function Board(props: BoardProps<TaflView, TaflMove>) {
  const { view, selected, targets, lastMove, winner, flipped, reducedMotion } = props;
  const { t } = useGame();
  return (
    <FlatBoard
      {...props}
      layout={LAYOUT}
      names={POINT_NAMES}
      viewBox={VIEW_BOX}
      fine
      describe={(point) => {
        const kind = view.squares[point] ?? 0;
        return kind === 0 && ROYAL.includes(point) ? t('board.royal') : t(KINDS[kind] ?? 'board.empty');
      }}
      mark={(point) => (view.squares[point] ? <MoverMark /> : <FreeMark />)}
    >
      {(touched) => (
        <Face
          view={view}
          selected={selected}
          aim={touched !== null && targets.has(touched) && !view.squares[touched] ? touched : null}
          lastMove={lastMove}
          winner={winner}
          flipped={flipped}
          animate={!reducedMotion}
        />
      )}
    </FlatBoard>
  );
}

import type { RaumschachMove, RaumschachView, Side } from '@zeroluck/engine';
import { type CSSProperties, useId } from 'react';
import { useGame } from '../../app/game';
import type { TableBoardProps } from '../../play/definition';
import { boxOf, FlatBoard, FreeMark, HALF, MoverMark, placeOf, PreyMark, UNIT } from '../../ui/FlatBoard';
import { Figure } from './figures';
import { BLACK, HEIGHT, kindOf, LAYOUT, LEVELS, plateOf, POINT_NAMES, SIZE, WIDTH } from './points';

const VIEW_BOX = boxOf(WIDTH - 1, HEIGHT - 1);
const PLATE = SIZE * UNIT;

const sideOf = (piece: number): Side => (piece < BLACK ? 0 : 1);

/** One level: a plate of stone. Its letter is at half height, where the column beside it has a gap. */
function Plate({ level, slab, flipped }: { level: number; slab: string; flipped: boolean }) {
  const { x, y } = plateOf(level);
  const size = { width: PLATE + 24, height: PLATE + 24, rx: 20 };
  const left = level % 2 === 0;
  return (
    <g transform={`translate(${x * UNIT} ${y * UNIT})`}>
      <rect className="slab-edge" x="-12" y="-6" {...size} />
      <rect className="slab" x="-12" y="-12" {...size} fill={`url(#${slab})`} />
      <path
        className="raum-dark"
        d={Array.from({ length: 25 }, (_, i) => [i % 5, Math.floor(i / 5)] as const)
          // Aa1 is dark, and so is every cell that a bishop reaches from it.
          .filter(([c, r]) => (c + (4 - r) + level) % 2 === 0)
          .map(([c, r]) => `M${c * UNIT} ${r * UNIT}h${UNIT}v${UNIT}h${-UNIT}Z`)
          .join('')}
      />
      <text className="raum-level" x={left ? PLATE + 48 : -48} y={PLATE / 2 + 19} textAnchor="middle">
        {'ABCDE'[level]}
      </text>
      <g className="coordinates raum-names">
        {Array.from({ length: SIZE }, (_, i) => (
          <g key={i}>
            <text x={i * UNIT + 95} y={PLATE - 5} textAnchor="end">
              {'abcde'[flipped ? 4 - i : i]}
            </text>
            <text x="5" y={i * UNIT + 21} textAnchor="start">
              {flipped ? i + 1 : SIZE - i}
            </text>
          </g>
        ))}
      </g>
    </g>
  );
}

interface FaceProps {
  readonly view: RaumschachView;
  readonly selected?: number | null;
  readonly lastMove?: RaumschachMove | null;
  readonly winner?: Side | null;
  readonly flipped?: boolean;
  readonly animate?: boolean;
  /** Where a pawn goes that is about to become something. */
  readonly landing?: number | null;
}

/** Plates and pieces: everything that is only looked at. */
function Face({ view, selected = null, lastMove = null, winner = null, flipped = false, animate = false, landing = null }: FaceProps) {
  const slab = useId();
  const at = (point: number) => placeOf(LAYOUT, point, flipped);
  const from = lastMove && at(lastMove.from);
  const to = lastMove && at(lastMove.to);
  return (
    <>
      <defs>
        <linearGradient id={slab} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" className="slab-light" />
          <stop offset="1" className="slab-dark" />
        </linearGradient>
      </defs>
      {Array.from({ length: LEVELS }, (_, level) => (
        <Plate key={level} level={level} slab={slab} flipped={flipped} />
      ))}
      {from && to && (
        <g className="trail">
          <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
          <circle cx={from.x} cy={from.y} r="20" />
        </g>
      )}
      {view.check !== null && (
        <circle className="raum-check" cx={at(view.check).x} cy={at(view.check).y} r={HALF - 5} />
      )}
      {landing !== null && <circle className="raum-landing" cx={at(landing).x} cy={at(landing).y} r={HALF - 8} />}
      {view.cells.map((piece, p) => {
        if (piece === 0) return null;
        const { x, y } = at(p);
        const arrived = animate && p === lastMove?.to;
        const style =
          arrived && from ? ({ '--dx': `${from.x - x}px`, '--dy': `${from.y - y}px` } as CSSProperties) : undefined;
        const state = [p === selected && 'lifted', p === lastMove?.to && 'latest', winner === sideOf(piece) && 'victorious'];
        return (
          <g key={`${p}-${piece}`} transform={`translate(${x} ${y})`}>
            <g className={arrived ? 'piece slides' : 'piece'} style={style}>
              <g className={['pose', ...state.filter(Boolean)].join(' ')}>
                <circle className="halo" r="45" />
                <Figure piece={piece} />
              </g>
            </g>
          </g>
        );
      })}
      {animate && lastMove && lastMove.captured !== 0 && to && (
        <g key={`taken-${lastMove.from}-${lastMove.to}`} transform={`translate(${to.x} ${to.y})`}>
          <g className="taken">
            <Figure piece={lastMove.captured} />
          </g>
        </g>
      )}
    </>
  );
}

/** A still picture of a position, on request with cells a piece can go to. */
export function Diagram({ view, marks = [] }: { view: RaumschachView; marks?: readonly number[] }) {
  return (
    <svg className="board diagram raum-diagram" viewBox={VIEW_BOX} aria-hidden="true">
      <Face view={view} />
      {marks.map((cell) => {
        const { x, y } = placeOf(LAYOUT, cell, false);
        return (
          <g key={cell} transform={`translate(${x} ${y})`}>
            {view.cells[cell] ? <PreyMark /> : <circle className="mark-free" r="17" />}
          </g>
        );
      })}
    </svg>
  );
}

export function Board(props: TableBoardProps<RaumschachView, RaumschachMove>) {
  const { view, player, selected, picked, lastMove, winner, flipped, reducedMotion } = props;
  const { t } = useGame();
  return (
    <FlatBoard
      {...props}
      layout={LAYOUT}
      names={POINT_NAMES}
      viewBox={VIEW_BOX}
      fine
      entry={flipped ? 124 : 0}
      describe={(point) => {
        const piece = view.cells[point] ?? 0;
        if (piece === 0) return t('board.empty');
        const words = t(sideOf(piece) === 0 ? 'board.first' : 'board.second', { piece: t(`piece.${kindOf(piece)}`) });
        return point === view.check ? `${words}, ${t('board.check')}` : words;
      }}
      mark={(point) => {
        const piece = view.cells[point] ?? 0;
        return piece === 0 ? <FreeMark /> : sideOf(piece) === player ? <MoverMark /> : <PreyMark />;
      }}
    >
      {() => (
        <Face
          view={view}
          selected={selected}
          lastMove={lastMove}
          winner={winner}
          flipped={flipped}
          animate={!reducedMotion}
          landing={picked[1] ?? null}
        />
      )}
    </FlatBoard>
  );
}


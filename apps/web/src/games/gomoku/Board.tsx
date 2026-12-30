import type { BoardProps, GomokuMove, GomokuView, Side } from '@zeroluck/engine';
import { useId } from 'react';
import { useGame } from '../../app/game';
import { boxOf, FlatBoard, placeOf, Slab } from '../../ui/FlatBoard';
import { LAYOUT, POINT_NAMES, SIZE } from './points';

const LAST = SIZE - 1;
const FAR = 50 + LAST * 100;
const CENTRE = POINT_NAMES.indexOf('h8');
/** The dots that help the eye count. */
const STARS = ['d12', 'l12', 'h8', 'd4', 'l4'].map((name) => POINT_NAMES.indexOf(name));
const GRID = Array.from({ length: SIZE }, (_, i) => `M50 ${50 + i * 100}H${FAR}M${50 + i * 100} 50V${FAR}`).join('');

/** Black carries a diamond and White a ring, so they differ without colour, even when small. */
export function Stone({ side }: { side: Side }) {
  return (
    <g className={side === 0 ? 'stone black' : 'stone white'}>
      <circle className="piece-shadow" cy="7" r="43" />
      <circle className="face" r="43" />
      {side === 0 ? <path className="engraving" d="M0-17L17 0 0 17-17 0Z" /> : <circle className="engraving" r="23" />}
    </g>
  );
}

export function PieceIcon({ side }: { side: Side }) {
  return (
    <svg className="piece-icon" viewBox="-47 -47 94 98" aria-hidden="true">
      <Stone side={side} />
    </svg>
  );
}

interface FaceProps {
  readonly view: GomokuView;
  readonly player?: Side;
  /** A point about to be played, shown with lines that a finger does not cover. */
  readonly aim?: number | null;
  readonly lastMove?: GomokuMove | null;
  readonly flipped?: boolean;
  readonly animate?: boolean;
}

/** Slab, lines and stones: everything that is only looked at. */
function Face({ view, player = 0, aim = null, lastMove = null, flipped = false, animate = false }: FaceProps) {
  const slab = useId();
  const at = (cell: number) => placeOf(LAYOUT, cell, flipped);
  const [start, end] = [view.winning[0], view.winning.at(-1)];
  const won = start !== undefined && end !== undefined ? [at(start), at(end)] as const : null;
  const cross = aim === null ? null : at(aim);
  return (
    <>
      <Slab id={slab} width={LAST} height={LAST} />
      <path className="inlay grid" d={GRID} />
      {STARS.map((cell) => (
        <circle key={cell} className="socket" cx={at(cell).x} cy={at(cell).y} r="12" />
      ))}
      <g className="coordinates small">
        {Array.from({ length: SIZE }, (_, i) => (
          <g key={i}>
            <text x={50 + i * 100} y={FAR + 60}>
              {'abcdefghijklmno'[flipped ? LAST - i : i]}
            </text>
            <text x="1" y={58 + i * 100}>
              {flipped ? i + 1 : SIZE - i}
            </text>
          </g>
        ))}
      </g>
      {cross && <path className="crosshair" d={`M-10 ${cross.y}H${FAR + 60}M${cross.x} -10V${FAR + 60}`} />}
      {view.cells.map((owner, cell) => {
        if (owner === 0) return null;
        const { x, y } = at(cell);
        const latest = cell === lastMove?.to;
        return (
          <g key={cell} transform={`translate(${x} ${y})`}>
            <g className={animate && latest ? 'drops' : ''}>
              <Stone side={(owner - 1) as Side} />
              {latest && !won && <circle className="latest-stone" r="43" />}
            </g>
          </g>
        );
      })}
      {won && <line className="five" x1={won[0].x} y1={won[0].y} x2={won[1].x} y2={won[1].y} />}
      {cross && aim !== null && view.cells[aim] === 0 && (
        <g className="ghost" transform={`translate(${cross.x} ${cross.y})`}>
          <Stone side={player} />
          <circle className="latest-stone" r="47" />
        </g>
      )}
    </>
  );
}

const WHOLE = boxOf(LAST, LAST);

/** A still picture of a position, from close by if there is little on the board. */
export function Diagram({ view, whole = false }: { view: GomokuView; whole?: boolean }) {
  return (
    <svg className="board diagram" viewBox={whole ? WHOLE : closeUp(view)} aria-hidden="true">
      <Face view={view} />
    </svg>
  );
}

/** A square around all stones, at least nine points wide. */
function closeUp({ cells }: GomokuView): string {
  const used = LAYOUT.points.filter((cell) => cells[cell] !== 0).map((cell) => LAYOUT.spot(cell));
  const [xs, ys] = [used.map((s) => s.x), used.map((s) => s.y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = used.length === 0 ? 9 : Math.max(9, right - left + 3, bottom - top + 3);
  if (span >= SIZE) return WHOLE;
  const from = (a: number, b: number) =>
    Math.min(SIZE - span, Math.max(0, Math.round((a + b - span + 1) / 2))) * 100;
  return `${used.length ? from(left, right) : 300} ${used.length ? from(top, bottom) : 300} ${span * 100} ${span * 100}`;
}

export function Board(props: BoardProps<GomokuView, GomokuMove>) {
  const { view, player, selected, targets, lastMove, flipped, reducedMotion } = props;
  const { t } = useGame();
  return (
    <FlatBoard
      {...props}
      layout={LAYOUT}
      names={POINT_NAMES}
      viewBox={WHOLE}
      entry={lastMove?.to ?? CENTRE}
      fine
      describe={(cell) => t(['board.empty', 'board.first', 'board.second'][view.cells[cell] ?? 0] as string)}
      preview={() => <circle className={`ghost-stone side-${player}`} r="43" />}
    >
      {(touched) => (
        <Face
          view={view}
          player={player}
          aim={targets.size > 0 ? (touched ?? selected) : null}
          lastMove={lastMove}
          flipped={flipped}
          animate={!reducedMotion}
        />
      )}
    </FlatBoard>
  );
}

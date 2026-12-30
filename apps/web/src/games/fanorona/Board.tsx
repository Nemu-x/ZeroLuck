import { type BoardProps, fanoronaGroups, type FanoronaMove, type FanoronaView, type Side } from '@zeroluck/engine';
import { type CSSProperties, useId } from 'react';
import { useGame } from '../../app/game';
import type { TableBoardProps } from '../../play/definition';
import { boxOf, FlatBoard, FreeMark, HALF, MoverMark, placeOf, PreyMark, Slab, UNIT } from '../../ui/FlatBoard';
import { Man } from '../../ui/men';
import { FILES, LAYOUT, LINES, POINT_NAMES, RANKS } from './points';

const VIEW_BOX = boxOf(FILES - 1, RANKS - 1);
const DRAWING = LINES.map((line) => line.map((n) => HALF + n * UNIT))
  .map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`)
  .join('');
const MAN = 'scale(0.86)';

/** A step that could take men in two ways, and which ones. */
export interface Choice {
  readonly to: number;
  readonly approach: readonly number[];
  readonly withdrawal: readonly number[];
}

/** The app asks for a third press only if a step takes men in front as well as behind. */
export function choiceOf({ view, picked }: Pick<TableBoardProps<FanoronaView, FanoronaMove>, 'view' | 'picked'>): Choice | null {
  const [from, to] = picked;
  return from === undefined || to === undefined ? null : { to, ...fanoronaGroups(view.points, from, to) };
}

interface FaceProps {
  readonly view: FanoronaView;
  readonly player?: Side;
  readonly selected?: number | null;
  readonly choice?: Choice | null;
  /** The point under the finger, if it can be pressed. */
  readonly aim?: number | null;
  readonly lastMove?: FanoronaMove | null;
  readonly winner?: Side | null;
  readonly flipped?: boolean;
  readonly animate?: boolean;
}

/** Slab, lines and men: everything that is only looked at. */
function Face(props: FaceProps) {
  const { view, player = 0, selected = null, choice = null, aim = null, lastMove = null, winner = null } = props;
  const { flipped = false, animate = false } = props;
  const slab = useId();
  const at = (point: number) => placeOf(LAYOUT, point, flipped);
  const move = lastMove && lastMove.type !== 'end' ? lastMove : null;
  const from = move ? at(move.from) : null;
  /** From where the men are taken to the last of them. */
  const reach = (start: number, men: readonly number[]) => {
    const [a, b] = [at(start), at(men.at(-1) ?? start)];
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  };
  return (
    <>
      <Slab id={slab} width={FILES - 1} height={RANKS - 1} />
      <path className="groove" d={DRAWING} />
      <path className="inlay" d={DRAWING} />
      {LAYOUT.points.map((p) => (
        <circle key={p} className="socket" cx={at(p).x} cy={at(p).y} r="8" />
      ))}
      <g className="coordinates">
        {Array.from({ length: FILES }, (_, i) => (
          <text key={i} x={HALF + i * UNIT} y={RANKS * UNIT + 8}>
            {'abcdefghi'[flipped ? FILES - 1 - i : i]}
          </text>
        ))}
        {Array.from({ length: RANKS }, (_, i) => (
          <text key={i} x="-6" y={HALF + 5 + i * UNIT}>
            {flipped ? i + 1 : RANKS - i}
          </text>
        ))}
      </g>
      {move && from && (
        <g className="trail">
          <line x1={from.x} y1={from.y} x2={at(move.to).x} y2={at(move.to).y} />
          {!view.visited.includes(move.from) && <circle cx={from.x} cy={from.y} r="20" />}
        </g>
      )}
      <g className="trail">
        {view.visited.map((p) => p !== view.moving && <circle key={p} cx={at(p).x} cy={at(p).y} r="20" />)}
      </g>
      {view.points.map((owner, p) => {
        if (owner === 0) return null;
        const { x, y } = at(p);
        const arrived = animate && p === move?.to;
        const style =
          arrived && from
            ? ({ '--dx': `${from.x - x}px`, '--dy': `${from.y - y}px` } as CSSProperties)
            : undefined;
        const state = [p === selected && 'lifted', winner === owner - 1 && 'victorious'];
        return (
          <g key={`${p}-${owner}`} transform={`translate(${x} ${y})`}>
            <g className={arrived ? 'slides' : ''} style={style}>
              <g className={['pose', ...state.filter(Boolean)].join(' ')}>
                <circle className="halo" r="43" />
                <g transform={MAN}>
                  <Man side={(owner - 1) as Side} />
                </g>
                {p === move?.to && <circle className="latest-stone" r="40" />}
              </g>
            </g>
          </g>
        );
      })}
      {animate &&
        move?.type === 'capture' &&
        move.captured.map((p) => (
          <g key={`taken-${move.from}-${p}`} transform={`translate(${at(p).x} ${at(p).y})`}>
            <g className="taken">
              <g transform={MAN}>
                <Man side={view.points[move.to] === 1 ? 1 : 0} />
              </g>
            </g>
          </g>
        ))}
      {choice && selected !== null && (
        <g className="ways">
          <line className="approach" {...reach(choice.to, choice.approach)} />
          <line className="withdrawal" {...reach(selected, choice.withdrawal)} />
        </g>
      )}
      {(choice || aim !== null) && (
        <g className="ghost faint" transform={`translate(${at(choice?.to ?? (aim as number)).x} ${at(choice?.to ?? (aim as number)).y})`}>
          <g transform={MAN}>
            <Man side={player} />
          </g>
          <circle className="latest-stone" r="40" />
        </g>
      )}
    </>
  );
}

/** A still picture of a position, on request with a capture that is about to happen. */
export function Diagram({ view, step }: { view: FanoronaView; step?: readonly [number, number] }) {
  const groups = step && fanoronaGroups(view.points, step[0], step[1]);
  const men = groups ? [...groups.approach, ...groups.withdrawal] : [];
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
      {men.map((p) => (
        <g key={p} transform={`translate(${placeOf(LAYOUT, p, false).x} ${placeOf(LAYOUT, p, false).y})`}>
          <PreyMark />
        </g>
      ))}
    </svg>
  );
}

export function Board(props: TableBoardProps<FanoronaView, FanoronaMove> & BoardProps<FanoronaView, FanoronaMove>) {
  const { view, player, selected, targets, lastMove, winner, flipped, reducedMotion } = props;
  const { t } = useGame();
  const choice = choiceOf(props);
  return (
    <FlatBoard
      {...props}
      layout={LAYOUT}
      names={POINT_NAMES}
      viewBox={VIEW_BOX}
      fine
      describe={(point) =>
        [
          t(['board.empty', 'board.first', 'board.second'][view.points[point] ?? 0] as string),
          point === view.moving && t('board.moving'),
          point !== view.moving && view.visited.includes(point) && t('board.visited'),
          choice?.approach.includes(point) && t('board.approach'),
          choice?.withdrawal.includes(point) && t('board.withdrawal'),
        ]
          .filter(Boolean)
          .join(', ')
      }
      mark={(point) => (choice ? <PreyMark /> : view.points[point] ? <MoverMark /> : <FreeMark />)}
    >
      {(touched) => (
        <Face
          view={view}
          player={player}
          selected={selected}
          choice={choice}
          aim={touched !== null && targets.has(touched) && !view.points[touched] ? touched : null}
          lastMove={lastMove}
          winner={winner}
          flipped={flipped}
          animate={!reducedMotion}
        />
      )}
    </FlatBoard>
  );
}

import { type BoardProps, type HexMove, type HexView, mirrorHexCell, type Side } from '@zeroluck/engine';
import { type CSSProperties, useId } from 'react';
import { useGame } from '../../app/game';
import { FlatBoard, placeOf, UNIT } from '../../ui/FlatBoard';
import { Man } from '../../ui/men';
import { gridOf, neighbours, ROW } from './points';

/** From the centre of a cell to its corners. */
const CORNER = UNIT / Math.sqrt(3);
const HALF = UNIT / 2;
/** Width of the coloured edges. */
const EDGE = 26;
const MAN = 'scale(0.86)';

const CELL = `M0 ${-CORNER}L${HALF} ${-CORNER / 2}V${CORNER / 2}L0 ${CORNER}L${-HALF} ${CORNER / 2}V${-CORNER / 2}Z`;

type Point = readonly [number, number];
const pathOf = (points: readonly Point[]) => `M${points.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}`;

/** The edges the players own, as lines along the outer cells. */
function edgesOf(size: number) {
  const last = size - 1;
  const at = (c: number, r: number, dx: number, dy: number): Point => [
    HALF + (c + r / 2) * UNIT + dx,
    HALF + r * ROW * UNIT + dy,
  ];
  const cells = Array.from({ length: size }, (_, i) => i);
  /** The outer corner of the board where one edge gives way to the other. */
  const shared = at(last, 0, HALF / 2, -CORNER * 0.75);
  const top = [
    ...cells.flatMap((c) => [at(c, 0, -HALF, -CORNER / 2), at(c, 0, 0, -CORNER)]),
    shared,
  ];
  const right = [
    shared,
    ...cells.flatMap((r) => [at(last, r, HALF, -CORNER / 2), at(last, r, HALF, CORNER / 2)]),
  ];
  const middle = at(last / 2, last / 2, 0, 0);
  const opposite = (points: readonly Point[]) =>
    points.map(([x, y]): Point => [2 * middle[0] - x, 2 * middle[1] - y]);
  const away = (points: readonly Point[], [dx, dy]: Point) => points.map(([x, y]): Point => [x + dx, y + dy]);
  const out = EDGE * 0.55;
  const beside = away(right, [ROW * out, -out / 2]);
  return {
    outline: [...top, ...right.slice(1), ...opposite(top), ...opposite(right).slice(1)],
    first: [top, opposite(top)],
    second: [right, opposite(right)],
    brass: [beside, opposite(beside)],
  };
}

const drawings = new Map<number, { readonly [K in 'cells' | 'outline' | 'first' | 'second' | 'brass' | 'box']: string }>();
function drawingOf(size: number) {
  let drawing = drawings.get(size);
  if (!drawing) {
    const { layout } = gridOf(size);
    const edges = edgesOf(size);
    const join = (lines: readonly (readonly Point[])[]) => lines.map(pathOf).join('');
    const width = (size * 1.5 - 0.5) * UNIT;
    const height = (size - 1) * ROW * UNIT + 2 * CORNER;
    drawing = {
      cells: layout.points
        .map((cell) => placeOf(layout, cell, false))
        .map(({ x, y }) => `M${x.toFixed(1)} ${(y - CORNER).toFixed(1)}l50 28.9v57.7l-50 28.9l-50-28.9v-57.7Z`)
        .join(''),
      outline: `${pathOf(edges.outline)}Z`,
      first: join(edges.first),
      second: join(edges.second),
      brass: join(edges.brass),
      box: `-56 ${(-CORNER - 6).toFixed(0)} ${width + 112} ${(height + 116).toFixed(0)}`,
    };
    drawings.set(size, drawing);
  }
  return drawing;
}

interface FaceProps {
  readonly view: HexView;
  readonly player?: Side;
  /** A cell about to be played, shown with lines that a finger does not cover. */
  readonly aim?: number | null;
  /** Shows where the stone that may be swapped would go. */
  readonly offer?: boolean;
  readonly lastMove?: HexMove | null;
  readonly flipped?: boolean;
  readonly animate?: boolean;
}

function Face({ view, player = 0, aim = null, offer = false, lastMove = null, flipped = false, animate = false }: FaceProps) {
  const slab = useId();
  const { size, cells, winning } = view;
  const { layout } = gridOf(size);
  const drawing = drawingOf(size);
  const at = (cell: number) => placeOf(layout, cell, flipped);
  const from = lastMove?.type === 'swap' ? at(lastMove.from) : null;
  const stone = offer ? cells.findIndex((owner) => owner !== 0) : -1;
  // On the long diagonal the stone only turns over, so there is no other cell to show.
  const lone = stone >= 0 && mirrorHexCell(stone, size) !== stone ? stone : -1;
  const aimsAtStone = aim !== null && cells[aim] !== 0;
  const ends = (a: number, b: number) => {
    const [p, q] = [at(a), at(b)];
    return { x1: p.x, y1: p.y, x2: q.x, y2: q.y };
  };
  return (
    <>
      <defs>
        <linearGradient id={slab} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" className="slab-light" />
          <stop offset="1" className="slab-dark" />
        </linearGradient>
      </defs>
      <path className="hex-rim" d={drawing.outline} transform="translate(0 7)" />
      <path className="hex-rim" d={drawing.outline} />
      <path className="hex-edge white" d={drawing.first} />
      <path className="hex-edge black" d={drawing.second} />
      <path className="hex-brass" d={drawing.brass} />
      <path className="hex-cells" d={drawing.cells} fill={`url(#${slab})`} />
      <g className="coordinates small outside">
        {Array.from({ length: size }, (_, i) => {
          const [column, row] = [at(flipped ? (size - 1) * size + i : i), at(flipped ? i * size + size - 1 : i * size)];
          return (
            <g key={i}>
              <text x={column.x - HALF} y={column.y - 74}>
                {String.fromCharCode(97 + i)}
              </text>
              <text x={row.x - 92} y={row.y + 24}>
                {i + 1}
              </text>
            </g>
          );
        })}
      </g>
      {aim !== null && !aimsAtStone && (
        <g className="crosshair">
          <line {...ends(aim - (aim % size), aim - (aim % size) + size - 1)} />
          <line {...ends(aim % size, (size - 1) * size + (aim % size))} />
        </g>
      )}
      {lone >= 0 && (
        <line className="offer" {...ends(lone, mirrorHexCell(lone, size))} />
      )}
      {winning.flatMap((cell) =>
        neighbours(cell, size)
          .filter((next) => next > cell && winning.includes(next))
          .map((next) => <line key={`${cell}-${next}`} className="chain" {...ends(cell, next)} />),
      )}
      {cells.map((owner, cell) => {
        if (owner === 0) return null;
        const { x, y } = at(cell);
        const latest = cell === lastMove?.to;
        const style = latest && from ? ({ '--dx': `${from.x - x}px`, '--dy': `${from.y - y}px` } as CSSProperties) : undefined;
        return (
          <g key={`${cell}-${owner}`} transform={`translate(${x} ${y})`}>
            <g className={animate && latest ? (from ? 'slides' : 'drops') : ''} style={style}>
              <g transform={MAN}>
                <Man side={(owner - 1) as Side} />
              </g>
              {(latest || winning.includes(cell)) && <circle className="latest-stone" r="38" />}
            </g>
          </g>
        );
      })}
      {lone >= 0 && (
        <g className="ghost faint" transform={`translate(${at(mirrorHexCell(lone, size)).x} ${at(mirrorHexCell(lone, size)).y})`}>
          <g transform={MAN}>
            <Man side={player} />
          </g>
        </g>
      )}
      {aim !== null && (
        <g className="ghost" transform={`translate(${at(aim).x} ${at(aim).y})`}>
          {!aimsAtStone && (
            <g transform={MAN}>
              <Man side={player} />
            </g>
          )}
          <circle className="latest-stone" r="42" />
        </g>
      )}
    </>
  );
}

/** A still picture of a position. */
export function Diagram({ view }: { view: HexView }) {
  return (
    <svg className="board diagram" viewBox={drawingOf(view.size).box} aria-hidden="true">
      <Face view={view} player={1} offer={view.canSwap} />
    </svg>
  );
}

export function Board(props: BoardProps<HexView, HexMove>) {
  const { view, player, selected, targets, showHints, lastMove, flipped, reducedMotion } = props;
  const { t } = useGame();
  const { size, cells, winning } = view;
  const { layout, names } = gridOf(size);
  const last = size - 1;
  const offered = (cell: number) => cells[cell] !== 0 && targets.has(cell);
  return (
    <FlatBoard
      {...props}
      layout={layout}
      names={names}
      viewBox={drawingOf(size).box}
      entry={lastMove?.to ?? Math.floor(cells.length / 2)}
      area={CELL}
      fine
      describe={(cell) => {
        const [c, r] = [cell % size, Math.floor(cell / size)];
        return [
          t(['board.empty', 'board.first', 'board.second'][cells[cell] ?? 0] as string),
          (r === 0 || r === last) && t('board.edge.first'),
          (c === 0 || c === last) && t('board.edge.second'),
          winning.includes(cell) && t('board.chain'),
          offered(cell) && t('board.swap'),
        ]
          .filter(Boolean)
          .join(', ');
      }}
      preview={(cell) =>
        offered(cell) ? null : (
          <g className="ghost-stone">
            <g transform={MAN}>
              <Man side={player} />
            </g>
          </g>
        )
      }
    >
      {(touched) => (
        <Face
          view={view}
          player={player}
          aim={targets.size > 0 ? (touched ?? selected) : null}
          offer={showHints && targets.size > 0 && view.canSwap}
          lastMove={lastMove}
          flipped={flipped}
          animate={!reducedMotion}
        />
      )}
    </FlatBoard>
  );
}

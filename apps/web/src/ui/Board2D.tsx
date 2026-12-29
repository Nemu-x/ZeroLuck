import { MORRIS_MILLS, type MorrisBoardProps, type MorrisView, type Side } from '@zeroluck/engine';
import { type CSSProperties, type KeyboardEvent, useId, useRef, useState } from 'react';
import { useT } from '../app/i18n';
import { neighbour, POINT_NAMES, readingOrder, spotOf } from '../morris/geometry';

const UNIT = 100;
const at = (point: number, flipped: boolean) => {
  const { x, y } = spotOf(point, flipped);
  return { x: 50 + x * UNIT, y: 50 + y * UNIT };
};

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
  readonly view: MorrisView;
  readonly player: Side;
  readonly selected: number | null;
  readonly lastMove: MorrisBoardProps['lastMove'];
  readonly closedMill: readonly number[];
  readonly winner: Side | null;
  readonly flipped: boolean;
  readonly animate: boolean;
}

/** Slab, lines and pieces: everything that is only looked at. */
function Face(props: FaceProps) {
  const { view, player, selected, lastMove, closedMill, winner, flipped, animate } = props;
  const slab = useId();
  const mills = MORRIS_MILLS.filter((mill) => mill.every((p) => closedMill.includes(p)));
  const from = lastMove?.type === 'slide' ? at(lastMove.from, flipped) : null;
  const landed = lastMove && lastMove.type !== 'capture' ? lastMove.to : null;
  return (
    <g aria-hidden="true">
      <defs>
        <linearGradient id={slab} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" className="slab-light" />
          <stop offset="1" className="slab-dark" />
        </linearGradient>
      </defs>
      <rect className="slab-edge" x="-18" y="-12" width="736" height="736" rx="42" />
      <rect className="slab" x="-18" y="-18" width="736" height="736" rx="42" fill={`url(#${slab})`} />
      {[
        ['groove', 0],
        ['inlay', 0],
      ].map(([name]) => (
        <g key={name} className={name as string}>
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
          <path d="M350 50V250M350 450V650M50 350H250M450 350H650" />
        </g>
      ))}
      {POINT_NAMES.map((name, p) => {
        const { x, y } = at(p, flipped);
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
          <line x1={from.x} y1={from.y} x2={at(landed, flipped).x} y2={at(landed, flipped).y} />
          <circle cx={from.x} cy={from.y} r="20" />
        </g>
      )}
      {mills.map((mill) => {
        const [a, b] = [at(mill[0], flipped), at(mill[2], flipped)];
        return <line key={mill.join()} className="mill" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
      })}
      {view.points.map((owner, p) => {
        if (owner === 0) return null;
        const { x, y } = at(p, flipped);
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
          transform={`translate(${at(lastMove.at, flipped).x} ${at(lastMove.at, flipped).y})`}
        >
          <g className="taken">
            <PieceShape side={player} />
          </g>
        </g>
      )}
    </g>
  );
}

const VIEW_BOX = '-20 -20 740 746';

/** A still picture of a position. */
export function Diagram({ view, closedMill = [] }: { view: MorrisView; closedMill?: readonly number[] }) {
  return (
    <svg className="board diagram" viewBox={VIEW_BOX} aria-hidden="true">
      <Face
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

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function Board2D(props: MorrisBoardProps) {
  const { view, player, selected, targets, showHints, flipped, onPoint } = props;
  const t = useT();
  const root = useRef<SVGSVGElement>(null);
  const [entry, setEntry] = useState<number | null>(null);
  const order = readingOrder(flipped);
  const tabStop = entry ?? order[0];

  const onKeyDown = (event: KeyboardEvent, point: number) => {
    const arrow = ARROWS[event.key];
    if (arrow) {
      event.preventDefault();
      const next = neighbour(point, arrow[0], arrow[1], flipped);
      root.current?.querySelector<SVGGElement>(`[data-point="${next}"]`)?.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) onPoint(point);
    }
  };

  const describe = (point: number) => {
    const owner = view.points[point];
    const parts = [
      POINT_NAMES[point],
      t(owner === 0 ? 'board.empty' : owner === 1 ? 'board.first' : 'board.second'),
      point === selected && t('board.selected'),
      showHints && targets.has(point) && t('board.available'),
    ];
    return parts.filter(Boolean).join(', ');
  };

  return (
    <svg ref={root} className="board" viewBox={VIEW_BOX} role="group" aria-label={t('board.label')}>
      <Face
        view={view}
        player={player}
        selected={selected}
        lastMove={props.lastMove}
        closedMill={props.closedMill}
        winner={props.winner}
        flipped={flipped}
        animate={!props.reducedMotion}
      />
      {order.map((point) => {
        const { x, y } = at(point, flipped);
        const target = targets.has(point);
        const mark = !target || !showHints ? null : view.capturing ? 'prey' : view.points[point] ? 'mover' : 'free';
        return (
          <g
            key={point}
            className={target ? 'point target' : 'point'}
            transform={`translate(${x} ${y})`}
            role="button"
            tabIndex={point === tabStop ? 0 : -1}
            data-point={point}
            aria-label={describe(point)}
            aria-pressed={point === selected}
            onClick={() => onPoint(point)}
            onFocus={() => setEntry(point)}
            onKeyDown={(event) => onKeyDown(event, point)}
          >
            <rect x="-50" y="-50" width="100" height="100" fill="transparent" />
            {mark === 'free' && <circle className="mark-free" r="13" />}
            {mark === 'mover' && <circle className="mark-mover" r="41" />}
            {mark === 'prey' && (
              <path className="mark-prey" d="M-44-24V-44H-24M24-44H44V-24M44 24V44H24M-24 44H-44V24" />
            )}
            <circle className="focus-ring" r="47" />
          </g>
        );
      })}
    </svg>
  );
}

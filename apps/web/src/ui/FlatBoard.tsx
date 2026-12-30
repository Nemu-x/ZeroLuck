import type { BoardProps } from '@zeroluck/engine';
import { type KeyboardEvent, type PointerEvent, type ReactNode, useRef, useState } from 'react';
import { useT } from '../app/i18n';
import type { Layout } from '../play/layout';

/** Every flat board draws its grid with this distance between points. */
export const UNIT = 100;
export const HALF = UNIT / 2;

export interface Place {
  readonly x: number;
  readonly y: number;
}
/** Where a point is on the drawing. */
export function placeOf(layout: Layout, point: number, flipped: boolean): Place {
  const { x, y } = layout.spot(point, flipped);
  return { x: HALF + x * UNIT, y: HALF + y * UNIT };
}

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const SQUARE = `M${-HALF} ${-HALF}H${HALF}V${HALF}H${-HALF}Z`;

type Common = Pick<BoardProps<unknown, unknown>, 'selected' | 'targets' | 'showHints' | 'flipped' | 'onPoint'>;

export interface FlatBoardProps extends Common {
  readonly layout: Layout;
  readonly names: readonly string[];
  readonly viewBox: string;
  /** What stands on a point, in words. */
  readonly describe: (point: number) => string;
  /** The hint on a point that can be pressed now. */
  readonly mark?: (point: number) => ReactNode;
  /** What a press would do, shown under the mouse on a point that can be pressed. */
  readonly preview?: (point: number) => ReactNode;
  /** Outline of the area that belongs to a point. A square if omitted. */
  readonly area?: string;
  /** The point the keyboard enters the board at. The first one if omitted. */
  readonly entry?: number;
  /**
   * For boards whose points are smaller than a finger. The point under the finger
   * is shown while it moves, and is pressed when it lifts.
   */
  readonly fine?: boolean;
  /** Everything that is only looked at. `touched` is the point under the finger. */
  readonly children: (touched: number | null) => ReactNode;
}

/** The part all flat boards share: pressing, walking with the arrow keys and speaking. */
export function FlatBoard(props: FlatBoardProps) {
  const { layout, names, selected, targets, showHints, flipped, fine = false, onPoint } = props;
  const t = useT();
  const root = useRef<SVGSVGElement>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const [touched, setTouched] = useState<number | null>(null);
  /** A finger has just pressed a point by lifting, so the click that follows is not another press. */
  const lifted = useRef(false);
  const order = layout.readingOrder(flipped);
  const tabStop = focused ?? props.entry ?? order[0];

  const onKeyDown = (event: KeyboardEvent, point: number) => {
    const arrow = ARROWS[event.key];
    if (arrow) {
      event.preventDefault();
      const next = layout.neighbour(point, arrow[0], arrow[1], flipped);
      root.current?.querySelector<SVGGElement>(`[data-point="${next}"]`)?.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) onPoint(point);
    }
  };

  const under = (event: PointerEvent): number | null => {
    const matrix = root.current?.getScreenCTM()?.inverse();
    if (!matrix) return null;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    return layout.nearest((x - HALF) / UNIT, (y - HALF) / UNIT, flipped);
  };
  const follow = (event: PointerEvent) => {
    if (event.pointerType === 'touch' && event.isPrimary) setTouched(under(event));
  };

  const spoken = (point: number) =>
    [
      names[point],
      props.describe(point),
      point === selected && t('board.selected'),
      showHints && props.mark && targets.has(point) && t('board.available'),
    ]
      .filter(Boolean)
      .join(', ');

  return (
    <svg
      ref={root}
      className={fine ? 'board fine' : 'board'}
      viewBox={props.viewBox}
      role="group"
      aria-label={t('board.label')}
      onClick={(event) => {
        if (!lifted.current && !(event.target as Element).closest('.point')) onPoint(null);
        lifted.current = false;
      }}
      {...(fine && {
        onPointerDown: (event: PointerEvent) => {
          lifted.current = false;
          follow(event);
        },
        onPointerMove: (event: PointerEvent) => touched !== null && follow(event),
        onPointerUp: () => {
          if (touched === null) return;
          setTouched(null);
          lifted.current = true;
          onPoint(touched);
        },
        onPointerCancel: () => setTouched(null),
      })}
    >
      <g aria-hidden="true">{props.children(touched)}</g>
      {order.map((point) => {
        const { x, y } = placeOf(layout, point, flipped);
        const target = targets.has(point);
        return (
          <g
            key={point}
            className={target ? 'point target' : 'point'}
            transform={`translate(${x} ${y})`}
            role="button"
            tabIndex={point === tabStop ? 0 : -1}
            data-point={point}
            aria-label={spoken(point)}
            aria-pressed={point === selected}
            onClick={() => {
              if (!lifted.current) onPoint(point);
            }}
            onFocus={() => setFocused(point)}
            onKeyDown={(event) => onKeyDown(event, point)}
          >
            <path d={props.area ?? SQUARE} fill="transparent" />
            {target && showHints && props.mark?.(point)}
            {target && props.preview?.(point)}
            <circle className="focus-ring" r="47" />
          </g>
        );
      })}
    </svg>
  );
}

export const FreeMark = () => <circle className="mark-free" r="13" />;
export const MoverMark = () => <circle className="mark-mover" r="41" />;
export const PreyMark = () => (
  <path className="mark-prey" d="M-44-24V-44H-24M24-44H44V-24M44 24V44H24M-24 44H-44V24" />
);

/** The stone slab under every flat board, for a grid of `width` by `height` steps. */
export function Slab({ id, width, height }: { id: string; width: number; height: number }) {
  const size = { width: width * UNIT + 136, height: height * UNIT + 136, rx: 42 };
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" className="slab-light" />
          <stop offset="1" className="slab-dark" />
        </linearGradient>
      </defs>
      <rect className="slab-edge" x="-18" y="-12" {...size} />
      <rect className="slab" x="-18" y="-18" {...size} fill={`url(#${id})`} />
    </>
  );
}

export const boxOf = (width: number, height: number) =>
  `-20 -20 ${width * UNIT + 140} ${height * UNIT + 146}`;

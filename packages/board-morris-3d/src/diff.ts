import type { MorrisMove, MorrisView, Side } from '@zeroluck/engine';

export type Spot =
  | { readonly on: 'board'; readonly point: number }
  | { readonly on: 'tray'; readonly index: number };

export interface Piece {
  readonly id: number;
  readonly side: Side;
  readonly spot: Spot;
}

/** `none`: nothing moved. `snap`: rebuild without animation. Otherwise animate this move. */
export type Change = MorrisMove | 'none' | 'snap';

/**
 * Names the single move that turns `prev` into `next`, or `snap`. A move only
 * counts when `lastMove` confirms it, so stepping back in time is not mistaken
 * for a slide in the opposite direction.
 */
export function diffViews(prev: MorrisView, next: MorrisView, lastMove: MorrisMove | null): Change {
  const changed: number[] = [];
  for (let p = 0; p < next.points.length; p++) {
    if (prev.points[p] !== next.points[p]) changed.push(p);
  }
  const spent = [0, 1].map((s) => (prev.reserve[s] ?? 0) - (next.reserve[s] ?? 0));
  const reserveSame = spent[0] === 0 && spent[1] === 0;
  if (changed.length === 0 && reserveSame) return 'none';
  if (!lastMove) return 'snap';

  const only = (...points: number[]) =>
    changed.length === points.length && points.every((p) => changed.includes(p));
  const was = (p: number) => prev.points[p];
  const is = (p: number) => next.points[p];

  switch (lastMove.type) {
    case 'place': {
      const side = is(lastMove.to);
      const paid = side === 1 ? [1, 0] : [0, 1];
      const ok =
        only(lastMove.to) &&
        was(lastMove.to) === 0 &&
        spent[0] === paid[0] &&
        spent[1] === paid[1];
      return ok ? lastMove : 'snap';
    }
    case 'slide': {
      const ok =
        reserveSame &&
        only(lastMove.from, lastMove.to) &&
        was(lastMove.to) === 0 &&
        is(lastMove.from) === 0 &&
        was(lastMove.from) === is(lastMove.to);
      return ok ? lastMove : 'snap';
    }
    case 'capture':
      return reserveSame && only(lastMove.at) && is(lastMove.at) === 0 ? lastMove : 'snap';
  }
}

/** Lays out every piece from scratch. `firstId` keeps ids unique across rebuilds. */
export function layPieces(view: MorrisView, firstId = 0): Piece[] {
  const pieces: Piece[] = [];
  let id = firstId;
  view.points.forEach((v, point) => {
    if (v) pieces.push({ id: id++, side: v === 1 ? 0 : 1, spot: { on: 'board', point } });
  });
  for (const side of [0, 1] as const) {
    for (let index = 0; index < view.reserve[side]; index++) {
      pieces.push({ id: id++, side, spot: { on: 'tray', index } });
    }
  }
  return pieces;
}

/** Carries piece identity through one change, so a renderer knows what travels where. */
export function movePieces(
  pieces: readonly Piece[],
  next: MorrisView,
  change: Change,
): readonly Piece[] {
  if (change === 'none') return pieces;
  if (change === 'snap') {
    return layPieces(next, Math.max(-1, ...pieces.map((p) => p.id)) + 1);
  }
  const at = (p: Piece, point: number) => p.spot.on === 'board' && p.spot.point === point;
  switch (change.type) {
    case 'place': {
      const side = next.points[change.to] === 1 ? 0 : 1;
      const index = next.reserve[side];
      return pieces.map((p) =>
        p.side === side && p.spot.on === 'tray' && p.spot.index === index
          ? { ...p, spot: { on: 'board', point: change.to } }
          : p,
      );
    }
    case 'slide':
      return pieces.map((p) =>
        at(p, change.from) ? { ...p, spot: { on: 'board', point: change.to } } : p,
      );
    case 'capture':
      return pieces.filter((p) => !at(p, change.at));
  }
}

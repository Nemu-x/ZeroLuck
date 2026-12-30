import type { BaghChalMove, BaghChalView, Side } from '@zeroluck/engine';

export type Spot =
  | { readonly on: 'board'; readonly point: number }
  /** A goat that has not entered yet. */
  | { readonly on: 'herd'; readonly index: number }
  /** A goat the tigers have taken. */
  | { readonly on: 'prey'; readonly index: number };

export interface Piece {
  readonly id: number;
  /** Goats are the first player, tigers the second. */
  readonly side: Side;
  readonly spot: Spot;
}

/** `none`: nothing moved. `snap`: rebuild without animation. Otherwise animate this move. */
export type Change = BaghChalMove | 'none' | 'snap';

/**
 * Names the single move that turns `prev` into `next`, or `snap`. A move only
 * counts when `lastMove` confirms it, so stepping back in time is not mistaken
 * for a step in the opposite direction.
 */
export function diffViews(
  prev: BaghChalView,
  next: BaghChalView,
  lastMove: BaghChalMove | null,
): Change {
  const changed: number[] = [];
  for (let p = 0; p < next.points.length; p++) {
    if (prev.points[p] !== next.points[p]) changed.push(p);
  }
  const entered = prev.reserve - next.reserve;
  const taken = next.captured - prev.captured;
  if (changed.length === 0 && entered === 0 && taken === 0) return 'none';
  if (!lastMove) return 'snap';

  const only = (...points: number[]) =>
    changed.length === points.length && points.every((p) => changed.includes(p));
  const was = (p: number) => prev.points[p];
  const is = (p: number) => next.points[p];
  const { to } = lastMove;
  if (was(to) !== 0) return 'snap';

  switch (lastMove.type) {
    case 'place':
      return only(to) && is(to) === 1 && entered === 1 && taken === 0 ? lastMove : 'snap';
    case 'step': {
      const { from } = lastMove;
      const ok =
        only(from, to) && is(from) === 0 && was(from) === is(to) && entered === 0 && taken === 0;
      return ok ? lastMove : 'snap';
    }
    case 'jump': {
      const { from, over } = lastMove;
      const ok =
        only(from, to, over) &&
        was(from) === 2 &&
        is(to) === 2 &&
        was(over) === 1 &&
        is(over) === 0 &&
        is(from) === 0 &&
        entered === 0 &&
        taken === 1;
      return ok ? lastMove : 'snap';
    }
  }
}

/** Lays out every piece from scratch. `firstId` keeps ids unique across rebuilds. */
export function layPieces(view: BaghChalView, firstId = 0): Piece[] {
  const pieces: Piece[] = [];
  let id = firstId;
  view.points.forEach((v, point) => {
    if (v) pieces.push({ id: id++, side: v === 1 ? 0 : 1, spot: { on: 'board', point } });
  });
  for (let index = 0; index < view.reserve; index++) {
    pieces.push({ id: id++, side: 0, spot: { on: 'herd', index } });
  }
  for (let index = 0; index < view.captured; index++) {
    pieces.push({ id: id++, side: 0, spot: { on: 'prey', index } });
  }
  return pieces;
}

/** Carries piece identity through one change, so a renderer knows what travels where. */
export function movePieces(
  pieces: readonly Piece[],
  next: BaghChalView,
  change: Change,
): readonly Piece[] {
  if (change === 'none') return pieces;
  if (change === 'snap') {
    return layPieces(next, Math.max(-1, ...pieces.map((p) => p.id)) + 1);
  }
  const put = (piece: Piece, spot: Spot): Piece => ({ ...piece, spot });
  return pieces.map((p) => {
    const at = p.spot.on === 'board' ? p.spot.point : null;
    if (change.type === 'place') {
      const leaves = p.spot.on === 'herd' && p.spot.index === next.reserve;
      return leaves ? put(p, { on: 'board', point: change.to }) : p;
    }
    if (at === change.from) return put(p, { on: 'board', point: change.to });
    if (change.type === 'jump' && at === change.over) {
      return put(p, { on: 'prey', index: next.captured - 1 });
    }
    return p;
  });
}

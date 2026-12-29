import type { Position } from './timeline';

export type Phase = 'place' | 'move' | 'fly' | 'capture';

export function phaseOf({ view, player }: Position, flying: boolean): Phase {
  if (view.capturing) return 'capture';
  if ((view.reserve[player] ?? 0) > 0) return 'place';
  const pieces = view.points.filter((p) => p === player + 1).length;
  return flying && pieces === 3 ? 'fly' : 'move';
}

/** Points worth pressing: destinations, pieces that can move, or pieces to capture. */
export function targetsOf(position: Position, selected: number | null): ReadonlySet<number> {
  const targets = new Set<number>();
  for (const { move } of position.options) {
    if (move.type === 'place') targets.add(move.to);
    else if (move.type === 'capture') targets.add(move.at);
    else if (selected === null) targets.add(move.from);
    else if (move.from === selected) targets.add(move.to);
  }
  return targets;
}

export type Notice = 'occupied' | 'protected' | 'stuck' | 'unreachable' | 'not-yours';

export type Tap =
  | { readonly type: 'play'; readonly code: number }
  | { readonly type: 'select'; readonly point: number | null }
  | { readonly type: 'refuse'; readonly why: Notice };

/** Turns a press on a point into a move, a selection or a reason why not. */
export function tap(position: Position, selected: number | null, point: number): Tap {
  const { options, view, player } = position;
  const owner = view.points[point];
  const hit = options.find(({ move }) => {
    if (move.type === 'place') return move.to === point;
    if (move.type === 'capture') return move.at === point;
    return move.from === selected && move.to === point;
  });
  if (hit) return { type: 'play', code: hit.code };
  if (view.capturing) {
    return { type: 'refuse', why: owner === 2 - player ? 'protected' : 'not-yours' };
  }
  if ((view.reserve[player] ?? 0) > 0) return { type: 'refuse', why: 'occupied' };
  if (point === selected) return { type: 'select', point: null };
  if (owner === player + 1) {
    const free = options.some(({ move }) => move.type === 'slide' && move.from === point);
    return free ? { type: 'select', point } : { type: 'refuse', why: 'stuck' };
  }
  return { type: 'refuse', why: owner === 0 && selected !== null ? 'unreachable' : 'not-yours' };
}

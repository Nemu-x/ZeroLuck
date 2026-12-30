import type { FanoronaMove, FanoronaView } from '@zeroluck/engine';
import { stepBetween } from './layout';

/** A move with a piece in it, as opposed to `end`. */
export type Step = Exclude<FanoronaMove, { type: 'end' }>;

/** `none`: no piece changed. `snap`: rebuild without animation. Otherwise animate this step. */
export type Change = Step | 'none' | 'snap';

/** Names the single step that turns `prev` into `next`, if `lastMove` confirms it. */
export function diffViews(
  prev: FanoronaView,
  next: FanoronaView,
  lastMove: FanoronaMove | null,
): Change {
  const changed = next.points.flatMap((v, p) => (v === prev.points[p] ? [] : [p]));
  if (changed.length === 0) return 'none';
  if (!lastMove || lastMove.type === 'end') return 'snap';
  const { from, to } = lastMove;
  const captured = lastMove.type === 'capture' ? lastMove.captured : [];
  const mover = prev.points[from];
  const expected = new Set([from, to, ...captured]);
  const ok =
    changed.length === expected.size &&
    changed.every((p) => expected.has(p)) &&
    !!mover &&
    prev.points[to] === 0 &&
    next.points[from] === 0 &&
    next.points[to] === mover &&
    captured.every((p) => next.points[p] === 0 && prev.points[p] !== mover);
  return ok ? lastMove : 'snap';
}

const far = (a: number, b: number) =>
  Math.max(Math.abs((a % 9) - (b % 9)), Math.abs(Math.floor(a / 9) - Math.floor(b / 9)));

/** A captured line in order, nearest to the piece that took it first. */
export const inOrder = (captured: readonly number[], from: number) =>
  [...captured].sort((a, b) => far(a, from) - far(b, from));

const sameSet = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((p) => b.includes(p));

/**
 * The order in which the moving piece used its points. The view gives a set, so
 * the way is `known` from watching the turn, or worked out: it follows lines, ends
 * at the piece with the last step, and never goes the same way twice in a row.
 * Null when several ways fit, because a guess would show something that may not
 * have happened.
 */
export function pathOf(
  { moving, visited }: FanoronaView,
  last: Step | null,
  known: readonly number[],
): number[] | null {
  if (moving === null || visited.length === 0) return [];
  if (sameSet(known, visited) && known.at(-1) === moving) return [...known];
  const ways: number[][] = [];
  // Backwards from the piece.
  const extend = (way: number[]) => {
    if (ways.length > 1) return;
    if (way.length === visited.length) {
      ways.push([...way].reverse());
      return;
    }
    const here = way.at(-1) as number;
    const after = way.at(-2);
    for (const p of visited) {
      if (way.includes(p)) continue;
      const step = stepBetween(p, here);
      if (!step) continue;
      if (after === undefined && last?.to === moving && last.from !== p) continue;
      if (after !== undefined && stepBetween(here, after)?.join() === step.join()) continue;
      extend([...way, p]);
    }
  };
  extend([moving]);
  return ways.length === 1 ? (ways[0] as number[]) : null;
}

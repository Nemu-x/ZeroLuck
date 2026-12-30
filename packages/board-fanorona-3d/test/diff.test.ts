import type { FanoronaMove, FanoronaView } from '@zeroluck/engine';
import { expect, test } from 'vitest';
import game from '../demo/game.json';
import { diffViews, inOrder, pathOf, type Step } from '../src/diff';

interface Position {
  readonly points: string;
  readonly moving: number | null;
  readonly visited: readonly number[];
  readonly lastMove: FanoronaMove | null;
}

const viewOf = ({ points, moving, visited }: Position) =>
  ({ points: [...points].map(Number), moving, visited }) as unknown as FanoronaView;
const record = game.record as unknown as Position[];
const [withdrawn, approached] = game.either as unknown as [Position, Position];

test('every step of a whole game is recognised', () => {
  const seen = new Set<string>();
  record.slice(1).forEach((next, i) => {
    const change = diffViews(viewOf(record[i] as Position), viewOf(next), next.lastMove);
    if (next.lastMove?.type === 'end') expect(change).toBe('none');
    else expect(change).toBe(next.lastMove);
    seen.add(next.lastMove?.type ?? '');
  });
  expect([...seen].sort()).toEqual(['capture', 'end', 'step']);
});

test('approach and withdrawal of one step are told apart', () => {
  const before = viewOf(record[4] as Position);
  expect(diffViews(before, viewOf(approached), approached.lastMove)).toMatchObject({ by: 'approach' });
  expect(diffViews(before, viewOf(withdrawn), withdrawn.lastMove)).toMatchObject({ by: 'withdrawal' });
  expect(diffViews(before, viewOf(withdrawn), approached.lastMove)).toBe('snap');
});

test('jumps and undo snap', () => {
  const [a, b, c] = record as [Position, Position, Position];
  expect(diffViews(viewOf(a), viewOf(c), c.lastMove)).toBe('snap');
  expect(diffViews(viewOf(b), viewOf(a), null)).toBe('snap');
  expect(diffViews(viewOf(a), viewOf(a), null)).toBe('none');
});

test('captured men are ordered from the piece outwards', () => {
  expect(inOrder([27, 28, 29, 30, 31], 32)).toEqual([31, 30, 29, 28, 27]);
  expect(inOrder([4, 24, 14], 34)).toEqual([24, 14, 4]);
});

test('the way of a turn is worked out when only one fits', () => {
  // Plies 19 to 22: one turn of three captures.
  const third = record[22] as Position;
  const way = pathOf(viewOf(third), third.lastMove as Step, []);
  expect(way).toHaveLength(third.visited.length);
  expect(way?.at(-1)).toBe(third.moving);
  expect(pathOf({ ...viewOf(third), moving: null, visited: [] }, null, [])).toEqual([]);
});

test('an ambiguous way is not guessed, unless it was watched', () => {
  // A square of four points: the piece went round it one way or the other.
  const view = { points: [], moving: 0, visited: [0, 1, 9, 10] } as unknown as FanoronaView;
  expect(pathOf(view, null, [])).toBeNull();
  expect(pathOf(view, null, [1, 10, 9, 0])).toEqual([1, 10, 9, 0]);
});

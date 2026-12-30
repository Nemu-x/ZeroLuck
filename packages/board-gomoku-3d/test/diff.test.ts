import type { GomokuView } from '@zeroluck/engine';
import { expect, test } from 'vitest';
import { diffViews, winningLines } from '../src/diff';

const view = (on: Record<number, 1 | 2>): GomokuView => ({
  cells: Array.from({ length: 225 }, (_, c) => on[c] ?? 0),
  winning: [],
});
const place = (to: number) => ({ type: 'place', to }) as const;

test('a stone confirmed by the last move is placed', () => {
  expect(diffViews(view({}), view({ 112: 1 }), place(112))).toEqual(place(112));
  expect(diffViews(view({ 112: 1 }), view({ 112: 1 }), place(112))).toBe('none');
});

test('everything else snaps', () => {
  const [none, one, two] = [view({}), view({ 112: 1 }), view({ 112: 1, 97: 2 })];
  expect(diffViews(two, one, place(112))).toBe('snap');
  expect(diffViews(one, none, null)).toBe('snap');
  expect(diffViews(one, none, place(112))).toBe('snap');
  expect(diffViews(none, two, place(97))).toBe('snap');
  expect(diffViews(none, one, place(97))).toBe('snap');
  expect(diffViews(one, view({ 112: 2 }), place(112))).toBe('snap');
});

test('winning lines are found in every direction', () => {
  expect(winningLines([])).toEqual([]);
  expect(winningLines([3, 4, 5, 6, 7])).toEqual([[3, 7]]);
  expect(winningLines([0, 16, 32, 48, 64])).toEqual([[0, 64]]);
  expect(winningLines([14, 28, 42, 56, 70])).toEqual([[14, 70]]);
  expect(winningLines([10, 25, 40, 55, 70, 85])).toEqual([[10, 85]]);
});

test('a line does not wrap round the edge, and one stone may finish two', () => {
  expect(winningLines([12, 13, 14, 15, 16])).toEqual([]);
  const cross = [110, 111, 112, 113, 114, 82, 97, 127, 142];
  expect(winningLines(cross)).toEqual([
    [110, 114],
    [82, 142],
  ]);
});

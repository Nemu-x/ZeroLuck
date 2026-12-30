import { expect, test } from 'vitest';
import { colourOf, diffViews, kindOf } from '../src/diff';
import type { RaumschachMove, RaumschachView } from '../src/types';

const view = (on: Record<number, number>): RaumschachView => ({
  cells: Array.from({ length: 125 }, (_, p) => on[p] ?? 0),
  check: null,
});
const move = (from: number, to: number, promotion: number | null = null): RaumschachMove => ({
  type: 'move',
  from,
  to,
  promotion,
  captured: 0,
});
const step = { from: 62, to: 93, takes: false, promotes: false };

test('a value names a colour and a kind', () => {
  expect([1, 7, 9, 15].map(colourOf)).toEqual([0, 0, 1, 1]);
  expect([1, 7, 9, 15].map(kindOf)).toEqual([1, 7, 1, 7]);
});

test('moves and captures are recognised', () => {
  expect(diffViews(view({ 62: 4 }), view({ 93: 4 }), move(62, 93))).toEqual(step);
  expect(diffViews(view({ 62: 4, 93: 9 }), view({ 93: 4 }), move(62, 93))).toEqual({ ...step, takes: true });
  expect(diffViews(view({ 62: 4 }), view({ 62: 4 }), move(9, 62))).toBe('none');
});

test('a pawn may become another piece, nothing else may', () => {
  const last = move(115, 120, 6);
  const found = { from: 115, to: 120, takes: false, promotes: true };
  expect(diffViews(view({ 115: 1 }), view({ 120: 6 }), last)).toEqual(found);
  expect(diffViews(view({ 115: 1, 120: 13 }), view({ 120: 6 }), last)).toEqual({ ...found, takes: true });
  expect(diffViews(view({ 115: 2 }), view({ 120: 6 }), last)).toBe('snap');
  expect(diffViews(view({ 115: 1 }), view({ 120: 14 }), last)).toBe('snap');
});

test('jumps snap', () => {
  const [a, b] = [view({ 62: 4, 93: 9 }), view({ 93: 4 })];
  // Undo, a missing move, the wrong move, two moves at once, a piece on its own side.
  expect(diffViews(b, a, move(93, 62))).toBe('snap');
  expect(diffViews(a, b, null)).toBe('snap');
  expect(diffViews(a, b, move(62, 94))).toBe('snap');
  expect(diffViews(view({ 62: 4, 1: 2 }), view({ 93: 4, 12: 2 }), move(62, 93))).toBe('snap');
  expect(diffViews(view({ 62: 4, 93: 1 }), b, move(62, 93))).toBe('snap');
});

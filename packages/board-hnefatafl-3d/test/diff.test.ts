import type { TaflMove, TaflView } from '@zeroluck/engine';
import { expect, test } from 'vitest';
import { diffViews } from '../src/diff';

const view = (on: Record<number, 1 | 2 | 3>): TaflView => ({
  squares: Array.from({ length: 121 }, (_, p) => on[p] ?? 0),
});
const move = (from: number, to: number, captured: number[] = []): TaflMove => ({
  type: 'move',
  from,
  to,
  captured,
});

test('a slide is recognised', () => {
  expect(diffViews(view({ 3: 1 }), view({ 47: 1 }), move(3, 47))).toEqual(move(3, 47));
  expect(diffViews(view({ 3: 1 }), view({ 3: 1 }), move(9, 3))).toBe('none');
});

test('several men taken at once leave from the nearest outwards', () => {
  const before = view({ 10: 1, 1: 2, 2: 2, 3: 2, 4: 2, 60: 3 });
  const after = view({ 5: 1, 60: 3 });
  expect(diffViews(before, after, move(10, 5, [1, 2, 3, 4]))).toEqual(move(10, 5, [4, 3, 2, 1]));
});

test('a taken king leaves the board whether or not the move lists him', () => {
  const before = view({ 3: 1, 48: 3 });
  const after = view({ 47: 1 });
  expect(diffViews(before, after, move(3, 47))).toEqual(move(3, 47, [48]));
  expect(diffViews(before, after, move(3, 47, [48]))).toEqual(move(3, 47, [48]));
});

test('jumps snap', () => {
  const [a, b] = [view({ 3: 1, 48: 2 }), view({ 47: 1 })];
  // Undo, a missing move, a man that vanished unannounced, one that did not vanish.
  expect(diffViews(b, a, null)).toBe('snap');
  expect(diffViews(b, a, move(47, 3))).toBe('snap');
  expect(diffViews(a, b, null)).toBe('snap');
  expect(diffViews(a, b, move(3, 47))).toBe('snap');
  expect(diffViews(a, view({ 47: 1, 48: 2 }), move(3, 47, [48]))).toBe('snap');
  // Two moves at once, the last of them named.
  expect(diffViews(view({ 3: 1, 60: 3 }), view({ 47: 1, 61: 3 }), move(60, 61))).toBe('snap');
});

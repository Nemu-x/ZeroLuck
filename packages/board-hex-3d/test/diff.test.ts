import type { HexMove, HexView } from '@zeroluck/engine';
import { expect, test } from 'vitest';
import { chainOf, diffViews } from '../src/diff';

const view = (on: Record<number, 1 | 2>, size = 7): HexView => ({
  size,
  cells: Array.from({ length: size * size }, (_, p) => on[p] ?? 0),
  winning: [],
  canSwap: false,
});
const place = (to: number): HexMove => ({ type: 'place', to });
const swap = (from: number, to: number): HexMove => ({ type: 'swap', from, to });

test('one new stone is a placement', () => {
  expect(diffViews(view({}), view({ 8: 1 }), place(8))).toEqual(place(8));
  expect(diffViews(view({ 8: 1 }), view({ 8: 1, 9: 2 }), place(9))).toEqual(place(9));
  expect(diffViews(view({ 8: 1 }), view({ 8: 1 }), place(8))).toBe('none');
});

test('a swap moves the stone and changes its owner, also on the mirror line', () => {
  expect(diffViews(view({ 8: 1 }), view({ 8: 2 }), swap(8, 8))).toEqual(swap(8, 8));
  expect(diffViews(view({ 1: 1 }), view({ 7: 2 }), swap(1, 7))).toEqual(swap(1, 7));
});

test('jumps snap', () => {
  expect(diffViews(view({ 8: 1 }), view({}), null)).toBe('snap');
  expect(diffViews(view({ 8: 1, 9: 2 }), view({ 8: 1 }), place(8))).toBe('snap');
  expect(diffViews(view({}), view({ 8: 1, 9: 2 }), place(9))).toBe('snap');
  // Undo of a swap, and a swap reached without the opening before it.
  expect(diffViews(view({ 7: 2 }), view({ 1: 1 }), place(1))).toBe('snap');
  expect(diffViews(view({}), view({ 7: 2 }), swap(1, 7))).toBe('snap');
  expect(diffViews(view({}), view({}, 9), null)).toBe('snap');
});

test('the winning chain is put in order and spurs are left out', () => {
  // Down the third column of 7x7, with a spur, given in no useful order.
  const down = [2, 9, 16, 23, 30, 37, 44];
  expect(chainOf([30, 2, 44, 17, 9, 37, 23, 16], 7, 0)).toEqual(down);
  const across = [21, 22, 23, 24, 25, 26, 27];
  expect(chainOf([...across].reverse(), 7, 1)).toEqual(across);
  expect(chainOf(across, 7, 0)).toEqual([]);
  expect(chainOf([], 7, 0)).toEqual([]);
});

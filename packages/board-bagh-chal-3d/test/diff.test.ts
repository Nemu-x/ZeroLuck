import type { BaghChalView } from '@zeroluck/engine';
import { expect, test } from 'vitest';
import { diffViews, layPieces, movePieces } from '../src/diff';

const view = (on: Record<number, 1 | 2>, reserve: number, captured = 0): BaghChalView => ({
  points: Array.from({ length: 25 }, (_, p) => on[p] ?? 0),
  reserve,
  captured,
  trapped: [],
});

const start = view({ 0: 2 }, 20);
const placed = view({ 0: 2, 6: 1 }, 19);
const place = { type: 'place', to: 6 } as const;
const taken = view({ 12: 2 }, 19, 1);
const jump = { type: 'jump', from: 0, to: 12, over: 6 } as const;

test('a placement takes the last goat of the herd', () => {
  expect(diffViews(start, placed, place)).toEqual(place);
  const before = layPieces(start);
  const last = before.find((p) => p.spot.on === 'herd' && p.spot.index === 19);
  const after = movePieces(before, placed, place);
  expect(after).toHaveLength(21);
  expect(after.find((p) => p.id === last?.id)?.spot).toEqual({ on: 'board', point: 6 });
});

test('a jump moves the tiger and carries the goat to the next free socket', () => {
  expect(diffViews(placed, taken, jump)).toEqual(jump);
  const before = layPieces(placed);
  const idAt = (point: number) =>
    before.find((p) => p.spot.on === 'board' && p.spot.point === point)?.id;
  const after = movePieces(before, taken, jump);
  expect(after.find((p) => p.id === idAt(0))?.spot).toEqual({ on: 'board', point: 12 });
  expect(after.find((p) => p.id === idAt(6))?.spot).toEqual({ on: 'prey', index: 0 });
  const second = view({ 0: 2, 6: 1 }, 10, 3);
  const moved = movePieces(layPieces(second), view({ 12: 2 }, 10, 4), jump);
  expect(moved.filter((p) => p.spot.on === 'prey').map((p) => p.spot)).toContainEqual({
    on: 'prey',
    index: 3,
  });
});

test('a step keeps the same piece', () => {
  const step = { type: 'step', from: 0, to: 1 } as const;
  const to = view({ 1: 2 }, 20);
  expect(diffViews(start, to, step)).toEqual(step);
  expect(movePieces(layPieces(start), to, step).map((p) => p.id)).toEqual(
    layPieces(start).map((p) => p.id),
  );
});

test('new props without a move are not a move', () => {
  expect(diffViews(placed, { ...placed, trapped: [0] }, place)).toBe('none');
});

test('jumps in time snap', () => {
  expect(diffViews(placed, start, null)).toBe('snap');
  expect(diffViews(placed, start, place)).toBe('snap');
  // Undo of a capture, with the older placement as last move.
  expect(diffViews(taken, placed, place)).toBe('snap');
  // Undo of a step looks like a step back.
  expect(diffViews(view({ 1: 2, 6: 1 }, 19), placed, place)).toBe('snap');
  // Several moves at once.
  expect(diffViews(start, taken, jump)).toBe('snap');
  // Counts that do not match the move.
  expect(diffViews(placed, view({ 12: 2 }, 19, 2), jump)).toBe('snap');
  expect(diffViews(start, view({ 0: 2, 6: 1 }, 18), place)).toBe('snap');
});

test('snapping rebuilds with fresh ids', () => {
  const before = layPieces(start);
  const after = movePieces(before, taken, 'snap');
  expect(after).toHaveLength(21);
  expect(after.some((p) => before.some((q) => q.id === p.id))).toBe(false);
});

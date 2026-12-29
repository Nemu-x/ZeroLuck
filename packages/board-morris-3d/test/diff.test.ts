import type { MorrisView } from '@zeroluck/engine';
import { expect, test } from 'vitest';
import { diffViews, layPieces, movePieces } from '../src/diff';

const view = (on: Record<number, 1 | 2>, reserve: [number, number]): MorrisView => ({
  points: Array.from({ length: 24 }, (_, p) => on[p] ?? 0),
  reserve,
  capturing: false,
});

const start = view({}, [9, 9]);
const placed = view({ 4: 1 }, [8, 9]);

test('a placement takes the top piece of the right tray', () => {
  const change = diffViews(start, placed, { type: 'place', to: 4 });
  expect(change).toEqual({ type: 'place', to: 4 });
  const before = layPieces(start);
  const after = movePieces(before, placed, change);
  const taken = before.find((p) => p.side === 0 && p.spot.on === 'tray' && p.spot.index === 8);
  expect(after).toHaveLength(18);
  expect(after.find((p) => p.id === taken?.id)?.spot).toEqual({ on: 'board', point: 4 });
});

test('a slide or flight keeps the same piece', () => {
  const from = view({ 0: 1, 9: 2 }, [0, 0]);
  const to = view({ 0: 1, 22: 2 }, [0, 0]);
  const change = diffViews(from, to, { type: 'slide', from: 9, to: 22 });
  const before = layPieces(from);
  const after = movePieces(before, to, change);
  expect(after.map((p) => p.id)).toEqual(before.map((p) => p.id));
  expect(after[1]?.spot).toEqual({ on: 'board', point: 22 });
});

test('a capture removes exactly one piece', () => {
  const from = view({ 0: 1, 9: 2 }, [3, 3]);
  const to = view({ 0: 1 }, [3, 3]);
  const change = diffViews(from, to, { type: 'capture', at: 9 });
  expect(change).toEqual({ type: 'capture', at: 9 });
  expect(movePieces(layPieces(from), to, change)).toHaveLength(7);
});

test('an unchanged position with new props is not a move', () => {
  expect(diffViews(placed, view({ 4: 1 }, [8, 9]), { type: 'place', to: 4 })).toBe('none');
});

test('jumps snap', () => {
  const place = { type: 'place', to: 4 } as const;
  const slid = view({ 5: 1 }, [8, 9]);
  // Undo of a placement, with whatever the previous last move was.
  expect(diffViews(placed, start, null)).toBe('snap');
  expect(diffViews(placed, start, { type: 'place', to: 7 })).toBe('snap');
  // Undo of a slide looks like a slide, but the last move is now the older placement.
  expect(diffViews(slid, placed, place)).toBe('snap');
  // Undo of a capture: a piece returns while the last move points at the mill.
  expect(diffViews(start, view({ 9: 2 }, [9, 9]), place)).toBe('snap');
  // Several moves at once.
  expect(diffViews(start, view({ 4: 1, 6: 2 }, [8, 8]), { type: 'place', to: 6 })).toBe('snap');
  // A last move that does not match the tray it should have come from.
  expect(diffViews(start, view({ 4: 1 }, [9, 8]), place)).toBe('snap');
});

test('snapping rebuilds the position with fresh ids', () => {
  const before = layPieces(start);
  const after = movePieces(before, placed, 'snap');
  expect(after).toHaveLength(18);
  expect(after.some((p) => before.some((q) => q.id === p.id))).toBe(false);
});

import { startDemo } from '@zeroluck/board-kit-3d/demo';
import type { BaghChalBoardProps, BaghChalView } from '@zeroluck/engine';
import { lazy } from 'react';
import { arrangementFor, framing, pointPosition } from '../src/layout';

const view = (
  tigers: readonly number[],
  goats: readonly number[],
  reserve: number,
  captured = 0,
  trapped: readonly number[] = [],
): BaghChalView => ({
  points: Array.from({ length: 25 }, (_, p) => (tigers.includes(p) ? 2 : goats.includes(p) ? 1 : 0)),
  reserve,
  captured,
  trapped,
});

const free = (v: BaghChalView) => v.points.flatMap((x, p) => (x ? [] : [p]));

const opening = view([0, 4, 20, 24], [], 20);
const first = view([0, 4, 20, 24], [2], 19);
const early = view([0, 4, 18, 24], [2, 1, 10, 5, 9, 14], 13, 1);
const late = view([6, 4, 18, 24], [1, 2, 5, 9, 11, 14, 19, 21, 22, 23], 7, 3);
const jumped = view([16, 4, 18, 24], [1, 2, 5, 9, 14, 19, 21, 22, 23], 7, 4);
const loose = view([0, 4, 18, 24], [1, 2, 5, 3, 9, 14, 8, 12, 10], 9, 2);
const shut = view([0, 4, 18, 24], [1, 2, 5, 3, 9, 14, 8, 12, 10, 6], 8, 2, [0, 4]);
const five = view([18, 16, 4, 24], [1, 2, 5, 9, 14, 19, 21, 22], 7, 5);
const four = view([18, 6, 4, 24], [1, 2, 5, 9, 11, 14, 19, 21, 22], 7, 4);
const netGoats = [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 19, 21, 22];
const almost = view([0, 4, 20, 24], netGoats, 1, 1, [0, 4]);
const netted = view([0, 4, 20, 24], [...netGoats, 16, 18], 0, 0, [0, 4, 20, 24]);
const beforeNet = view([0, 4, 20, 24], [...netGoats, 16], 1, 0, [0, 4, 20]);

startDemo<BaghChalBoardProps>({
  Board: lazy(() => import('../src/index')),
  shots: {
    opening: { view: opening, player: 0, targets: free(opening) },
    first: { view: first, player: 1, targets: [0, 4, 20, 24], lastMove: { type: 'place', to: 2 } },
    early: { view: early, player: 0, targets: free(early), lastMove: { type: 'jump', from: 20, to: 18, over: 19 } },
    late: { view: late, player: 1, targets: [6, 4, 18, 24], lastMove: { type: 'place', to: 11 } },
    selected: {
      view: late,
      player: 1,
      selected: 6,
      targets: [0, 7, 10, 16, 12, 4, 18, 24],
      lastMove: { type: 'place', to: 11 },
    },
    jumped: { view: jumped, player: 0, targets: free(jumped), lastMove: { type: 'jump', from: 6, to: 16, over: 11 } },
    loose: { view: loose, player: 0, targets: free(loose), lastMove: { type: 'step', from: 17, to: 18 } },
    shut: { view: shut, player: 1, targets: [18, 24], lastMove: { type: 'place', to: 6 } },
    four: { view: four, player: 1, selected: 6, targets: [16, 7], lastMove: { type: 'place', to: 11 } },
    tigers: { view: five, player: 0, winner: 1, lastMove: { type: 'jump', from: 6, to: 16, over: 11 } },
    every: { view: almost, player: 0, targets: Array.from({ length: 25 }, (_, p) => p) },
    net: { view: beforeNet, player: 0, targets: [18, 23], lastMove: { type: 'place', to: 16 } },
    goats: { view: netted, player: 1, winner: 0, lastMove: { type: 'place', to: 18 } },
    stepped: {
      view: view([6, 4, 17, 24], [1, 2, 5, 9, 11, 14, 19, 21, 22, 23], 7, 3),
      player: 0,
      lastMove: { type: 'step', from: 18, to: 17 },
    },
  },
  spots: (aspect, flipped) => ({
    at: Array.from({ length: 25 }, (_, p) => pointPosition(p, flipped)),
    framing: framing(arrangementFor(aspect)),
  }),
});

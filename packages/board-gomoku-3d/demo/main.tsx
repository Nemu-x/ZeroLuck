import { startDemo } from '@zeroluck/board-kit-3d/demo';
import type { GomokuBoardProps, GomokuView } from '@zeroluck/engine';
import { lazy } from 'react';
import { arrangementFor, cellPosition, framing } from '../src/layout';

/** Cells by name: `h8` is the centre. */
const cells = (names: string) =>
  names
    .split(' ')
    .filter(Boolean)
    .map((n) => n.charCodeAt(0) - 97 + (15 - Number(n.slice(1))) * 15);
const cell = (name: string) => cells(name)[0] as number;

const view = (first: string, second: string, winning = ''): GomokuView => {
  const [a, b] = [cells(first), cells(second)];
  return {
    cells: Array.from({ length: 225 }, (_, c) => (a.includes(c) ? 1 : b.includes(c) ? 2 : 0)),
    winning: cells(winning),
  };
};
const free = (v: GomokuView) => v.cells.flatMap((x, c) => (x ? [] : [c]));
const place = (name: string) => ({ type: 'place', to: cell(name) }) as const;

const [A, B] = [
  'h8 i9 g8 j8 g10 h11 f9 i7 k9 e8 l10 j11 h6',
  'h9 i8 g9 j10 h10 f8 i10 g7 j7 k8 h7 i6 k10',
];
const opening = view('', '');
const one = view('h8', '');
const early = view('h8 i9 g8', 'h9 i8 g9');
const middle = view(A, B);
const threat = view(`${A} g6`, B);
const beforeWin = view('h8 i9 g7 j10 h11 f9 i7 k9 e8 l10', 'h9 i8 g9 h10 f8 i10 j7 k8 h7 i6');
const won = view('h8 i9 g7 j10 k11 h11 f9 i7 k9 e8 l10', 'h9 i8 g9 h10 f8 i10 j7 k8 h7 i6', 'g7 h8 i9 j10 k11');
const wonShell = view(
  'i8 g9 h10 f8 i10 j7 k8 i6 c4 d11 m5',
  'h9 h8 h6 h5 h7 f9 i7 k9 e8 l10 j10',
  'h9 h8 h7 h6 h5',
);
const beforeShell = view(
  'i8 g9 h10 f8 i10 j7 k8 i6 c4 d11 m5',
  'h9 h8 h6 h5 f9 i7 k9 e8 l10 j10',
);
const full: GomokuView = {
  cells: Array.from({ length: 225 }, (_, c) => 1 + ((Math.floor((c % 15) / 2) + Math.floor(c / 15)) % 2)),
  winning: [],
};

startDemo<GomokuBoardProps>({
  Board: lazy(() => import('../src/index')),
  shots: {
    opening: { view: opening, player: 0, targets: free(opening) },
    one: { view: one, player: 1, targets: free(one), lastMove: place('h8') },
    early: { view: early, player: 0, targets: free(early), lastMove: place('g9') },
    middle: { view: middle, player: 0, targets: free(middle), lastMove: place('k10') },
    pinned: { view: middle, player: 0, selected: cell('g6'), targets: free(middle), lastMove: place('k10') },
    threat: { view: threat, player: 1, targets: free(threat), lastMove: place('g6') },
    before: { view: beforeWin, player: 0, targets: free(beforeWin), lastMove: place('i6') },
    won: { view: won, player: 1, winner: 0, lastMove: place('k11') },
    before2: { view: beforeShell, player: 1, targets: free(beforeShell), lastMove: place('m5') },
    won2: { view: wonShell, player: 0, winner: 1, lastMove: place('h7') },
    full: { view: full, player: 0 },
  },
  spots: (aspect, flipped) => ({
    at: Array.from({ length: 225 }, (_, c) => cellPosition(c, flipped)),
    framing: framing(arrangementFor(aspect)),
  }),
});

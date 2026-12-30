import { startDemo } from '@zeroluck/board-kit-3d/demo';
import type { MorrisBoardProps, MorrisMove, MorrisView } from '@zeroluck/engine';
import { lazy } from 'react';
import { arrangementFor, framing, pointPosition } from '../src/layout';
import game from './twelve.json';

type Shot = Pick<MorrisBoardProps, 'view' | 'player'> &
  Partial<Pick<MorrisBoardProps, 'selected' | 'lastMove' | 'closedMill' | 'winner'>> & {
    readonly targets?: readonly number[];
    /** Which of the two boards to mount. */
    readonly twelve?: boolean;
  };

const view = (
  first: readonly number[],
  second: readonly number[],
  reserve: [number, number],
  capturing = false,
): MorrisView => ({
  points: Array.from({ length: 24 }, (_, p) => (first.includes(p) ? 1 : second.includes(p) ? 2 : 0)),
  reserve,
  capturing,
});

const free = (v: MorrisView) => v.points.flatMap((x, p) => (x ? [] : [p]));

const opening = view([], [], [9, 9]);
const early = view([9, 4, 18], [13, 1, 20], [6, 6]);
const beforeMill = view([9, 8, 4, 18, 23, 21], [13, 1, 20, 15, 6], [3, 4]);
const mill = view([9, 8, 10, 4, 18, 23, 21], [13, 1, 20, 15, 6], [2, 4], true);
const taken = view([9, 8, 10, 4, 18, 23, 21], [13, 1, 20, 6], [2, 4]);
const slides = view([9, 8, 11, 4, 18, 23, 21, 2], [13, 1, 20, 6, 14, 5, 16], [0, 0]);
const slid = view([9, 8, 10, 4, 18, 23, 21, 2], [13, 1, 20, 6, 14, 5, 16], [0, 0], true);
const last = view([9, 8, 10, 4, 18, 23, 2], [13, 1, 20], [0, 0], true);
const won = view([9, 8, 10, 4, 18, 23, 2], [13, 1], [0, 0]);
const slide: MorrisMove = { type: 'slide', from: 11, to: 10 };

/** Hand-made positions. The demo shows the board, it does not play the game. */
const SHOTS: Record<string, Shot> = {
  opening: { view: opening, player: 0, targets: free(opening) },
  early: { view: early, player: 0, targets: free(early), lastMove: { type: 'place', to: 20 } },
  before: { view: beforeMill, player: 0, targets: free(beforeMill), lastMove: { type: 'place', to: 6 } },
  mill: {
    view: mill,
    player: 0,
    targets: [1, 6, 13, 15, 20],
    lastMove: { type: 'place', to: 10 },
    closedMill: [8, 9, 10],
  },
  taken: { view: taken, player: 1, targets: free(taken), lastMove: { type: 'capture', at: 15 } },
  choose: { view: slides, player: 0, targets: [2, 4, 8, 9, 11, 18, 21, 23], lastMove: { type: 'slide', from: 7, to: 6 } },
  selected: {
    view: slides,
    player: 0,
    selected: 11,
    targets: [2, 3, 4, 8, 9, 10, 12, 18, 19, 21, 23],
    lastMove: { type: 'slide', from: 7, to: 6 },
  },
  slid: { view: slid, player: 0, targets: [1, 5, 6, 13, 14, 16, 20], lastMove: slide, closedMill: [8, 9, 10] },
  last: { view: last, player: 0, targets: [1, 13, 20], lastMove: slide, closedMill: [8, 9, 10] },
  won: { view: won, player: 1, winner: 0, lastMove: { type: 'capture', at: 20 } },
};

/** A position of Twelve Men's Morris as `crates/morris` reported it while playing a random game. */
interface Position {
  readonly points: string;
  readonly reserve: readonly number[];
  readonly capturing: boolean;
  readonly player: number;
  readonly legal: readonly (readonly number[])[];
  readonly lastMove: unknown;
  readonly closedMill: readonly number[];
  readonly winner: number | null;
}

/** What the app would pass: pieces that can move, and the places the picked one can go to. */
function played(position: Position, selected: number | null = null): Shot {
  const { points, reserve, capturing, player, legal, lastMove, closedMill, winner } = position;
  const from = legal.map(([a]) => a as number);
  const to = legal.flatMap(([a, b]) => (b !== undefined && a === selected ? [b] : []));
  return {
    view: { points: [...points].map(Number), reserve, capturing } as unknown as MorrisView,
    player: player as MorrisBoardProps['player'],
    selected,
    targets: [...new Set([...from, ...to])],
    lastMove: lastMove as MorrisMove | null,
    closedMill,
    winner: winner as MorrisBoardProps['winner'],
    twelve: true,
  };
}

const at = (ply: number) => game.record[ply] as Position;

const TWELVE: Record<string, Shot> = {
  'twelve-start': played(at(0)),
  'twelve-before': played(at(21)),
  // Three mills through a1 at once.
  'twelve-triple': played(at(22)),
  'twelve-taken': played(at(23)),
  // From b2 to a1, along a diagonal.
  'twelve-selected': played(at(42), 14),
  'twelve-slid': played(at(43)),
  'twelve-choose': played(at(44)),
  'twelve-last': played(at(65)),
  'twelve-won': played(at(66)),
  'twelve-full': played(game.full as Position),
};

const Nine = lazy(() => import('../src/index'));
const Twelve = lazy(() => import('../src/twelve-mens-morris'));

startDemo<MorrisBoardProps & { readonly twelve?: boolean }>({
  Board: ({ twelve, ...props }) => (twelve ? <Twelve {...props} /> : <Nine {...props} />),
  shots: Object.fromEntries(
    Object.entries({ ...SHOTS, ...TWELVE }).map(([name, shot]) => [name, { closedMill: [], ...shot }]),
  ),
  spots: (aspect, flipped) => {
    const arrangement = arrangementFor(aspect);
    const at = Array.from({ length: 24 }, (_, p) => pointPosition(p, flipped));
    return { at, framing: framing(arrangement) };
  },
});

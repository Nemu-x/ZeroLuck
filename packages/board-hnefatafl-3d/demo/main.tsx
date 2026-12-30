import type { Theme } from '@zeroluck/board-kit-3d';
import { startDemo } from '@zeroluck/board-kit-3d/demo';
import type { TaflBoardProps, TaflMove, TaflView } from '@zeroluck/engine';
import { lazy } from 'react';
import { framing, SQUARES, squarePosition, toWorld } from '../src/layout';

type Shot = Pick<TaflBoardProps, 'view' | 'player'> &
  Partial<Pick<TaflBoardProps, 'selected' | 'lastMove' | 'winner'>> & {
    readonly targets?: readonly number[];
  };

const theme = (new URLSearchParams(location.search).get('theme') ?? 'dark') as Theme;

const LETTERS: Record<string, number> = { '.': 0, a: 1, d: 2, k: 3 };
/** Eleven rows from the eleventh rank down, as a printed diagram. */
const view = (...rows: readonly string[]): TaflView => ({
  squares: [...rows].reverse().flatMap((row) => [...row].map((c) => LETTERS[c] ?? 0)),
});
const sq = (name: string) => (Number(name.slice(1)) - 1) * 11 + name.charCodeAt(0) - 97;
const move = (from: string, to: string, ...captured: string[]): TaflMove => ({
  type: 'move',
  from: sq(from),
  to: sq(to),
  captured: captured.map(sq),
});
/** What the demo does to a position to get the next one. */
const after = ({ squares }: TaflView, { from, to, captured }: TaflMove): TaflView => ({
  squares: squares.map((v, p) =>
    p === to ? (squares[from] ?? 0) : p === from || captured.includes(p) ? 0 : v,
  ),
});
const men = (v: TaflView, side: number) =>
  v.squares.flatMap((x, p) => (x && (x === 1 ? 0 : 1) === side ? [p] : []));
/** Empty squares in straight lines, good enough to photograph. */
const reach = ({ squares }: TaflView, from: number) => {
  const royal = [0, 10, 60, 110, 120];
  const found: number[] = [];
  for (const step of [1, -1, 11, -11]) {
    for (let p = from + step; p >= 0 && p < SQUARES && !squares[p]; p += step) {
      if (Math.abs(step) === 1 && Math.floor(p / 11) !== Math.floor(from / 11)) break;
      if (!royal.includes(p) || (squares[from] === 3 && p !== 60)) found.push(p);
    }
  }
  return found;
};

const start = view(
  '...aaaaa...',
  '.....a.....',
  '...........',
  'a....d....a',
  'a...ddd...a',
  'aa.ddkdd.aa',
  'a...ddd...a',
  'a....d....a',
  '...........',
  '.....a.....',
  '...aaaaa...',
);
const first = move('d11', 'd8');
const early = after(start, first);
const middle = view(
  '..a..aa....',
  '.a...a...a.',
  '.......d...',
  'a.d......a.',
  'a...d.d...a',
  '.a.d...d.a.',
  'a...dkd....',
  '.....d..a.a',
  '..a.......a',
  '.a...a..a..',
  '....aa.....',
);
// The mover takes three at once: left, right and in front.
const before = view(
  '..a..aa....',
  '.a.......a.',
  '.......d...',
  'a..ad.da.a.',
  'a....d....a',
  '.a.d...d.a.',
  'a...dkd....',
  '........a.a',
  '..a.......a',
  '.a...a..a..',
  '....aa.....',
);
const triple = move('f11', 'f8', 'e8', 'g8', 'f7');
// A shieldwall: five men along the bottom edge go together.
const wall = view(
  '..a..aa....',
  '.a.......a.',
  '.......d...',
  'a........a.',
  'a....d....a',
  '.a.d.k.d...',
  'a....d.....',
  '..........a',
  '...........',
  '..aaaaa....',
  '.addddd...a',
);
const close = move('k1', 'h1', 'c1', 'd1', 'e1', 'f1', 'g1');
const escape = view(
  '....a......',
  '.a.......a.',
  '.......d...',
  'a.d......a.',
  'a.........a',
  '.a.d...d...',
  'a...d.d....',
  '.....d.....',
  '..a.......k',
  '.a...a..a..',
  '....aa.....',
);
const home = move('k3', 'k11');
const free = { squares: escape.squares.map((v, p) => (p === sq('k7') ? 0 : v)) };
const siege = view(
  '.....a.....',
  '.a.......a.',
  '...........',
  'a.d......a.',
  '....aka....',
  '.a.........',
  'a...d.d....',
  '...........',
  '..a........',
  '.a......a..',
  '....a......',
);
// Next to the empty throne three attackers are enough.
const seize = move('f11', 'f8', 'f7');

/** Hand-made positions. The demo shows the board, it does not play the game. */
const shots: Record<string, Shot> = {
  start: { view: start, player: 0, targets: men(start, 0) },
  early: { view: early, player: 1, targets: men(early, 1), lastMove: first },
  middle: { view: middle, player: 0, lastMove: move('g4', 'g5'), targets: men(middle, 0) },
  selected: {
    view: middle,
    player: 0,
    selected: sq('i4'),
    lastMove: move('g4', 'g5'),
    targets: [...reach(middle, sq('i4')), ...men(middle, 0)],
  },
  before: { view: before, player: 0, selected: sq('f11'), targets: [...reach(before, sq('f11')), ...men(before, 0)] },
  triple: { view: after(before, triple), player: 1, lastMove: triple },
  wall: { view: wall, player: 0, targets: men(wall, 0) },
  closed: { view: after(wall, close), player: 1, lastMove: close },
  king: { view: free, player: 1, selected: sq('k3'), targets: [...reach(free, sq('k3')), ...men(free, 1)] },
  escaped: { view: after(free, home), player: 0, winner: 1, lastMove: home },
  siege: { view: siege, player: 0, selected: sq('f11'), targets: reach(siege, sq('f11')) },
  seized: { view: after(siege, seize), player: 1, winner: 0, lastMove: seize },
  every: { view: middle, player: 0, targets: middle.squares.map((_, p) => p) },
};

const Board = lazy(() => import('../src/index'));

document.body.style.background = { dark: '#0c1119', oled: '#000', light: '#e9edf2' }[theme];

startDemo<TaflBoardProps>({
  Board: (props) => <Board {...props} theme={theme} />,
  shots,
  spots: (aspect, flipped) => ({
    at: Array.from({ length: SQUARES }, (_, p) => toWorld(squarePosition(p), flipped)),
    framing: framing(aspect),
  }),
});

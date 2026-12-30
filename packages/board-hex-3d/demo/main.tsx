import type { Theme } from '@zeroluck/board-kit-3d';
import { startDemo } from '@zeroluck/board-kit-3d/demo';
import type { HexBoardProps, HexMove, HexView } from '@zeroluck/engine';
import { lazy } from 'react';
import { cellPosition, framing, toWorld, turnFor } from '../src/layout';

type Shot = Pick<HexBoardProps, 'view' | 'player'> &
  Partial<Pick<HexBoardProps, 'selected' | 'lastMove' | 'winner'>> & {
    readonly targets?: readonly number[];
  };

const query = new URLSearchParams(location.search);
const N = Number(query.get('size') ?? 11);
const theme = (query.get('theme') ?? 'dark') as Theme;

const at = (c: number, r: number) => r * N + c;
const chance = (n: number) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;

interface Extra {
  readonly winning?: readonly number[];
  readonly canSwap?: boolean;
}
const view = (
  first: readonly number[],
  second: readonly number[],
  { winning = [], canSwap = false }: Extra = {},
): HexView => ({
  size: N,
  cells: Array.from({ length: N * N }, (_, p) => (first.includes(p) ? 1 : second.includes(p) ? 2 : 0)),
  winning,
  canSwap,
});
const free = (v: HexView) => v.cells.flatMap((x, p) => (x ? [] : [p]));

// A winding way from top to bottom for the first player, and noise around it.
const way: number[] = [];
{
  let c = Math.floor(N * 0.62);
  for (let r = 0; r < N; r++) {
    way.push(at(c, r));
    if (r % 3 === 1 && c > 1) way.push(at(--c, r));
    if (r < N - 1 && r % 4 !== 3 && c > 0) c--;
  }
}
const others = Array.from({ length: N * N }, (_, p) => p)
  .filter((p) => !way.includes(p))
  .sort((a, b) => chance(a) - chance(b));
const foes = others.slice(0, way.length + 5);
const friends = others.slice(way.length + 5, way.length + 10);
const hole = way[Math.floor(way.length / 2)] as number;
const rest = way.filter((p) => p !== hole);
// The same way mirrored belongs to the second player.
const across = way.map((p) => at(Math.floor(p / N), p % N));
const beyond = others.filter((p) => !across.includes(p)).slice(0, across.length);

const start = at(1, Math.floor(N * 0.6));
const mirrored = at(Math.floor(N * 0.6), 1);
const place = (to: number): HexMove => ({ type: 'place', to });

const empty = view([], []);
const opened = view([start], [], { canSwap: true });
const swapped = view([], [mirrored]);
const early = view([...rest.slice(3, 6), start], foes.slice(0, 4));
const late = view([...rest, ...friends], foes);
const won = view([...way, ...friends], foes, { winning: [...way].sort((a, b) => a - b) });
const lost = view(beyond, across, { winning: [...across].sort((a, b) => a - b) });
const full = view(others.filter((_, i) => i % 2 === 0), [...way, ...others.filter((_, i) => i % 2)]);

/** Hand-made positions. The demo shows the board, it does not play the game. */
const shots: Record<string, Shot> = {
  empty: { view: empty, player: 0, targets: free(empty) },
  opened: { view: opened, player: 1, targets: [...free(opened), start], lastMove: place(start) },
  swapped: {
    view: swapped,
    player: 0,
    targets: free(swapped),
    lastMove: { type: 'swap', from: start, to: mirrored },
  },
  early: { view: early, player: 0, targets: free(early), lastMove: place(foes[3] as number) },
  picked: { view: early, player: 0, selected: at(5, 1), targets: free(early), lastMove: place(foes[3] as number) },
  late: { view: late, player: 0, targets: free(late), lastMove: place(foes.at(-1) as number) },
  won: { view: won, player: 1, winner: 0, lastMove: place(hole) },
  lost: { view: lost, player: 0, winner: 1, lastMove: place(across[4] as number) },
  full: { view: full, player: 0, lastMove: place(way[2] as number) },
};

const Board = lazy(() => import('../src/index'));

document.body.style.background = { dark: '#0c1119', oled: '#000', light: '#e9edf2' }[theme];

startDemo<HexBoardProps>({
  Board: (props: HexBoardProps & { quality: 'low' | 'medium' | 'high' }) => (
    <Board {...props} theme={theme} />
  ),
  shots,
  spots: (aspect, flipped) => {
    const stand = { size: N, turn: turnFor(aspect, N), flipped };
    return {
      at: Array.from({ length: N * N }, (_, p) => toWorld(cellPosition(p, N), stand)),
      framing: framing(stand),
    };
  },
});

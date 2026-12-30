import { startDemo } from '@zeroluck/board-kit-3d/demo';
import type { Theme } from '@zeroluck/board-kit-3d';
import type { FanoronaBoardProps, FanoronaMove, Side } from '@zeroluck/engine';
import { lazy } from 'react';
import { framing, pointPosition, POINTS, toWorld, turnedFor } from '../src/layout';
import game from './game.json';

type Shot = Pick<FanoronaBoardProps, 'view' | 'player'> &
  Partial<Pick<FanoronaBoardProps, 'selected' | 'lastMove' | 'winner' | 'choice'>> & {
    readonly targets?: readonly number[];
  };

/** A position as `crates/fanorona` reported it while playing a random game. */
interface Position {
  readonly points: string;
  readonly player: number;
  readonly moving: number | null;
  readonly visited: readonly number[];
  readonly legal: readonly string[];
  readonly lastMove: unknown;
  readonly winner: number | null;
}

const theme = (new URLSearchParams(location.search).get('theme') ?? 'dark') as Theme;

const point = (name: string) => (Number(name[1]) - 1) * 9 + name.charCodeAt(0) - 97;
const steps = ({ legal }: Position) =>
  legal.filter((m) => m !== 'end').map((m) => [point(m.slice(0, 2)), point(m.slice(3, 5))] as const);

/** What the app would pass: pieces that can move, and the places the picked one can go to. */
function shot(position: Position, selected: number | null = null): Shot {
  const { points, player, moving, visited, lastMove, winner } = position;
  const pieces = steps(position).map(([from]) => from);
  const places = steps(position).flatMap(([from, to]) => (from === selected ? [to] : []));
  return {
    view: { points: [...points].map(Number), moving, visited },
    player: player as Side,
    selected,
    targets: [...new Set([...pieces, ...places])],
    lastMove: lastMove as FanoronaMove | null,
    winner: winner as Side | null,
    choice: null,
  };
}

const at = (ply: number) => game.record[ply] as Position;
const [withdrawn, approached] = game.either as unknown as [Position, Position];
// f4-g4 captures two men in front or five behind.
const groups = { to: point('g4'), approach: [34, 35], withdrawal: [27, 28, 29, 30, 31] };

/** Positions of one legal game, played by the rules engine. */
const shots: Record<string, Shot> = {
  start: shot(at(0)),
  first: shot(at(1)),
  early: shot(at(4)),
  picked: shot(at(4), point('f4')),
  choice: {
    ...shot(at(4), point('f4')),
    targets: [...groups.approach, ...groups.withdrawal],
    choice: groups,
  },
  // In the middle of a turn: g2-f2 captures one ivory man in front or two behind.
  ivory: {
    ...shot(at(21), 15),
    targets: [13, 16, 17],
    choice: { to: 14, approach: [13], withdrawal: [16, 17] },
  },
  approached: shot(approached, 33),
  withdrawn: shot(withdrawn, 33),
  turn0: shot(at(19)),
  turn1: shot(at(20), 24),
  turn2: shot(at(21), 15),
  turn3: shot(at(22), 14),
  turn4: shot(at(23)),
  watching: shot(at(22)),
  taking: shot(at(17), 18),
  ended: shot(at(18)),
  quiet: shot(at(26)),
  paika: shot(at(27)),
  last: shot(at(43), 10),
  won: shot(at(44)),
  every: { ...shot(at(6)), targets: Array.from({ length: POINTS }, (_, p) => p) },
};

const Board = lazy(() => import('../src/index'));

document.body.style.background = { dark: '#0c1119', oled: '#000', light: '#e9edf2' }[theme];

startDemo<FanoronaBoardProps>({
  Board: (props) => <Board {...props} theme={theme} />,
  shots,
  spots: (aspect, flipped) => {
    const turned = turnedFor(aspect);
    return {
      at: Array.from({ length: POINTS }, (_, p) => toWorld(pointPosition(p), { turned, flipped })),
      framing: framing(turned),
    };
  },
});

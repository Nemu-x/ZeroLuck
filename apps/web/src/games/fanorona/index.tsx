import { lazy } from 'react';
import {
  decodeFanoronaMove,
  fanoronaGroups,
  type FanoronaMove,
  type FanoronaView,
  parseFanoronaView,
  type Side,
} from '@zeroluck/engine';
import { defineGame, type Room, type TableBoardProps } from '../../play/definition';
import { ManIcon } from '../../ui/men';
import { Captured, TrayBox } from '../../ui/tray';
import { Board, choiceOf, Diagram } from './Board';
import { LESSONS } from './lessons';
import { POINT_NAMES } from './points';
import { en, ru } from './texts';

const Solid = lazy(() => import('@zeroluck/board-fanorona-3d'));
type SolidProps = TableBoardProps<FanoronaView, FanoronaMove> & Pick<Parameters<typeof Solid>[0], 'quality' | 'look'> & { theme: Room };

const MEN = 22;

function Tray({ view, side }: { view: FanoronaView; side: Side }) {
  const left = view.points.filter((owner) => owner === 2 - side).length;
  return (
    <TrayBox>
      <Captured count={MEN - left}>
        <ManIcon side={side === 0 ? 1 : 0} />
      </Captured>
    </TrayBox>
  );
}

const at = (name: string) => POINT_NAMES.indexOf(name);
const nameOf = (point: number) => POINT_NAMES[point] ?? '';

/** Points by name, so that the pictures of the rules can be checked against the board. */
const picture = (white: string, black: string, step?: readonly [string, string]) => {
  const [first, second] = [white.split(' '), black.split(' ')];
  const points = POINT_NAMES.map((name) => (first.includes(name) ? 1 : second.includes(name) ? 2 : 0));
  return (
    <Diagram
      view={{ points, moving: null, visited: [] }}
      {...(step && { step: [at(step[0]), at(step[1])] as const })}
    />
  );
};

const GRID = { names: POINT_NAMES, across: 9 };

export default defineGame<FanoronaView, FanoronaMove>({
  id: 'fanorona',
  ruleset: '1.0',
  variants: ['standard'],
  texts: { en, ru },
  asymmetric: false,

  parseView: parseFanoronaView,
  decodeMove: decodeFanoronaMove,

  presses(move, { view }) {
    if (move.type === 'end') return [];
    const { from, to } = move;
    if (move.type === 'step') return [from, to];
    const { approach, withdrawal } = fanoronaGroups(view.points, from, to);
    // Where both groups could be taken, a press on a man of one of them decides.
    return approach.length > 0 && withdrawal.length > 0 ? [from, to, move.captured] : [from, to];
  },
  prompt({ options, midTurn }, picked) {
    if (picked.length > 1) return 'choice';
    if (midTurn) return 'more';
    const capturing = options.some(({ move }) => move.type === 'capture');
    if (picked.length > 0) return capturing ? 'captureTo' : 'stepTo';
    return capturing ? 'capture' : 'step';
  },
  refusal({ view, player, options, midTurn }, picked, point) {
    const owner = view.points[point];
    if (picked.length > 1) return 'choose';
    if (midTurn) {
      if (owner === player + 1) return 'same-man';
      return view.visited.includes(point) ? 'visited' : 'no-capture-there';
    }
    const capturing = options.some(({ move }) => move.type === 'capture');
    if (owner === player + 1) return capturing ? 'must-capture' : 'stuck';
    if (picked.length === 0) return 'pick';
    if (owner !== 0) return 'enemy';
    return capturing ? 'no-capture-there' : 'unreachable';
  },
  sound: ({ lastMove }) => (lastMove?.type === 'capture' ? 'capture' : lastMove?.type === 'step' ? 'slide' : 'place'),
  say(t, side, move) {
    if (move.type === 'end') return t('say.end', { side });
    const params = { side, from: nameOf(move.from), to: nameOf(move.to) };
    if (move.type === 'step') return t('say.step', params);
    return t(`say.${move.by}`, { ...params, men: move.captured.map(nameOf).join(', ') });
  },
  // One man makes the whole turn, so `d3-e3A` and `e3-e4W` read `d3-e3A-e4W`.
  turnText: (notations) =>
    notations.map((text, i) => (i === 0 ? text : text === 'end' ? '' : text.slice(text.indexOf('-')))).join(''),

  grid: () => GRID,
  Board,
  Board3D: (props: SolidProps) => <Solid {...props} choice={choiceOf(props)} />,
  Diagram: ({ view }) => <Diagram view={view} />,
  Piece: ManIcon,
  Tray,

  rules: [
    { key: 'goal' },
    { key: 'step', picture: picture('e3 b3', '') },
    { key: 'approach', picture: picture('d3 b1', 'f3 g3 h3 g5', ['d3', 'e3']) },
    { key: 'withdrawal', picture: picture('e3 b1', 'd3 c3 g5', ['e3', 'f3']) },
    { key: 'choice', picture: picture('d2 h1', 'd4 d5 d1 b5', ['d2', 'd3']) },
    { key: 'chain' },
    { key: 'must' },
    { key: 'end' },
  ],
  lessons: LESSONS,
});

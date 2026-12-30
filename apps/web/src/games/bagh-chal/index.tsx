import {
  type BaghChalMove,
  type BaghChalView,
  decodeBaghChalMove,
  parseBaghChalView,
  type Side,
} from '@zeroluck/engine';
import { defineGame } from '../../play/definition';
import { Captured, InHand, TrayBox } from '../../ui/tray';
import { Board, Diagram, PieceIcon } from './Board';
import { LESSONS } from './lessons';
import { POINT_NAMES } from './points';
import { en, ru } from './texts';

const GOATS: Side = 0;

function Tray({ view, side }: { view: BaghChalView; side: Side }) {
  return (
    <TrayBox>
      {side === GOATS ? (
        <InHand count={view.reserve} of={20} side={GOATS} />
      ) : (
        <Captured count={view.captured} of={5}>
          <PieceIcon side={GOATS} />
        </Captured>
      )}
    </TrayBox>
  );
}

/** Points by name, so that the pictures of the rules can be checked against the board. */
const picture = (tigers: readonly string[], goats: readonly string[], trapped: readonly string[] = []) => (
  <Diagram
    view={{
      points: POINT_NAMES.map((name) => (goats.includes(name) ? 1 : tigers.includes(name) ? 2 : 0)),
      reserve: 0,
      captured: 0,
      trapped: trapped.map((name) => POINT_NAMES.indexOf(name)),
    }}
  />
);

const GRID = { names: POINT_NAMES, across: 5 };

export default defineGame<BaghChalView, BaghChalMove>({
  id: 'bagh-chal',
  ruleset: '1.0',
  variants: ['standard'],
  texts: { en, ru },
  asymmetric: true,

  parseView: parseBaghChalView,
  decodeMove: decodeBaghChalMove,

  presses: (move) => (move.type === 'place' ? [move.to] : [move.from, move.to]),
  prompt({ view, player, options }, picked) {
    if (picked.length > 0) return player === GOATS ? 'goatTo' : 'tigerTo';
    if (player === GOATS) return view.reserve > 0 ? 'place' : 'goat';
    return options.some(({ move }) => move.type === 'jump') ? 'hunt' : 'tiger';
  },
  refusal({ view, player, options }, picked, point) {
    const owner = view.points[point];
    if (player === GOATS && view.reserve > 0) return owner === 1 ? 'waiting' : 'occupied';
    const free = options.some(({ move }) => move.type !== 'place' && move.from === point);
    if (owner === player + 1 && !free) return 'stuck';
    if (picked.length === 0) return player === GOATS ? 'pick-goat' : 'pick-tiger';
    return owner === 0 ? 'unreachable' : player === GOATS ? 'occupied' : 'no-landing';
  },
  sound: ({ lastMove }) =>
    lastMove?.type === 'jump' ? 'capture' : lastMove?.type === 'step' ? 'slide' : 'place',
  say(t, side, move) {
    const name = (point: number) => POINT_NAMES[point] ?? '';
    if (move.type === 'place') return t('say.place', { side, to: name(move.to) });
    const params = { side, from: name(move.from), to: name(move.to) };
    if (move.type === 'step') return t('say.step', params);
    return t('say.jump', { ...params, over: name(move.over) });
  },

  grid: () => GRID,
  Board,
  // Plug the 3D board in here: lazy(() => import('@zeroluck/board-bagh-chal-3d'))
  Board3D: null,
  Diagram,
  Piece: PieceIcon,
  Tray,

  rules: [
    { key: 'goal' },
    { key: 'goats', picture: picture(['a1', 'e1', 'a5', 'e5'], ['c1', 'a3', 'e3', 'c5']) },
    { key: 'tigers', picture: picture(['b2', 'e1', 'a5', 'e5'], ['c3', 'c1', 'a3']) },
    { key: 'safe', picture: picture(['a1', 'e1', 'a5', 'e5'], ['b2', 'c3', 'a3', 'c1']) },
    {
      key: 'trapped',
      picture: picture(['a1', 'e1', 'd5', 'e4'], ['b1', 'c1', 'a2', 'a3', 'b2', 'c3'], ['a1']),
    },
    { key: 'draw' },
  ],
  lessons: LESSONS,
});

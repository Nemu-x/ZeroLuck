import { lazy } from 'react';
import { decodeHexMove, type HexMove, type HexView, parseHexView } from '@zeroluck/engine';
import { defineGame } from '../../play/definition';
import { ManIcon } from '../../ui/men';
import { Board, Diagram } from './Board';
import { LESSONS } from './lessons';
import { gridOf } from './points';
import { en, ru } from './texts';

const picture = (white: string, black: string, winning = '', canSwap = false) => {
  const { names } = gridOf(7);
  const [first, second, chain] = [white, black, winning].map((list) => list.split(' '));
  return (
    <Diagram
      view={{
        size: 7,
        cells: names.map((name) => (first?.includes(name) ? 1 : second?.includes(name) ? 2 : 0)),
        winning: names.flatMap((name, cell) => (chain?.includes(name) ? [cell] : [])),
        canSwap,
      }}
    />
  );
};

const WAY = 'e1 d2 d3 c4 c5 c6 b7';

export default defineGame<HexView, HexMove>({
  id: 'hex',
  ruleset: '1.0',
  variants: ['7x7', '9x9', '11x11', '13x13'],
  suggested: (narrow) => (narrow ? '9x9' : '11x11'),
  texts: { en, ru },
  asymmetric: false,

  parseView: parseHexView,
  decodeMove: decodeHexMove,

  // The swap is a press on the stone in question.
  presses: (move) => [move.type === 'swap' ? move.from : move.to],
  button: (move) => (move.type === 'swap' ? 'turn.takeOver' : undefined),
  prompt({ view, player, lastMove }) {
    if (view.canSwap) return 'swap';
    if (lastMove?.type === 'swap') return 'swapped';
    return player === 0 ? 'first' : 'second';
  },
  refusal: () => 'occupied',
  sound: ({ lastMove }) => (lastMove?.type === 'swap' ? 'slide' : 'place'),
  say(t, side, move, { size }) {
    const { names } = gridOf(size);
    const to = names[move.to] ?? '';
    if (move.type === 'place') return t('say.place', { side, to });
    return t('say.swap', { side, from: names[move.from] ?? '', to });
  },

  grid: ({ size }) => gridOf(size),
  Board,
  Board3D: lazy(() => import('@zeroluck/board-hex-3d')),
  Diagram,
  Piece: ManIcon,
  Tray: null,

  rules: [
    { key: 'goal', picture: picture(WAY, 'c2 e3 e5 b4 f2 d6 b6', WAY) },
    { key: 'turn' },
    { key: 'end' },
    { key: 'bridge', picture: picture('d3 c5', 'e4 b3') },
    { key: 'swap', picture: picture('d2', '', '', true) },
  ],
  lessons: LESSONS,
});

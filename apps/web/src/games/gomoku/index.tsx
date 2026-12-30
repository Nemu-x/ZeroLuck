import { decodeGomokuMove, type GomokuMove, type GomokuView, parseGomokuView } from '@zeroluck/engine';
import { defineGame } from '../../play/definition';
import { Board, Diagram, PieceIcon } from './Board';
import { LESSONS } from './lessons';
import { at, POINT_NAMES } from './points';
import { en, ru } from './texts';

const picture = (black: string, white: string, winning = '') => {
  const [first, second] = [at(black), at(white)];
  return (
    <Diagram
      view={{
        cells: POINT_NAMES.map((_, cell) => (first.includes(cell) ? 1 : second.includes(cell) ? 2 : 0)),
        winning: at(winning),
      }}
    />
  );
};

const GRID = { names: POINT_NAMES, across: 15 };

export default defineGame<GomokuView, GomokuMove>({
  id: 'gomoku',
  ruleset: '1.0',
  variants: ['freestyle', 'standard'],
  texts: { en, ru },
  asymmetric: false,

  parseView: parseGomokuView,
  decodeMove: decodeGomokuMove,

  presses: (move) => [move.to],
  prompt: () => 'place',
  refusal: () => 'occupied',
  sound: () => 'place',
  say: (t, side, move) => t('say.place', { side, to: POINT_NAMES[move.to] ?? '' }),

  grid: () => GRID,
  Board,
  // Plug the 3D board in here: lazy(() => import('@zeroluck/board-gomoku-3d'))
  Board3D: null,
  Diagram,
  Piece: PieceIcon,
  Tray: null,

  rules: [
    { key: 'goal' },
    { key: 'five', picture: picture('f6 g7 h8 i9 j10 h6', 'g8 h9 i8 h7 j8', 'j10 i9 h8 g7 f6') },
    { key: 'four', picture: picture('f8 g8 h8 i8', 'e8 g9 h7 i9') },
    { key: 'three', picture: picture('g7 h8 i9', 'g9 i7') },
    { key: 'double', picture: picture('f8 g8 h9 h10', 'g9 i9 h7') },
    { key: 'draw' },
  ],
  lessons: LESSONS,
});

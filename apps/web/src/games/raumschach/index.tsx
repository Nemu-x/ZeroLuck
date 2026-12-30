import {
  decodeRaumschachMove,
  parseRaumschachView,
  type RaumschachMove,
  type RaumschachView,
  type Side,
} from '@zeroluck/engine';
import { lazy } from 'react';
import { defineGame } from '../../play/definition';
import { Captured, TrayBox } from '../../ui/tray';
import { Board, Diagram } from './Board';
import { FigureIcon } from './figures';
import { LESSONS } from './lessons';
import { PICTURES } from './pictures';
import { BISHOP, BLACK, KING, KNIGHT, kindOf, PAWN, POINT_NAMES, QUEEN, ROOK, UNICORN } from './points';
import { en, ru } from './texts';

const MEN = 20;
const ofSide = (piece: number, side: Side) => piece !== 0 && piece < BLACK === (side === 0);

/** How many pieces each side has taken. A pawn that became something else is still one piece. */
function Tray({ view, side }: { view: RaumschachView; side: Side }) {
  const other: Side = side === 0 ? 1 : 0;
  return (
    <TrayBox>
      <Captured count={MEN - view.cells.filter((piece) => ofSide(piece, other)).length}>
        <FigureIcon piece={PAWN + other * BLACK} />
      </Captured>
    </TrayBox>
  );
}

const nameOf = (cell: number) => POINT_NAMES[cell] ?? '';

const picture = (key: keyof typeof PICTURES) => (
  <Diagram view={{ cells: PICTURES[key].cells, check: null }} marks={PICTURES[key].marks} />
);

const GRID = { names: POINT_NAMES, across: 11 };

/** Presses that say what a pawn becomes. They follow the 125 cells. */
const BECOMES = 200;

export default defineGame<RaumschachView, RaumschachMove>({
  id: 'raumschach',
  ruleset: '1.0',
  variants: ['maack'],
  texts: { en, ru },
  asymmetric: false,

  parseView: parseRaumschachView,
  decodeMove: decodeRaumschachMove,

  presses: ({ from, to, promotion }) => (promotion ? [from, to, BECOMES + promotion] : [from, to]),
  choices: Object.fromEntries([QUEEN, ROOK, BISHOP, KNIGHT, UNICORN].map((kind) => [BECOMES + kind, `become.${kind}`])),
  prompt: ({ view }, picked) =>
    picked.length > 1 ? 'become' : picked.length > 0 ? 'to' : view.check !== null ? 'check' : 'move',
  refusal({ view, player }, picked, point) {
    if (picked.length > 1) return 'become';
    if (ofSide(view.cells[point] ?? 0, player)) return view.check !== null ? 'check' : 'stuck';
    if (picked.length === 0) return 'pick';
    return view.check !== null ? 'check' : 'unreachable';
  },
  sound: ({ lastMove }) => (lastMove?.captured ? 'capture' : 'slide'),
  say(t, side, { from, to, promotion, captured }, view) {
    const piece = promotion ? PAWN : kindOf(view.cells[to] ?? PAWN);
    const words = {
      side,
      piece: t(`piece.${piece}`),
      from: nameOf(from),
      to: nameOf(to),
      taken: captured ? t(`piece.${kindOf(captured)}`) : '',
      became: promotion ? t(`piece.${promotion}`) : '',
    };
    const said = t(`say.${captured ? 'capture' : 'move'}${promotion ? '-become' : ''}`, words);
    return view.check === null ? said : `${said} ${t('say.check')}`;
  },

  grid: () => GRID,
  Board,
  Board3D: lazy(() => import('@zeroluck/board-raumschach-3d')),
  Diagram: ({ view }) => <Diagram view={view} />,
  Piece: ({ side }) => <FigureIcon piece={KING + side * BLACK} />,
  Tray,

  rules: [
    { key: 'goal' },
    { key: 'board' },
    { key: 'rook', picture: picture('rook') },
    { key: 'bishop', picture: picture('bishop') },
    { key: 'unicorn', picture: picture('unicorn') },
    { key: 'queen', picture: picture('queen') },
    { key: 'knight', picture: picture('knight') },
    { key: 'pawn', picture: picture('pawn') },
    { key: 'promotion', picture: picture('promotion') },
    { key: 'check' },
    { key: 'draw' },
  ],
  lessons: LESSONS,
});

import { lazy } from 'react';
import { decodeTaflMove, parseTaflView, type Side, type TaflMove, type TaflView } from '@zeroluck/engine';
import { defineGame } from '../../play/definition';
import { Captured, TrayBox } from '../../ui/tray';
import { Board, Diagram, Man, PieceIcon } from './Board';
import { LESSONS } from './lessons';
import { ATTACKER, at, DEFENDER, KING, POINT_NAMES, ROYAL, squaresOf } from './points';
import { en, ru } from './texts';

const ATTACKERS: Side = 0;

/** The men each side has taken. */
function Tray({ view, side }: { view: TaflView; side: Side }) {
  const [kind, all] = side === ATTACKERS ? [DEFENDER, 12] : [ATTACKER, 24];
  return (
    <TrayBox>
      <Captured count={all - view.squares.filter((k) => k === kind).length}>
        <svg className="piece-icon" viewBox="-42 -42 84 84" aria-hidden="true">
          <Man kind={kind} />
        </svg>
      </Captured>
    </TrayBox>
  );
}

const nameOf = (point: number) => POINT_NAMES[point] ?? '';

/** Squares by name, so that the pictures of the rules can be checked against the board. */
const picture = (attackers: string, defenders: string, king: string, step?: string) => {
  const [from, to] = at(step ?? '');
  return (
    <Diagram
      view={{ squares: squaresOf(attackers, defenders, king) }}
      {...(from !== undefined && to !== undefined && { step: [from, to] as const })}
    />
  );
};

const GRID = { names: POINT_NAMES, across: 11 };

export default defineGame<TaflView, TaflMove>({
  id: 'hnefatafl',
  ruleset: '1.0',
  variants: ['copenhagen'],
  texts: { en, ru },
  asymmetric: true,

  parseView: parseTaflView,
  decodeMove: decodeTaflMove,

  presses: (move) => [move.from, move.to],
  prompt: ({ player }, picked) => (picked.length > 0 ? 'to' : player === ATTACKERS ? 'attack' : 'defend'),
  refusal({ view, player }, picked, point) {
    const kind = view.squares[point] ?? 0;
    if (kind !== 0 && (kind === ATTACKER) === (player === ATTACKERS)) return 'stuck';
    if (picked.length === 0) return 'pick';
    if (kind !== 0) return 'occupied';
    return ROYAL.includes(point) && view.squares[picked[0] as number] !== KING ? 'royal' : 'unreachable';
  },
  sound: ({ lastMove }) => (lastMove?.captured.length ? 'capture' : 'slide'),
  say(t, side, { from, to, captured }, view) {
    const key = [view.squares[to] === KING ? 'king' : '', captured.length > 0 ? 'capture' : ''].filter(Boolean).join('-');
    return t(`say.${key || 'move'}`, { side, from: nameOf(from), to: nameOf(to), men: captured.map(nameOf).join(', ') });
  },

  grid: () => GRID,
  Board,
  Board3D: lazy(() => import('@zeroluck/board-hnefatafl-3d')),
  Diagram: ({ view }) => <Diagram view={view} />,
  Piece: PieceIcon,
  Tray,

  rules: [
    { key: 'goal' },
    { key: 'move' },
    { key: 'capture', picture: picture('c5 e9 h3', 'd5 g7', 'f6', 'e9 e5') },
    { key: 'hostile', picture: picture('c4 h3', 'b1 g7', 'f6', 'c4 c1') },
    { key: 'wall', picture: picture('d2 e2 f2 c1 g6', 'd1 e1 f1 h8', 'f7', 'g6 g1') },
    { key: 'king', picture: picture('c7 d8 e7 d2', 'g9 h5', 'd7', 'd2 d6') },
    { key: 'ring', picture: picture('e8 f9 g8 h7 i6 h5 g4 f3 e4 d5 c6 d7', 'f7 g6 e5', 'f6') },
    { key: 'fort', picture: picture('d4 g4 c3 h2 b2', 'd1 d2 e3 f3 g2 g1', 'e1') },
    { key: 'end' },
  ],
  lessons: LESSONS,
});

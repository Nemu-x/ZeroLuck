import { lazy } from 'react';
import { decodeTaflMove, parseTaflView, type Side, type TaflMove, type TaflView } from '@zeroluck/engine';
import { defineGame } from '../../play/definition';
import { Captured, TrayBox } from '../../ui/tray';
import { Board, Diagram, Man, PieceIcon } from './Board';
import { LESSONS } from './lessons';
import { PICTURES } from './pictures';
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

const picture = (key: keyof typeof PICTURES) => {
  const [attackers, defenders, king, step] = PICTURES[key];
  const [from, to] = at(step);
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
    { key: 'capture', picture: picture('capture') },
    { key: 'hostile', picture: picture('hostile') },
    { key: 'wall', picture: picture('wall') },
    { key: 'king', picture: picture('king') },
    { key: 'ring', picture: picture('ring') },
    { key: 'fort', picture: picture('fort') },
    { key: 'end' },
  ],
  lessons: LESSONS,
});

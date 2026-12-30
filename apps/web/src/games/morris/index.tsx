import {
  decodeMorrisMove,
  type MorrisMove,
  type MorrisView,
  parseMorrisView,
  type Side,
} from '@zeroluck/engine';
import { lazy } from 'react';
import { defineGame } from '../../play/definition';
import type { Position } from '../../play/timeline';
import { Captured, InHand, TrayBox } from '../../ui/tray';
import { Board, closedMill, Diagram, PieceIcon } from './Board';
import { LESSONS } from './lessons';
import { POINT_NAMES } from './points';
import { en, ru } from './texts';

type MorrisPosition = Position<MorrisView, MorrisMove>;

const MorrisBoard3D = lazy(() => import('@zeroluck/board-morris-3d'));

function phaseOf({ view, player }: MorrisPosition, flying: boolean): 'place' | 'move' | 'fly' | 'capture' {
  if (view.capturing) return 'capture';
  if ((view.reserve[player] ?? 0) > 0) return 'place';
  const pieces = view.points.filter((p) => p === player + 1).length;
  return flying && pieces === 3 ? 'fly' : 'move';
}

function refusal({ view, player, options }: MorrisPosition, picked: readonly number[], point: number): string {
  const owner = view.points[point];
  if (view.capturing) return owner === 2 - player ? 'protected' : 'not-yours';
  if ((view.reserve[player] ?? 0) > 0) return 'occupied';
  const free = options.some(({ move }) => move.type === 'slide' && move.from === point);
  if (owner === player + 1 && !free) return 'stuck';
  return owner === 0 && picked.length > 0 ? 'unreachable' : 'not-yours';
}

function Tray({ view, side }: { view: MorrisView; side: Side }) {
  const other: Side = side === 0 ? 1 : 0;
  const onBoard = view.points.filter((p) => p === other + 1).length;
  return (
    <TrayBox>
      <InHand count={view.reserve[side]} of={9} side={side} />
      <Captured count={9 - view.reserve[other] - onBoard}>
        <PieceIcon side={other} />
      </Captured>
    </TrayBox>
  );
}

const picture = (
  ivory: readonly number[],
  graphite: readonly number[],
  mill: readonly number[] = [],
) => (
  <Diagram
    closedMill={mill}
    view={{
      points: Array.from({ length: 24 }, (_, p) => (ivory.includes(p) ? 1 : graphite.includes(p) ? 2 : 0)),
      reserve: [0, 0],
      capturing: false,
    }}
  />
);

const GRID = { names: POINT_NAMES, across: 7 };

export default defineGame<MorrisView, MorrisMove>({
  id: 'morris',
  ruleset: '1.0',
  variants: ['standard', 'no-flying'],
  texts: { en, ru },
  asymmetric: false,

  parseView: parseMorrisView,
  decodeMove: decodeMorrisMove,

  presses(move) {
    if (move.type === 'slide') return [move.from, move.to];
    return [move.type === 'place' ? move.to : move.at];
  },
  prompt(position, picked, variant) {
    const phase = phaseOf(position, variant === 'standard');
    return phase === 'move' && picked.length > 0 ? 'moveTo' : phase;
  },
  refusal,
  sound: ({ view, lastMove }) => (view.capturing ? 'chime' : (lastMove?.type ?? 'place')),
  say(t, side, move) {
    const name = (point: number) => POINT_NAMES[point] ?? '';
    if (move.type === 'place') return t('say.place', { side, to: name(move.to) });
    if (move.type === 'slide') return t('say.slide', { side, from: name(move.from), to: name(move.to) });
    return t('say.capture', { side, at: name(move.at) });
  },

  grid: () => GRID,
  Board,
  Board3D: (props) => <MorrisBoard3D {...props} closedMill={closedMill(props.view, props.lastMove)} />,
  Diagram,
  Piece: PieceIcon,
  Tray,

  rules: [
    { key: 'goal' },
    { key: 'mill', picture: picture([0, 1, 2, 15], [9, 12, 20], [0, 1, 2]) },
    { key: 'capture', picture: picture([1, 9, 17], [10, 11, 12, 15], [10, 11, 12]) },
    { key: 'phases', picture: picture([1, 9, 11], [8, 13, 3]) },
    { key: 'fly', picture: picture([0, 1, 20], [3, 9, 11, 13, 15]) },
    { key: 'draw' },
  ],
  lessons: LESSONS,
});

import {
  decodeMorrisMove,
  type MorrisBoardProps,
  type MorrisMove,
  type MorrisView,
  parseMorrisView,
  type Quality,
  type Side,
} from '@zeroluck/engine';
import type { ComponentType } from 'react';
import { type Definition, defineGame, type Game } from '../../play/definition';
import type { Position } from '../../play/timeline';
import { Captured, InHand, TrayBox } from '../../ui/tray';
import { closedMill, type Lines, MorrisBoard, Picture, PieceIcon } from './Board';
import { POINT_NAMES } from './points';

type MorrisPosition = Position<MorrisView, MorrisMove>;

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

function Tray({ view, side, pieces }: { view: MorrisView; side: Side; pieces: number }) {
  const other: Side = side === 0 ? 1 : 0;
  const onBoard = view.points.filter((p) => p === other + 1).length;
  return (
    <TrayBox>
      <InHand count={view.reserve[side]} of={pieces} side={side} />
      <Captured count={pieces - view.reserve[other] - onBoard}>
        <PieceIcon side={other} />
      </Captured>
    </TrayBox>
  );
}

/** A drawing for the rules page. */
export const picture = (
  lines: Lines,
  ivory: readonly number[],
  graphite: readonly number[],
  mill: readonly number[] = [],
) => (
  <Picture
    lines={lines}
    closedMill={mill}
    view={{
      points: Array.from({ length: 24 }, (_, p) => (ivory.includes(p) ? 1 : graphite.includes(p) ? 2 : 0)),
      reserve: [0, 0],
      capturing: false,
    }}
  />
);

const GRID = { names: POINT_NAMES, across: 7 };

interface Family extends Pick<Definition<MorrisView, MorrisMove>, 'id' | 'ruleset' | 'texts' | 'rules' | 'lessons'> {
  readonly lines: Lines;
  /** Pieces of each side. */
  readonly pieces: number;
  readonly Board3D: ComponentType<MorrisBoardProps & { readonly quality: Quality }> | null;
}

/** What Nine and Twelve Men's Morris have in common. */
export function morrisGame({ lines, pieces, Board3D, ...own }: Family): Game {
  return defineGame<MorrisView, MorrisMove>({
    ...own,
    variants: ['standard', 'no-flying'],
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
    Board: (props) => <MorrisBoard {...props} lines={lines} />,
    Board3D:
      Board3D && ((props) => <Board3D {...props} closedMill={closedMill(props.view, props.lastMove, lines)} />),
    Diagram: ({ view }) => <Picture lines={lines} view={view} />,
    Piece: PieceIcon,
    Tray: (props) => <Tray {...props} pieces={pieces} />,
  });
}

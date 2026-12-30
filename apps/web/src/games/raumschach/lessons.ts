import type { RaumschachMove, RaumschachView, Side } from '@zeroluck/engine';
import { type Lesson, mix } from '../../play/lesson';
import type { Position } from '../../play/timeline';
import { cellsOf, POINT_NAMES } from './points';

type Here = Position<RaumschachView, RaumschachMove>;

const SEED = 0x7261_756d_0000n;

/** A made-up position as the engine saves it. */
export function stateOf(white: string, black: string, side: Side = 0): Uint8Array<ArrayBuffer> {
  const cells = cellsOf(white, black);
  const data = new DataView(new ArrayBuffer(3 + 125 + 8));
  data.setUint8(0, 1);
  data.setUint8(1, side);
  let key = side === 1 ? mix(SEED + 0xffffn) : 0n;
  cells.forEach((piece, cell) => {
    data.setUint8(3 + cell, piece);
    if (piece !== 0) key ^= mix(SEED + BigInt(piece * 125 + cell));
  });
  data.setBigUint64(128, key, true);
  return new Uint8Array(data.buffer);
}

const took = (after: Here) => (after.lastMove?.captured ?? 0) !== 0;
const lesson = (id: string, white: string, black: string, accepts: (after: Here) => boolean): Lesson<RaumschachView, RaumschachMove> => ({
  id,
  side: 0,
  state: () => stateOf(white, black),
  accepts,
  done: ({ plies }) => plies.length > 0,
});

/** Two pawns that take no part keep the engine from calling a draw. */
export const LESSONS = [
  lesson('rook', 'KAa1 RAc3 PAe2', 'KEe5 PEc3 PEa4', took),
  lesson('bishop', 'KAa1 BBb2 PAe2', 'KEe5 NDb4 PEa4', took),
  lesson('unicorn', 'KAa1 UBa1 PAe2', 'KEe5 RDc3 PEa4', took),
  lesson('knight', 'KAa1 NCc3', 'KEe5 QEe3', (after) => after.lastMove?.to === POINT_NAMES.indexOf('Ec4')),
  lesson('pawn', 'KAa1 PBc2', 'KEe5 UCc3', took),
  lesson('check', 'KAa1 BCc1 PAe2', 'KEe5 REa1 PEa4', took),
  lesson('promotion', 'KAc1 PDa5', 'KEe3 PCd3', (after) => after.lastMove?.promotion != null),
  lesson('mate', 'KAc1 QAa4 RDd1', 'KEe5', (after) => after.result?.winner === 0),
];

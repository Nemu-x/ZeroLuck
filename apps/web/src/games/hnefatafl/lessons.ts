import type { Side, TaflMove, TaflView } from '@zeroluck/engine';
import { type Lesson, mix } from '../../play/lesson';
import type { Position } from '../../play/timeline';
import { ATTACKER, at, CORNERS, KING, LAYOUT, SIZE, squaresOf } from './points';

type TaflPosition = Position<TaflView, TaflMove>;
type TaflLesson = Lesson<TaflView, TaflMove>;

const ATTACKERS: Side = 0;
const DEFENDERS: Side = 1;

const step = (from: string, to: string): TaflMove => ({
  type: 'move',
  from: at(from)[0] as number,
  to: at(to)[0] as number,
  captured: [],
});

/** A made-up position as the engine saves it. */
export function stateOf(attackers: string, defenders: string, king: string, side: Side): Uint8Array<ArrayBuffer> {
  const data = new DataView(new ArrayBuffer(45));
  data.setUint8(0, 1);
  data.setUint8(1, side);
  data.setUint8(2, at(king)[0] as number);
  const seed = 0x7461_666c_0000n;
  let key = side === DEFENDERS ? mix(seed + 0xffffn) : 0n;
  squaresOf(attackers, defenders, king).forEach((kind, square) => {
    if (kind === 0) return;
    key ^= mix(seed + BigInt((kind - ATTACKER) * SIZE * SIZE + square));
    if (kind === KING) return;
    const byte = (kind === ATTACKER ? 3 : 19) + (square >> 3);
    data.setUint8(byte, data.getUint8(byte) | (1 << (square & 7)));
  });
  data.setBigUint64(37, key, true);
  return new Uint8Array(data.buffer);
}

const took = (count: number) => (after: TaflPosition) => (after.lastMove?.captured.length ?? 0) >= count;
const won = (side: Side) => (after: TaflPosition) => after.result?.winner === side;

/** Corners the king could reach in one move if it were his turn. */
function roads({ view: { squares } }: TaflPosition): number {
  const { x, y } = LAYOUT.spot(squares.indexOf(KING));
  return CORNERS.filter((corner) => {
    const { x: u, y: v } = LAYOUT.spot(corner);
    if (x !== u && y !== v) return false;
    const [dx, dy] = [Math.sign(u - x), Math.sign(v - y)];
    for (let [c, r] = [x + dx, y + dy]; c !== u || r !== v; c += dx, r += dy) {
      if (squares[(SIZE - 1 - r) * SIZE + c]) return false;
    }
    return true;
  }).length;
}

export const LESSONS: readonly TaflLesson[] = [
  {
    id: 'capture',
    side: ATTACKERS,
    state: () => stateOf('c5 e9 h3 k5', 'd5 g7', 'f6', ATTACKERS),
    accepts: took(1),
    done: ({ current }) => took(1)(current),
  },
  {
    id: 'corner',
    side: ATTACKERS,
    state: () => stateOf('c4 i9 h3 k5', 'b1 g7', 'f6', ATTACKERS),
    accepts: took(1),
    done: ({ current }) => took(1)(current),
  },
  {
    id: 'wall',
    side: ATTACKERS,
    state: () => stateOf('d2 e2 f2 c1 g6 i9', 'd1 e1 f1 h8', 'f7', ATTACKERS),
    accepts: took(3),
    done: ({ current }) => took(3)(current),
  },
  {
    id: 'king',
    side: ATTACKERS,
    state: () => stateOf('c7 d8 e7 d2 i4', 'g9 h5', 'd7', ATTACKERS),
    accepts: won(ATTACKERS),
    done: ({ current }) => won(ATTACKERS)(current),
  },
  {
    id: 'guard',
    side: ATTACKERS,
    state: () => stateOf('a8 d3 h6 g9', 'b6 g4', 'a5', ATTACKERS),
    // It is the king's turn now, so his moves tell whether he gets away.
    accepts: ({ options }) => options.every(({ move }) => !CORNERS.includes(move.to)),
    done: ({ plies }) => plies.length > 0,
  },
  {
    id: 'ring',
    side: ATTACKERS,
    state: () => stateOf('e7 f8 g7 h6 g5 e5 d6 f1 b3 i9', '', 'f6', ATTACKERS),
    accepts: won(ATTACKERS),
    done: ({ current }) => won(ATTACKERS)(current),
  },
  {
    id: 'escape',
    side: DEFENDERS,
    state: () => stateOf('d5 h5 f7 c8 i8', 'f4 g4', 'f3', DEFENDERS),
    accepts: (after) => won(DEFENDERS)(after) || roads(after) === 2,
    done: ({ current }) => won(DEFENDERS)(current),
    replies: [step('d5', 'd1')],
  },
];

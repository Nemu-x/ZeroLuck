import type { BaghChalMove, BaghChalView, Side } from '@zeroluck/engine';
import { type Lesson, mix } from '../../play/lesson';
import type { Position, Timeline } from '../../play/timeline';
import { LAYOUT, POINT_NAMES } from './points';

type BaghChalPosition = Position<BaghChalView, BaghChalMove>;
type BaghChalLesson = Lesson<BaghChalView, BaghChalMove>;

const GOATS: Side = 0;
const TIGERS: Side = 1;

/** Points are given by name, `a1 c3`. */
const at = (names: string): number[] =>
  names
    .split(' ')
    .filter(Boolean)
    .map((name) => POINT_NAMES.indexOf(name));
const point = (name: string) => at(name)[0] as number;
const step = (from: string, to: string): BaghChalMove => ({ type: 'step', from: point(from), to: point(to) });

/** A made-up position as the engine saves it. */
export function stateOf(tigers: string, goats: string, reserve: number, side: Side): Uint8Array<ArrayBuffer> {
  const bits = (names: string) => at(names).reduce((set, p) => set | (1 << p), 0);
  const sets = [bits(tigers), bits(goats)] as const;
  const data = new DataView(new ArrayBuffer(20));
  data.setUint8(0, 1);
  data.setUint32(1, sets[0], true);
  data.setUint32(5, sets[1], true);
  data.setUint8(9, reserve);
  data.setUint8(10, side);
  const key = BigInt(sets[0]) | (BigInt(sets[1]) << 25n) | (BigInt(reserve) << 50n) | (BigInt(side) << 55n);
  data.setBigUint64(12, mix(key), true);
  return new Uint8Array(data.buffer);
}

const CORNERS = 'a1 e1 a5 e5';
/** After a goat's turn, the tigers' moves tell what is in danger. */
const nothingToTake = ({ options }: BaghChalPosition) => options.every(({ move }) => move.type !== 'jump');
const jumped = ({ lastMove }: BaghChalPosition) => lastMove?.type === 'jump';
const goatMoves = ({ plies }: Timeline<BaghChalView, BaghChalMove>) =>
  plies.filter((p) => p.player === GOATS).length;

/** Goats the tigers could take if it were their turn. Diagonals run only through every second point. */
function threatened({ view }: BaghChalPosition): number {
  const taken = new Set<number>();
  for (const from of LAYOUT.points.filter((p) => view.points[p] === 2)) {
    const { x, y } = LAYOUT.spot(from);
    for (const landing of LAYOUT.points.filter((p) => view.points[p] === 0)) {
      const { x: u, y: v } = LAYOUT.spot(landing);
      const [dx, dy] = [Math.abs(u - x), Math.abs(v - y)];
      const straight = dx + dy === 2 && dx !== 1;
      const diagonal = dx === 2 && dy === 2 && from % 2 === 0;
      const over = (from + landing) / 2;
      if ((straight || diagonal) && view.points[over] === 1) taken.add(over);
    }
  }
  return taken.size;
}

export const LESSONS: readonly BaghChalLesson[] = [
  {
    id: 'placing',
    side: GOATS,
    state: () => stateOf(CORNERS, '', 20, GOATS),
    accepts: nothingToTake,
    done: (timeline) => goatMoves(timeline) >= 2,
    replies: [step('a1', 'b2'), step('e5', 'd4')],
  },
  {
    id: 'guarding',
    side: GOATS,
    state: () => stateOf(CORNERS, 'b2 c1', 18, GOATS),
    accepts: nothingToTake,
    done: (timeline) => goatMoves(timeline) >= 1,
  },
  {
    id: 'jumping',
    side: TIGERS,
    state: () => stateOf('a1 e1 a5 d4', 'b2 c1 c5 a3', 16, TIGERS),
    accepts: jumped,
    done: ({ current }) => current.view.captured === 1,
  },
  {
    id: 'fork',
    side: TIGERS,
    state: () => stateOf('a1 e1 a5 b2', 'a2 c4 d4 a3', 16, TIGERS),
    accepts: (after) => jumped(after) || threatened(after) >= 2,
    done: ({ current }) => current.view.captured === 1,
  },
  {
    id: 'stepping',
    side: GOATS,
    state: () => stateOf('b2 b1 e4 d2', 'a3 a2 e3 b3 d4 e2 d3 a1 c1 b4 c2 a5 c4 a4 c5 b5 e1', 0, GOATS),
    accepts: (after) => after.view.trapped.length > 0 && nothingToTake(after),
    done: ({ current }) => current.view.trapped.length > 0,
  },
  {
    id: 'hunting',
    side: TIGERS,
    state: () => stateOf('e4 c4 e1 a1', 'e5 b4 e3 d4 d3 c5 d5 a3 a4', 7, TIGERS),
    accepts: jumped,
    done: ({ current }) => current.result?.winner === TIGERS,
  },
  {
    id: 'closing',
    side: GOATS,
    state: () => stateOf('a1 c1 b3 d3', 'b1 a2 a3 b2 d1 e1 c2 d2 e3 b4 b5 d4 d5', 5, GOATS),
    accepts: ({ result }) => result?.winner === GOATS,
    done: ({ current }) => current.result?.winner === GOATS,
  },
];

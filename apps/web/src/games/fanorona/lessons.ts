import type { FanoronaMove, FanoronaView, Side } from '@zeroluck/engine';
import { type Lesson, mix } from '../../play/lesson';
import type { Position } from '../../play/timeline';
import { POINT_NAMES } from './points';

type FanoronaPosition = Position<FanoronaView, FanoronaMove>;
type FanoronaLesson = Lesson<FanoronaView, FanoronaMove>;

const WHITE: Side = 0;

/** A made-up position between two turns, as the engine saves it. Points are given by name, `a1 c3`. */
export function stateOf(white: string, black: string, side: Side = WHITE): Uint8Array<ArrayBuffer> {
  const bits = (names: string) =>
    names
      .split(' ')
      .filter(Boolean)
      .reduce((set, name) => set | (1n << BigInt(POINT_NAMES.indexOf(name))), 0n);
  const sets = [bits(white), bits(black)] as const;
  const data = new DataView(new ArrayBuffer(38));
  data.setUint8(0, 1);
  data.setUint8(1, side);
  sets.forEach((set, i) => data.setBigUint64(6 + 8 * i, set, true));
  // The position counts as having occurred once.
  data.setBigUint64(30, mix(mix(sets[0] | (BigInt(side) << 45n)) ^ sets[1]), true);
  return new Uint8Array(data.buffer);
}

const men = ({ view }: FanoronaPosition, side: Side) => view.points.filter((owner) => owner === side + 1).length;
/** How many men the last action took. */
const taken = ({ lastMove }: FanoronaPosition) => (lastMove?.type === 'capture' ? lastMove.captured.length : 0);
const captured = (after: FanoronaPosition) => taken(after) > 0;

export const LESSONS: readonly FanoronaLesson[] = [
  {
    id: 'approach',
    side: WHITE,
    state: () => stateOf('d2 b1', 'd4 d5 h5'),
    accepts: captured,
    done: ({ plies }) => plies.length > 0,
  },
  {
    id: 'withdrawal',
    side: WHITE,
    state: () => stateOf('e3 b1', 'c3 d3 h5'),
    accepts: captured,
    done: ({ plies }) => plies.length > 0,
  },
  {
    id: 'choice',
    side: WHITE,
    state: () => stateOf('e3 h1', 'b3 c3 d3 g3 a5'),
    accepts: (after) => taken(after) === 3,
    done: ({ plies }) => plies.length > 0,
  },
  {
    id: 'strong',
    side: WHITE,
    state: () => stateOf('b2 a5', 'd4 e5 h1'),
    accepts: captured,
    done: ({ plies }) => plies.length > 0,
  },
  {
    id: 'chain',
    side: WHITE,
    state: () => stateOf('b2 g1', 'b4 b5 d3 h5'),
    accepts: captured,
    done: ({ current }) => men(current, 1) === 1,
  },
  {
    id: 'stop',
    side: WHITE,
    state: () => stateOf('f5 c1 b1 b2 g2', 'd1 a4 e2 e1'),
    // Going on to g3 would let Black take b1 and c1.
    accepts: ({ lastMove }) =>
      lastMove?.type === 'end' || (lastMove?.type === 'capture' && lastMove.to === POINT_NAMES.indexOf('f2')),
    done: ({ current }) => current.lastMove?.type === 'end',
  },
  {
    id: 'win',
    side: WHITE,
    state: () => stateOf('e2 b1', 'e4 e5 g3 h3'),
    accepts: captured,
    done: ({ current }) => current.result?.winner === WHITE,
  },
];

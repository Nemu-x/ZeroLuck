import type { MorrisMove, MorrisView } from '@zeroluck/engine';
import { type Lesson, mix } from '../../play/lesson';
import type { Position, Timeline } from '../../play/timeline';

type MorrisPosition = Position<MorrisView, MorrisMove>;
type MorrisTimeline = Timeline<MorrisView, MorrisMove>;
export type MorrisLesson = Lesson<MorrisView, MorrisMove>;
type Pair<T> = readonly [T, T];

/**
 * A made-up position as the engine saves it, flying allowed and the first player on move.
 * `format` is the first byte of a saved state, which each Morris game has its own of.
 */
export function stateOf(pieces: Pair<readonly number[]>, reserve: Pair<number>, format = 1): Uint8Array<ArrayBuffer> {
  const bits = (points: readonly number[]) => points.reduce((set, p) => set | (1 << p), 0);
  const sets = [bits(pieces[0]), bits(pieces[1])] as const;
  const flying = 1n << 10n;
  const rest = BigInt(reserve[0]) | (BigInt(reserve[1]) << 4n) | flying;
  const data = new DataView(new ArrayBuffer(24));
  data.setUint8(0, format);
  data.setUint8(1, 1);
  data.setUint32(2, sets[0], true);
  data.setUint32(6, sets[1], true);
  data.setUint8(10, reserve[0]);
  data.setUint8(11, reserve[1]);
  data.setBigUint64(16, mix(BigInt(sets[0]) | (BigInt(sets[1]) << 24n) | (rest << 48n)), true);
  return new Uint8Array(data.buffer);
}

export const place = (to: number): MorrisMove => ({ type: 'place', to });
export const slide = (from: number, to: number): MorrisMove => ({ type: 'slide', from, to });
/** Captures are always welcome: the engine allows only the right ones. */
export const closesMill = (after: MorrisPosition) =>
  after.view.capturing || after.lastMove?.type === 'capture';
export const captures = (timeline: MorrisTimeline) =>
  timeline.plies.filter((p) => p.player === 0 && p.move.type === 'capture').length;

export const LESSONS: readonly MorrisLesson[] = [
  {
    id: 'placing',
    side: 0,
    state: () => stateOf([[], []], [9, 9]),
    accepts: () => true,
    done: ({ plies }) => plies.filter((p) => p.player === 0).length >= 2,
    replies: [9, 13, 11].map(place),
  },
  {
    id: 'mill',
    side: 0,
    state: () => stateOf([[1, 9], [12, 15]], [7, 7]),
    accepts: closesMill,
    done: ({ current }) => current.view.capturing,
  },
  {
    id: 'capture',
    side: 0,
    state: () => stateOf([[1, 9, 20], [10, 11, 12, 15]], [5, 5]),
    intro: [place(17)],
    accepts: () => true,
    done: (timeline) => captures(timeline) === 1,
  },
  {
    id: 'moving',
    side: 0,
    state: () => stateOf([[0, 1, 3, 15], [9, 13, 20, 22]], [0, 0]),
    accepts: closesMill,
    done: ({ current }) => current.view.capturing,
  },
  {
    id: 'double',
    side: 0,
    state: () => stateOf([[0, 1, 2, 8, 10], [4, 6, 12, 20, 22]], [0, 0]),
    accepts: closesMill,
    done: (timeline) => captures(timeline) === 2,
    replies: [slide(22, 23), slide(6, 7), slide(4, 3)],
  },
  {
    id: 'flying',
    side: 0,
    state: () => stateOf([[0, 1, 20], [3, 9, 11, 13, 15]], [0, 0]),
    accepts: closesMill,
    done: ({ current }) => current.view.capturing,
  },
  {
    id: 'blocking',
    side: 0,
    state: () => stateOf([[2, 5, 6, 9, 11, 15], [0, 1, 4, 7]], [0, 0]),
    accepts: ({ result }) => result?.winner === 0,
    done: ({ current }) => current.result?.winner === 0,
  },
  {
    id: 'winning',
    side: 0,
    state: () => stateOf([[1, 5, 8, 9, 11], [3, 13, 22]], [0, 0]),
    accepts: closesMill,
    done: ({ current }) => current.result?.winner === 0,
  },
];

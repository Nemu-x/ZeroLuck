import { Engine, type MorrisMove, type Side } from '@zeroluck/engine';
import { type Position, Timeline } from './timeline';

export type LessonId =
  | 'placing'
  | 'mill'
  | 'capture'
  | 'moving'
  | 'double'
  | 'flying'
  | 'blocking'
  | 'winning';

export interface Lesson {
  readonly id: LessonId;
  readonly pieces: readonly [readonly number[], readonly number[]];
  readonly reserve: readonly [number, number];
  /** Moves played before the learner takes over. */
  readonly intro?: readonly MorrisMove[];
  /** Whether a placement or a slide is what the lesson asks for. Captures always are. */
  readonly accepts: (after: Position) => boolean;
  readonly done: (timeline: Timeline) => boolean;
  /** What Graphite would like to answer, best first. */
  readonly replies?: readonly MorrisMove[];
}

const place = (to: number): MorrisMove => ({ type: 'place', to });
const slide = (from: number, to: number): MorrisMove => ({ type: 'slide', from, to });
const closesMill = (after: Position) => after.view.capturing;
const captures = (timeline: Timeline) =>
  timeline.plies.filter((p) => p.player === 0 && p.move.type === 'capture').length;

export const LESSONS: readonly Lesson[] = [
  {
    id: 'placing',
    pieces: [[], []],
    reserve: [9, 9],
    accepts: () => true,
    done: ({ plies }) => plies.filter((p) => p.player === 0).length >= 2,
    replies: [9, 13, 11].map(place),
  },
  {
    id: 'mill',
    pieces: [[1, 9], [12, 15]],
    reserve: [7, 7],
    accepts: closesMill,
    done: ({ current }) => current.view.capturing,
  },
  {
    id: 'capture',
    pieces: [[1, 9, 20], [10, 11, 12, 15]],
    reserve: [5, 5],
    intro: [place(17)],
    accepts: () => true,
    done: (timeline) => captures(timeline) === 1,
  },
  {
    id: 'moving',
    pieces: [[0, 1, 3, 15], [9, 13, 20, 22]],
    reserve: [0, 0],
    accepts: closesMill,
    done: ({ current }) => current.view.capturing,
  },
  {
    id: 'double',
    pieces: [[0, 1, 2, 8, 10], [4, 6, 12, 20, 22]],
    reserve: [0, 0],
    accepts: closesMill,
    done: (timeline) => captures(timeline) === 2,
    replies: [slide(22, 23), slide(6, 7), slide(4, 3)],
  },
  {
    id: 'flying',
    pieces: [[0, 1, 20], [3, 9, 11, 13, 15]],
    reserve: [0, 0],
    accepts: closesMill,
    done: ({ current }) => current.view.capturing,
  },
  {
    id: 'blocking',
    pieces: [[2, 5, 6, 9, 11, 15], [0, 1, 4, 7]],
    reserve: [0, 0],
    accepts: ({ result }) => result?.winner === 0,
    done: ({ current }) => current.result?.winner === 0,
  },
  {
    id: 'winning',
    pieces: [[1, 5, 8, 9, 11], [3, 13, 22]],
    reserve: [0, 0],
    accepts: closesMill,
    done: ({ current }) => current.result?.winner === 0,
  },
];

const U64 = (1n << 64n) - 1n;

/** The engine's position key. A mismatch makes `Engine.fromBytes` refuse the state. */
function positionKey(sets: readonly [number, number], reserve: Lesson['reserve']): bigint {
  const flying = 1n << 10n;
  const rest = BigInt(reserve[0]) | (BigInt(reserve[1]) << 4n) | flying;
  let z = BigInt(sets[0]) | (BigInt(sets[1]) << 24n) | (rest << 48n);
  z = (z + 0x9e3779b97f4a7c15n) & U64;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & U64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & U64;
  return z ^ (z >> 31n);
}

/** Loads a made-up position into the real engine through its saved-state format. */
export function openPosition(pieces: Lesson['pieces'], reserve: Lesson['reserve']): Timeline {
  const bits = (points: readonly number[]) => points.reduce((set, p) => set | (1 << p), 0);
  const sets = [bits(pieces[0]), bits(pieces[1])] as const;
  const data = new DataView(new ArrayBuffer(24));
  data.setUint8(0, 1);
  data.setUint8(1, 1);
  data.setUint32(2, sets[0], true);
  data.setUint32(6, sets[1], true);
  data.setUint8(10, reserve[0]);
  data.setUint8(11, reserve[1]);
  data.setBigUint64(16, positionKey(sets, reserve), true);
  return new Timeline(Engine.fromBytes('morris', new Uint8Array(data.buffer)));
}

const same = (a: MorrisMove, b: MorrisMove) => JSON.stringify(a) === JSON.stringify(b);

function playMove(timeline: Timeline, move: MorrisMove): boolean {
  const option = timeline.current.options.find((o) => same(o.move, move));
  return option !== undefined && timeline.play(option.code);
}

export function openLesson(lesson: Lesson, moves: readonly number[] = []): Timeline {
  const timeline = openPosition(lesson.pieces, lesson.reserve);
  for (const move of lesson.intro ?? []) playMove(timeline, move);
  for (const code of moves) timeline.play(code);
  return timeline;
}

/** Plays Graphite's turn, if it is one and the lesson goes on. */
export function answer(lesson: Lesson, timeline: Timeline): void {
  const graphite: Side = 1;
  if (timeline.current.player !== graphite || lesson.done(timeline)) return;
  if (lesson.replies?.some((move) => playMove(timeline, move))) return;
  const [first] = timeline.current.options;
  if (first) timeline.play(first.code);
}

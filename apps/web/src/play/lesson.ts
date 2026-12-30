import { Engine, type Side } from '@zeroluck/engine';
import type { Game } from './definition';
import { type Position, Timeline } from './timeline';

/**
 * A position on the real engine with one thing to learn from it. Its texts are
 * `learn.<id>`, `learn.<id>.text` and `learn.<id>.done`.
 */
export interface Lesson<V, M> {
  readonly id: string;
  /** The side of the learner. */
  readonly side: Side;
  /** A saved state, as the engine writes it. */
  readonly state: () => Uint8Array<ArrayBuffer>;
  /** Moves played before the learner takes over. */
  readonly intro?: readonly M[];
  /** Whether the learner's last action is what the lesson asks for. If not, it is taken back. */
  readonly accepts: (after: Position<V, M>) => boolean;
  readonly done: (timeline: Timeline<V, M>) => boolean;
  /** What the other side would like to answer, best first. Without one it finds its own answer. */
  readonly replies?: readonly M[];
}

export type AnyLesson = Lesson<unknown, unknown>;

function playMove(timeline: Timeline, move: unknown): boolean {
  const wanted = JSON.stringify(move);
  const option = timeline.current.options.find((o) => JSON.stringify(o.move) === wanted);
  return option !== undefined && timeline.play(option.code);
}

export function openLesson(game: Game, lesson: AnyLesson, moves: readonly number[] = []): Timeline {
  const timeline = new Timeline(game, Engine.fromBytes(game.id, lesson.state()));
  for (const move of lesson.intro ?? []) playMove(timeline, move);
  for (const code of moves) timeline.play(code);
  return timeline;
}

/** Plays the other side's turn, if it is one and the lesson goes on. */
export function answer(lesson: AnyLesson, timeline: Timeline): void {
  if (timeline.current.player === lesson.side || lesson.done(timeline)) return;
  if (lesson.replies?.some((move) => playMove(timeline, move))) return;
  const code = timeline.suggest();
  if (code !== undefined) timeline.play(code);
}

const U64 = (1n << 64n) - 1n;

/** The bit mixer of `game-core`. Some engines check that a state carries its own key. */
export function mix(seed: bigint): bigint {
  let z = (seed + 0x9e3779b97f4a7c15n) & U64;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & U64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & U64;
  return z ^ (z >> 31n);
}

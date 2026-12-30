import type { MorrisMove, MorrisView } from '@zeroluck/engine';
import { beforeAll, expect, test } from 'vitest';
import { EMPTY_HAND, tap, targetsOf } from '../../play/hand';
import { type AnyLesson, answer, openLesson } from '../../play/lesson';
import { startEngine } from '../../test/engine';
import { closedMill, TWELVE } from '../morris/Board';
import twelve from '.';

beforeAll(startEngine);

const lessonOf = (id: string): AnyLesson => {
  const lesson = twelve.lessons.find((l) => l.id === id);
  if (!lesson) throw new Error('missing lesson');
  return lesson;
};
const capture = (point: number) => (2 << 10) | point;
const slide = (from: number, to: number) => (1 << 10) | (from << 5) | to;

test('one piece closes three mills, all of them light up, and one capture follows', () => {
  const timeline = openLesson(twelve, lessonOf('several'), [0]);
  const { view, lastMove } = timeline.current;
  const lit = closedMill(view as MorrisView, lastMove as MorrisMove, TWELVE);
  expect([...lit].sort((a, b) => a - b)).toEqual([0, 1, 2, 6, 7, 8, 16]);
  expect(twelve.sound(timeline.current)).toBe('chime');
  expect(timeline.play(capture(3))).toBe(true);
  expect(timeline.current.player).toBe(1);
});

test('a diagonal mill protects its pieces', () => {
  const { current } = openLesson(twelve, lessonOf('capture'));
  expect(targetsOf(twelve, current, EMPTY_HAND)).toEqual(new Set([9]));
  expect(tap(twelve, current, EMPTY_HAND, 12)).toMatchObject({ type: 'refuse', hand: { notice: 'protected' } });
});

test('corners can be left along the diagonal', () => {
  const { current } = openLesson(twelve, lessonOf('moving'));
  expect(targetsOf(twelve, current, { ...EMPTY_HAND, picked: [8] })).toEqual(new Set([0, 9, 15, 16]));
});

test('the double mill works whichever pieces are taken', () => {
  const lesson = lessonOf('double');
  for (const victim of [4, 13, 19, 20, 22]) {
    const timeline = openLesson(twelve, lesson, [slide(0, 8), capture(victim)]);
    answer(lesson, timeline);
    expect(timeline.play(slide(8, 0))).toBe(true);
    expect((timeline.current.view as MorrisView).capturing).toBe(true);
  }
});

test('a full board is a draw, but a mill with the last piece goes on', () => {
  const lesson = lessonOf('full');
  expect(openLesson(twelve, lesson, [4, 14]).current.result).toEqual({ winner: null, reason: 'full' });
  const { result, view } = openLesson(twelve, lesson, [14, 4]).current;
  expect([result, (view as MorrisView).capturing]).toEqual([null, true]);
});

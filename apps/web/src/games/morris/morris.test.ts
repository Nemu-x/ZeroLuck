import type { MorrisMove, MorrisView } from '@zeroluck/engine';
import { Engine } from '@zeroluck/engine';
import { beforeAll, expect, test } from 'vitest';
import { EMPTY_HAND, tap, targetsOf } from '../../play/hand';
import { answer, openLesson } from '../../play/lesson';
import { Timeline, turnsOf } from '../../play/timeline';
import { startEngine } from '../../test/engine';
import morris from '.';
import { closedMill } from './Board';
import { stateOf } from './lessons';

beforeAll(startEngine);

const lessonOf = (id: string) => {
  const lesson = morris.lessons.find((l) => l.id === id);
  if (!lesson) throw new Error('missing lesson');
  return lesson;
};
const hold = (...picked: number[]) => ({ type: 'hold', hand: { ...EMPTY_HAND, picked } });
const refuse = (notice: string, ...picked: number[]) => ({ type: 'refuse', hand: { ...EMPTY_HAND, picked, notice } });

test('selects, moves, explains refusals', () => {
  const state = stateOf([[0, 1, 3, 15], [9, 13, 20, 22]], [0, 0]);
  const { current } = new Timeline(morris, Engine.fromBytes('morris', state));
  const lifted = { ...EMPTY_HAND, picked: [3] };
  expect(morris.prompt(current, [], 'standard')).toBe('move');
  expect(morris.prompt(current, [3], 'standard')).toBe('moveTo');
  expect(targetsOf(morris, current, EMPTY_HAND)).toEqual(new Set([0, 1, 3, 15]));
  expect(targetsOf(morris, current, lifted)).toEqual(new Set([2, 4, 11]));
  expect(tap(morris, current, EMPTY_HAND, 3)).toEqual(hold(3));
  expect(tap(morris, current, lifted, 3)).toEqual(hold());
  expect(tap(morris, current, lifted, 0)).toEqual(hold(0));
  expect(tap(morris, current, lifted, 2).type).toBe('play');
  expect(tap(morris, current, lifted, 23)).toEqual(refuse('unreachable', 3));
  expect(tap(morris, current, EMPTY_HAND, 9)).toEqual(refuse('not-yours'));
});

test('a mill protects its pieces', () => {
  const { current } = openLesson(morris, lessonOf('capture'));
  expect(morris.prompt(current, [], 'standard')).toBe('capture');
  expect(morris.sound(current)).toBe('chime');
  expect(targetsOf(morris, current, EMPTY_HAND)).toEqual(new Set([15]));
  expect(tap(morris, current, EMPTY_HAND, 10)).toEqual(refuse('protected'));
});

test('three pieces fly unless the variant forbids it', () => {
  const { current } = openLesson(morris, lessonOf('flying'));
  expect(morris.prompt(current, [], 'standard')).toBe('fly');
  expect(morris.prompt(current, [], 'no-flying')).toBe('move');
});

test('marks the closed mill and joins the capture to its turn', () => {
  // a7 b6 d7 d6 g7 closes the top row, then takes b6.
  const timeline = Timeline.replay(morris, 'standard', [0, 8, 1, 9, 2, (2 << 10) | 8]);
  const { view, lastMove } = timeline?.positions[5] ?? {};
  expect(closedMill(view as MorrisView, lastMove as MorrisMove)).toEqual([0, 1, 2]);
  expect(turnsOf(morris, timeline?.plies ?? []).map((t) => t.text)).toEqual(['a7', 'b6', 'd7', 'd6', 'g7xb6']);
});

test('the double mill works whichever pieces are taken', () => {
  const lesson = lessonOf('double');
  for (const victim of [4, 6, 12, 20, 22]) {
    const timeline = openLesson(morris, lesson);
    timeline.play((1 << 10) | (1 << 5) | 9);
    expect(timeline.play((2 << 10) | victim)).toBe(true);
    answer(lesson, timeline);
    expect(timeline.play((1 << 10) | (9 << 5) | 1)).toBe(true);
    expect((timeline.current.view as MorrisView).capturing).toBe(true);
  }
});

test('warns when the opponent can close a mill next, or may fly', () => {
  const warn = (game: typeof morris, graphite: number[], variant = 'standard', reserve: [number, number] = [0, 0]) => {
    const id = game === morris ? 'morris' : 'twelve-mens-morris';
    const timeline = new Timeline(game, Engine.fromBytes(id, stateOf([[10, 14, 19, 21], graphite], reserve)));
    return game.warning?.(timeline.current, variant);
  };
  // d7 and a7 wait for g7: a neighbour outside the mill can step in.
  expect(warn(morris, [0, 1, 3, 15])).toBe('mill');
  expect(warn(morris, [0, 1, 12, 22])).toBeUndefined();
  // From the hand, or by a jump, any piece can.
  expect(warn(morris, [0, 1, 12, 22], 'standard', [0, 1])).toBe('mill');
  expect(warn(morris, [0, 1, 12])).toBe('mill');
  expect(warn(morris, [0, 1, 12], 'no-flying')).toBeUndefined();
  expect(warn(morris, [0, 12, 22])).toBe('fly');
  expect(warn(morris, [0, 12, 22], 'no-flying')).toBeUndefined();
  // One's own mill comes first.
  expect(morris.warning?.(openLesson(morris, lessonOf('capture')).current, 'standard')).toBeUndefined();
});

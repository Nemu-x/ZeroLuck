import { describe, expect, test } from 'vitest';
import { GameClock, leftAfter, parseControl, PRESETS } from '../src/index';

const blitz = { initial: 180, increment: 2 };
const started = (control = blitz) => {
  const clock = new GameClock(control);
  clock.run(0);
  clock.act(10_000, 1, false);
  return clock;
};

test('the first turn is free, however long it takes and however many actions it has', () => {
  const clock = new GameClock(blitz);
  clock.run(0);
  expect(clock.running).toBeNull();
  expect(clock.left(99_000)).toEqual([180_000, 180_000]);
  clock.act(99_000, 0, false);
  expect(clock.running).toBeNull();
  clock.act(199_000, 1, false);
  expect(clock.lefts).toEqual([180_000, 180_000]);
  expect(clock.running).toBe(1);
  expect(clock.left(200_000)).toEqual([180_000, 179_000]);
});

test('the increment is earned by a whole turn, not by each action', () => {
  const clock = started();
  clock.act(15_000, 1, false);
  expect(clock.left(15_000)).toEqual([180_000, 175_000]);
  clock.act(18_000, 1, false);
  clock.act(20_000, 0, false);
  expect(clock.lefts).toEqual([180_000, 175_000, 172_000, 172_000]);
  expect(clock.running).toBe(0);
});

test('the action that ends the game earns nothing', () => {
  const clock = started();
  clock.act(15_000, 0, true);
  expect(clock.lefts.at(-1)).toBe(175_000);
});

test('time follows the clock on the wall, whether anybody looks or not', () => {
  const often = started();
  const never = started();
  for (let now = 10_000; now < 100_000; now += 16) often.left(now);
  expect(often.left(100_000)).toEqual(never.left(100_000));
  expect(never.left(100_000)).toEqual([180_000, 90_000]);
});

test('stops while paused and goes on from there', () => {
  const clock = started();
  clock.pause(20_000);
  expect(clock.running).toBeNull();
  expect(clock.left(500_000)).toEqual([180_000, 170_000]);
  clock.run(500_000);
  clock.run(501_000);
  expect(clock.left(502_000)).toEqual([180_000, 168_000]);
});

test('says when time is up and for how long', () => {
  const clock = started();
  expect(clock.overrun(189_999)).toBeNull();
  expect(clock.overrun(190_000)).toBe(0);
  expect(clock.overrun(195_000)).toBe(5_000);
  expect(clock.left(195_000)).toEqual([180_000, 0]);
  expect(new GameClock(blitz).overrun(1e9)).toBeNull();
});

test('going back restores both clocks of that moment', () => {
  const clock = started();
  clock.act(20_000, 0, false);
  clock.act(50_000, 1, false);
  clock.rewind(60_000, { movers: [0, 1], next: 0 });
  expect(clock.left(60_000)).toEqual([180_000, 172_000]);
  expect(clock.left(61_000)).toEqual([179_000, 172_000]);
  expect(clock.lefts).toHaveLength(2);
  clock.rewind(70_000, { movers: [], next: 0 });
  expect(clock.running).toBeNull();
  expect(clock.left(80_000)).toEqual([180_000, 180_000]);
});

test('is saved in the middle of a thought and goes on from there', () => {
  const clock = started();
  clock.act(20_000, 0, false);
  const { control, ...saved } = JSON.parse(JSON.stringify(clock.save(23_500))) as ReturnType<GameClock['save']>;
  const later = new GameClock(control, { movers: [0, 1], next: 0 }, saved);
  expect(later.running).toBeNull();
  later.run(5);
  expect(later.left(1_005)).toEqual([175_500, 172_000]);
  expect(later.view(1_005)).toMatchObject({ running: 0, at: 1_005 });
});

describe('claims of a player elsewhere', () => {
  test('are believed, and the difference is reported', () => {
    const clock = started();
    // Ten seconds passed here, eight there: the rest was the way.
    expect(clock.act(20_000, 0, false, 174_000)).toBe(2_000);
    expect(clock.left(20_000)).toEqual([180_000, 174_000]);
  });

  test('never add time', () => {
    const clock = started();
    clock.act(20_000, 0, false, 999_000);
    expect(clock.lefts.at(-1)).toBe(182_000);
    clock.pause(20_000);
    clock.adjust(1, 999_000);
    expect(clock.left(20_000)[1]).toBe(182_000);
    clock.adjust(1, 9_000);
    expect(clock.left(20_000)[1]).toBe(9_000);
  });
});

test('finds the clocks of any earlier position', () => {
  const movers = [0, 1, 1, 0];
  const lefts = [180_000, 170_000, 160_000, 150_000];
  expect(leftAfter(blitz, movers, lefts, 0)).toEqual([180_000, 180_000]);
  expect(leftAfter(blitz, movers, lefts, 2)).toEqual([180_000, 170_000]);
  expect(leftAfter(blitz, movers, lefts)).toEqual([150_000, 160_000]);
});

test('accepts sensible time controls only', () => {
  for (const control of PRESETS) expect(parseControl({ ...control, extra: 1 })).toEqual(control);
  for (const bad of [
    null,
    '3+2',
    {},
    { initial: 59, increment: 0 },
    { initial: 10_801, increment: 0 },
    { initial: 180, increment: 61 },
    { initial: 180, increment: -1 },
    { initial: 180.5, increment: 0 },
    { initial: '180', increment: 0 },
  ]) {
    expect(parseControl(bad)).toBeNull();
  }
});

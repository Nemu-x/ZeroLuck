import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { GameClock, isLeft } from '../src/index';

const control = fc.record({ initial: fc.integer({ min: 60, max: 10_800 }), increment: fc.nat(60) });
const step = fc.record({
  /** Milliseconds, with the fractions a real clock has. */
  wait: fc.double({ min: 0, max: 60_000, noNaN: true }),
  /** The same player acts again, as after closing a mill. */
  again: fc.boolean(),
  pause: fc.boolean(),
  claim: fc.option(fc.nat(0xffff_ffff), { nil: undefined }),
});

test('time is never made up, whatever is claimed', () => {
  fc.assert(
    fc.property(control, fc.array(step, { maxLength: 60 }), (c, steps) => {
      const clock = new GameClock(c);
      let now = 1000;
      let next = 0;
      const turns = [0, 0];
      clock.run(now);
      for (const { wait, again, pause, claim } of steps) {
        now += wait;
        if (pause) {
          const before = clock.left(now);
          clock.pause(now);
          now += 5000;
          expect(clock.left(now)).toEqual(before);
          clock.run(now);
        }
        const mover = next;
        if (!again) {
          next = 1 - next;
          turns[mover] = (turns[mover] ?? 0) + 1;
        }
        const waiting = clock.left(now)[1 - mover];
        clock.act(now, next, false, claim);
        const left = clock.left(now);
        expect(left.every(isLeft)).toBe(true);
        expect(left[1 - mover]).toBe(waiting);
        for (const side of [0, 1] as const) {
          expect(left[side]).toBeLessThanOrEqual((c.initial + c.increment * (turns[side] ?? 0)) * 1000);
        }
      }
    }),
    { numRuns: 300 },
  );
});

test('a saved clock goes on where it was', () => {
  fc.assert(
    fc.property(control, fc.array(step, { minLength: 1, maxLength: 30 }), (c, steps) => {
      const clock = new GameClock(c);
      const movers: number[] = [];
      let now = 0;
      let next = 0;
      clock.run(now);
      for (const { wait, again } of steps) {
        now += wait;
        movers.push(next);
        if (!again) next = 1 - next;
        clock.act(now, next, false);
      }
      now += 700;
      const saved = JSON.parse(JSON.stringify(clock.save(now))) as ReturnType<GameClock['save']>;
      const restored = new GameClock(c, { movers, next }, saved);
      expect(restored.save(0)).toEqual(saved);
      restored.run(50);
      clock.run(now);
      expect(restored.left(50)).toEqual(saved.left);
    }),
    { numRuns: 300 },
  );
});

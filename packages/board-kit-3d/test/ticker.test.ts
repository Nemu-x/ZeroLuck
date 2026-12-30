import { expect, test, vi } from 'vitest';
import { Ticker } from '../src/ticker';

test('asks for frames only while something runs', () => {
  const frame = vi.fn();
  const ticker = new Ticker(frame);
  const seen: number[] = [];
  const done = vi.fn();
  ticker.run('a', { duration: 0.05, apply: (t) => seen.push(t), done });
  expect(frame).toHaveBeenCalledTimes(1);
  // The first delta after a pause is ignored.
  for (let i = 0; i < 5; i++) ticker.tick(i === 0 ? 60 : 0.02);
  expect(done).toHaveBeenCalledTimes(1);
  expect(seen[0]).toBeLessThan(0.5);
  expect(seen.at(-1)).toBe(1);
  expect(ticker.busy).toBe(false);
  const calls = frame.mock.calls.length;
  ticker.tick(0.02);
  expect(frame).toHaveBeenCalledTimes(calls);
});

test('zero duration applies at once and replaces what ran before', () => {
  const ticker = new Ticker(() => undefined);
  let value = 0;
  ticker.run('a', { duration: 1, apply: () => (value = -1) });
  ticker.run('a', { duration: 0, apply: (t) => (value = t) });
  expect(value).toBe(1);
  expect(ticker.busy).toBe(false);
});

import { expect, test, vi } from 'vitest';
import { paced } from '../src/pace';

test('frames follow the screen unless they are limited', () => {
  vi.useFakeTimers();
  const free = vi.fn();
  const frames = paced(free, null);
  frames.request();
  frames.request();
  expect(free).toHaveBeenCalledTimes(2);

  // Something that moves asks for the next frame while it draws one.
  const draw = vi.fn(() => limited.request());
  const limited = paced(draw, 30);
  limited.request();
  limited.request();
  vi.advanceTimersByTime(1000);
  expect(draw.mock.calls.length).toBeGreaterThan(25);
  expect(draw.mock.calls.length).toBeLessThanOrEqual(40);
  const before = draw.mock.calls.length;
  limited.stop();
  vi.advanceTimersByTime(1000);
  expect(draw).toHaveBeenCalledTimes(before);
  vi.useRealTimers();
});

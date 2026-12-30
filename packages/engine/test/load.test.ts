import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadEngine } from '../src/load';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test('a dropped connection is tried again', async () => {
  const load = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(null);
  const done = loadEngine(load);
  await vi.runAllTimersAsync();
  await done;
  expect(load).toHaveBeenCalledTimes(2);
});

test('it reports the error when nothing helps', async () => {
  const load = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  const done = expect(loadEngine(load)).rejects.toThrow('Failed to fetch');
  await vi.runAllTimersAsync();
  await done;
  expect(load).toHaveBeenCalledTimes(3);
});

import { describe, expect, test, vi } from 'vitest';
import { AiCancelled, AiClient, AiFailed, analyse, budgetOf, type Level, type WorkerLike } from '../src/index';
import type { ThinkRequest } from '../src/protocol';

class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  onmessageerror: WorkerLike['onmessageerror'] = null;
  terminate = vi.fn();
  requests: ThinkRequest[] = [];
  postMessage(request: ThinkRequest) {
    this.requests.push(request);
  }
  answer(data: unknown) {
    this.onmessage?.call(this as never, { data } as MessageEvent);
  }
  crash() {
    this.onerror?.call(this as never, { message: 'boom' } as ErrorEvent);
  }
}

function setup() {
  const workers: FakeWorker[] = [];
  const client = new AiClient(() => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker;
  });
  const worker = (i: number) => workers[i] as FakeWorker;
  return { client, workers, worker, think: () => client.think('morris', new Uint8Array(), 1) };
}

describe('an analysis', () => {
  const begin = () => {
    const worker = new FakeWorker();
    const stop = new AbortController();
    const onStep = vi.fn();
    const game = { game: 'morris', variant: 'standard', moves: [4, 5] };
    const done = analyse(game, { signal: stop.signal, onStep, spawn: () => worker });
    return { worker, stop, onStep, done };
  };

  test('comes from the last position to the first and ends its worker', async () => {
    const { worker, onStep, done } = begin();
    worker.answer({ ply: 2, best: null, share: 1 });
    worker.answer({ ply: 1, best: 5, share: 0.99996 });
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.answer({ ply: 0, best: 4, share: 0.5 });
    expect(await done).toEqual({ shares: [500, 999, 1000], best: [4, 5, null] });
    expect(onStep.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]]);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  test('can be cancelled', async () => {
    const { worker, stop, done } = begin();
    worker.answer({ ply: 2, best: null, share: 1 });
    stop.abort();
    await expect(done).rejects.toBeInstanceOf(AiCancelled);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  test('fails when the worker crashes, reports an error or falls silent', async () => {
    vi.useFakeTimers();
    for (const trouble of [
      (w: FakeWorker) => w.crash(),
      (w: FakeWorker) => w.answer({ error: 'illegal move' }),
      () => vi.advanceTimersByTime(30_000),
    ]) {
      const { worker, done } = begin();
      trouble(worker);
      await expect(done).rejects.toBeInstanceOf(AiFailed);
      expect(worker.terminate).toHaveBeenCalledOnce();
    }
    vi.useRealTimers();
  });
});

test('keeps one worker for consecutive searches', async () => {
  const { workers, worker, think } = setup();
  const first = think();
  worker(0).answer({ id: 1, move: 7 });
  expect(await first).toBe(7);
  const second = think();
  worker(0).answer({ id: 1, move: 7 });
  worker(0).answer({ id: 2, move: 9 });
  expect(await second).toBe(9);
  expect(workers).toHaveLength(1);
});

test('a new request cancels the old one and ignores its late answer', async () => {
  const { worker, think } = setup();
  const first = think();
  const second = think();
  await expect(first).rejects.toBeInstanceOf(AiCancelled);
  expect(worker(0).terminate).toHaveBeenCalled();
  worker(0).answer({ id: 2, move: 1 });
  worker(1).answer({ id: 2, move: 5 });
  expect(await second).toBe(5);
});

test('restarts once after a crash, then gives up', async () => {
  const { workers, worker, think } = setup();
  const saved = think();
  worker(0).crash();
  worker(1).answer({ id: 1, move: 3 });
  expect(await saved).toBe(3);

  const lost = think();
  worker(1).crash();
  worker(2).answer({ id: 2, error: 'no move' });
  await expect(lost).rejects.toBeInstanceOf(AiFailed);
  expect(workers).toHaveLength(3);
});

test('restarts a worker that never answers', async () => {
  vi.useFakeTimers();
  const { worker, think } = setup();
  const move = think();
  vi.advanceTimersByTime(20_000);
  worker(1).answer({ id: 1, move: 4 });
  expect(await move).toBe(4);
  vi.useRealTimers();
});

test('dispose terminates the worker and settles the request', async () => {
  const { client, worker, think } = setup();
  const move = think();
  client.dispose();
  await expect(move).rejects.toBeInstanceOf(AiCancelled);
  expect(worker(0).terminate).toHaveBeenCalled();
});

const LEVEL_NUMBERS: readonly Level[] = [1, 2, 3, 4, 5];

test.each([
  ['3+2', 180, 2],
  ['5+3', 300, 3],
  ['30+0', 1_800, 0],
  ['1+0', 60, 0],
])('with %s the computer never runs out of time, even if every turn has many actions', (_, initial, increment) => {
  for (const level of LEVEL_NUMBERS) {
    for (const actions of [1, 2, 8]) {
      let left = initial * 1_000;
      for (let turn = 0; turn < (increment ? 400 : 60); turn++) {
        for (let i = 0; i < actions; i++) left -= budgetOf(level, left, increment * 1_000).spend;
        expect(left).toBeGreaterThan(0);
        left += increment * 1_000;
      }
    }
  }
});

test('levels think as usual while there is time', () => {
  for (const level of LEVEL_NUMBERS) expect(budgetOf(level, 600_000, 5_000).scale).toBe(1);
  // The three lower ones do so in the fastest preset too, and nearly to its end.
  for (const level of [1, 2, 3] as const) expect(budgetOf(level, 20_000, 2_000).scale).toBe(1);
  expect(budgetOf(5, 180_000, 2_000).scale).toBeCloseTo(0.69, 2);
  expect(budgetOf(5, 5_000, 2_000).scale).toBeLessThan(0.1);
});

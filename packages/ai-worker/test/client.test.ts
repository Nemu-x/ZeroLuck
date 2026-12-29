import { expect, test, vi } from 'vitest';
import { AiCancelled, AiClient, AiFailed, type WorkerLike } from '../src/index';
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

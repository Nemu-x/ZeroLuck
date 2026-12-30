import { LEVELS, type Level } from './levels';
import type { ThinkRequest, ThinkResponse } from './protocol';

export type WorkerLike = Pick<
  Worker,
  'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'
>;

export class AiCancelled extends Error {}
export class AiFailed extends Error {}

interface Job {
  request: ThinkRequest;
  retries: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  resolve: (move: number) => void;
  reject: (error: Error) => void;
}

export const startWorker = (): WorkerLike =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

/** Far beyond the longest thinking time: a worker silent for this long hangs. */
export const HUNG_MS = 20_000;

/**
 * Runs one search at a time. A search blocks its worker, so cancelling means
 * terminating it; the next request starts a fresh one.
 */
export class AiClient {
  #worker: WorkerLike | null = null;
  #job: Job | null = null;
  #lastId = 0;
  readonly #spawn: () => WorkerLike;

  constructor(spawn: () => WorkerLike = startWorker) {
    this.#spawn = spawn;
  }

  /** Rejects with `AiCancelled`, or with `AiFailed` if a restarted worker fails too. */
  think(game: string, state: Uint8Array, level: Level, timeScale = 1): Promise<number> {
    this.cancel();
    return new Promise((resolve, reject) => {
      const request = { id: ++this.#lastId, game, state, level: LEVELS[level], timeScale };
      this.#job = { request, retries: 1, timer: undefined, resolve, reject };
      this.#send(this.#job);
    });
  }

  cancel(): void {
    const job = this.#take();
    if (!job) return;
    this.dispose();
    job.reject(new AiCancelled('cancelled'));
  }

  /** Stops everything. The client can be used again and will start a new worker. */
  dispose(): void {
    this.#worker?.terminate();
    this.#worker = null;
    this.#take()?.reject(new AiCancelled('stopped'));
  }

  #take(): Job | null {
    const job = this.#job;
    this.#job = null;
    clearTimeout(job?.timer);
    return job;
  }

  #send(job: Job): void {
    clearTimeout(job.timer);
    job.timer = setTimeout(() => this.#crashed('timeout'), HUNG_MS);
    try {
      this.#worker ??= this.#connect();
      this.#worker.postMessage(job.request);
    } catch (error) {
      this.#crashed(String(error));
    }
  }

  #connect(): WorkerLike {
    const worker = this.#spawn();
    const current = () => worker === this.#worker;
    worker.onmessage = ({ data }: MessageEvent<ThinkResponse>) => {
      if (!current() || data.id !== this.#job?.request.id) return;
      if ('error' in data) this.#crashed(data.error);
      else this.#take()?.resolve(data.move);
    };
    worker.onerror = (event) => {
      if (current()) this.#crashed(event.message);
    };
    worker.onmessageerror = () => {
      if (current()) this.#crashed('unreadable message');
    };
    return worker;
  }

  #crashed(why: string): void {
    this.#worker?.terminate();
    this.#worker = null;
    const job = this.#job;
    if (!job) return;
    if (job.retries-- > 0) this.#send(job);
    else this.#take()?.reject(new AiFailed(why));
  }
}

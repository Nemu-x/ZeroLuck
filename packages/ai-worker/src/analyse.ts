import { AiCancelled, AiFailed, HUNG_MS, startWorker, type WorkerLike } from './client';
import type { JudgeRequest, JudgeResponse } from './protocol';

/** What the engine thinks of every position, the start included. */
export interface Judgements {
  /** The points the first player can expect, in thousandths. Only 0 and 1000 are certain. */
  readonly shares: readonly number[];
  /** The move the engine prefers. Null once the game is over. */
  readonly best: readonly (number | null)[];
}

export interface AnalyseOptions {
  readonly signal?: AbortSignal;
  /** Called after each position. */
  readonly onStep?: (done: number, total: number) => void;
  readonly spawn?: () => WorkerLike;
}

/** An estimate stays an estimate, however sure the engine is. */
const thousandths = (share: number) =>
  share === 0 || share === 1 ? share * 1000 : Math.min(999, Math.max(1, Math.round(share * 1000)));

/**
 * Goes through a finished game in a worker of its own, which ends with it. Rejects
 * with `AiCancelled` once the signal is aborted, or with `AiFailed`.
 */
export function analyse(game: JudgeRequest, options: AnalyseOptions = {}): Promise<Judgements> {
  const { signal, onStep, spawn = startWorker } = options;
  const total = game.moves.length + 1;
  const shares: number[] = [];
  const best: (number | null)[] = [];
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new AiCancelled('cancelled'));
    const worker = spawn();
    let timer: ReturnType<typeof setTimeout>;
    const end = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      worker.terminate();
    };
    const fail = (why: string) => {
      end();
      reject(new AiFailed(why));
    };
    const cancel = () => {
      end();
      reject(new AiCancelled('cancelled'));
    };
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => fail('timeout'), HUNG_MS);
    };
    signal?.addEventListener('abort', cancel);
    worker.onmessage = ({ data }: MessageEvent<JudgeResponse>) => {
      if ('error' in data) return fail(data.error);
      wait();
      // The last position comes first.
      shares.unshift(thousandths(data.share));
      best.unshift(data.best);
      onStep?.(shares.length, total);
      if (data.ply > 0) return;
      end();
      resolve({ shares, best });
    };
    worker.onerror = (event) => fail(event.message);
    worker.onmessageerror = () => fail('unreadable message');
    wait();
    worker.postMessage(game);
  });
}

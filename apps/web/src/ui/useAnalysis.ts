import { AiCancelled, analyse } from '@zeroluck/ai-worker';
import { analysisLimit } from '@zeroluck/engine';
import { type Analysis, ANALYSIS_VERSION, type GameRecord } from '@zeroluck/storage';
import { useEffect, useRef, useState } from 'react';
import { store } from '../app/services';

export type Review =
  | { readonly step: 'none' | 'failed' }
  | { readonly step: 'running'; readonly done: number; readonly total: number }
  | { readonly step: 'ready'; readonly analysis: Analysis };

export interface ReviewControl {
  readonly review: Review;
  readonly start: () => void;
  readonly cancel: () => void;
}

const NONE: Review = { step: 'none' };

/** An engine that looks less or further would say something else, so old results do not count. */
const usable = ({ game, analysis }: GameRecord): Analysis | null =>
  analysis?.nodes === analysisLimit(game) ? analysis : null;

/**
 * The analysis of a finished game. A game that is still going on, above all one
 * against somebody online, never gets one.
 */
export function useAnalysis(record: GameRecord): ReviewControl {
  const { id, game, variant, moves } = record;
  const over = record.result !== null;
  const [known, setKnown] = useState<{ readonly id: string; readonly review: Review }>({ id, review: NONE });
  const running = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!over) return;
    let active = true;
    // The copy on the disk may know more than the one on the table.
    void store.load(id).then((saved) => {
      const analysis = saved && usable(saved);
      if (active && analysis) setKnown({ id, review: { step: 'ready', analysis } });
    });
    return () => {
      active = false;
      running.current?.abort();
      running.current = null;
    };
  }, [id, over]);

  const start = () => {
    if (!over || running.current) return;
    const stop = new AbortController();
    running.current = stop;
    const show = (review: Review) => {
      if (running.current === stop) setKnown({ id, review });
    };
    show({ step: 'running', done: 0, total: moves.length + 1 });
    analyse(
      { game, variant, moves },
      { signal: stop.signal, onStep: (done, total) => show({ step: 'running', done, total }) },
    ).then(
      (found) => {
        const analysis = { v: ANALYSIS_VERSION, nodes: analysisLimit(game), ...found } as const;
        show({ step: 'ready', analysis });
        if (running.current === stop) running.current = null;
        void store.annotate(id, analysis);
      },
      (error: unknown) => {
        show(error instanceof AiCancelled ? NONE : { step: 'failed' });
        if (running.current === stop) running.current = null;
      },
    );
  };
  const cancel = () => running.current?.abort();
  return { review: over && known.id === id ? known.review : NONE, start, cancel };
}

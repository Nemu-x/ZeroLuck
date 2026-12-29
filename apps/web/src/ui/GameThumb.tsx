import type { GameRecord } from '@zeroluck/storage';
import { Suspense, use, useMemo } from 'react';
import { engineReady } from '../app/services';
import { rebuild } from '../morris/timeline';
import { Diagram } from './Board2D';

const EMPTY = { points: Array<number>(24).fill(0), reserve: [9, 9], capturing: false } as const;

function Current({ record }: { record: GameRecord }) {
  use(engineReady());
  const view = useMemo(() => rebuild(record)?.current.view ?? EMPTY, [record]);
  return <Diagram view={view} />;
}

/** The latest position of a saved game. */
export function GameThumb({ record }: { record: GameRecord }) {
  return (
    <span className="thumb">
      <Suspense fallback={<Diagram view={EMPTY} />}>
        <Current record={record} />
      </Suspense>
    </span>
  );
}

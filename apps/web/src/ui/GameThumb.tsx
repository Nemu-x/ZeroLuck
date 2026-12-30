import type { GameRecord } from '@zeroluck/storage';
import { Suspense, useMemo } from 'react';
import { useGame } from '../app/game';
import { cardOf } from '../games';
import { latestView } from '../play/timeline';
import { Fallback } from './Fallback';
import { Mark } from './icons';
import { WithGame } from './WithGame';

function Current({ record: { variant, moves } }: { record: GameRecord }) {
  const { game } = useGame();
  const view = useMemo(() => latestView(game, variant, moves), [game, variant, moves]);
  return <game.Diagram view={view} />;
}

/** The latest position of a saved game. */
export function GameThumb({ record }: { record: GameRecord }) {
  return (
    <span className="thumb">
      {cardOf(record.game) ? (
        <Fallback to={<Mark />}>
          <Suspense fallback={null}>
            <WithGame id={record.game}>
              <Current record={record} />
            </WithGame>
          </Suspense>
        </Fallback>
      ) : (
        <Mark />
      )}
    </span>
  );
}

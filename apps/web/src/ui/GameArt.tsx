import { Suspense } from 'react';
import { cardOf } from '../games';
import { Fallback } from './Fallback';

/** The picture of a game in the library. Its place is kept while it loads. */
export function GameArt({ id }: { id: string }) {
  const Art = cardOf(id)?.Art;
  return (
    <div className="art">
      {Art && (
        <Fallback to={null}>
          <Suspense fallback={null}>
            <Art />
          </Suspense>
        </Fallback>
      )}
    </div>
  );
}

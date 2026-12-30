import type { Side } from '@zeroluck/engine';
import type { ReactNode } from 'react';
import { useGame } from '../app/game';

/** What a game may show beside a player's name: pieces in hand and pieces captured. */
export const TrayBox = ({ children }: { children: ReactNode }) => <div className="seat-counts">{children}</div>;

/** A row of dots, or a number with a piece where the dots would not fit. */
export function InHand({ count, of, side }: { count: number; of: number; side: Side }) {
  const { t, game } = useGame();
  if (count === 0) return null;
  const label = t('player.inHand', { count });
  if (of > 9) {
    return (
      <span className="tally" role="img" aria-label={label}>
        <game.Piece side={side} />
        <b>{count}</b>
      </span>
    );
  }
  return (
    <span className="pips" role="img" aria-label={label}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < count ? `pip side-${side}` : 'pip'} />
      ))}
    </span>
  );
}

/** Captured pieces, overlapping. With `of` it also shows how many are needed. */
export function Captured({ count, of, children }: { count: number; of?: number; children: ReactNode }) {
  const { t } = useGame();
  if (count === 0 && !of) return null;
  if (count > 9) {
    return (
      <span className="tally" role="img" aria-label={t('player.captured', { count })}>
        {children}
        <b>{count}</b>
      </span>
    );
  }
  return (
    <span className="captured" role="img" aria-label={t('player.captured', { count })}>
      {Array.from({ length: Math.max(count, of ?? 0) }, (_, i) => (
        <i key={i} className={i < count ? '' : 'missing'}>
          {children}
        </i>
      ))}
    </span>
  );
}

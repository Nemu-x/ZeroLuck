import type { Invite } from '@zeroluck/network/invite';
import type { Room } from '@zeroluck/storage';
import { useEffect, useState } from 'react';
import { newId, rooms, store } from '../app/services';
import { playSound } from '../app/sound';
import type { Game } from '../play/definition';
import { claimRoom } from './claim';
import { OnlineGame } from './game';

export type Opening =
  | { readonly step: 'opening' | 'elsewhere' | 'outdated' | 'broken' }
  | { readonly step: 'open'; readonly game: OnlineGame };

/** How long a returning page waits for the match to recover by itself. */
const RECOVERY_MS = 8_000;

/** Phones freeze pages in the background, and networks change. Enter the room again if needed. */
function reviveOnReturn(game: OnlineGame): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    clearTimeout(timer);
    if (document.visibilityState !== 'visible') return;
    timer = setTimeout(() => {
      const { status } = game.getState().match;
      if (status === 'reconnecting' || status === 'waiting' || status === 'failed') void game.retry();
    }, RECOVERY_MS);
  };
  const leaving = () => {
    if (document.visibilityState === 'hidden') game.keep();
  };
  document.addEventListener('visibilitychange', leaving);
  addEventListener('pagehide', game.keep);
  document.addEventListener('visibilitychange', check);
  addEventListener('online', check);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', leaving);
    removeEventListener('pagehide', game.keep);
    document.removeEventListener('visibilitychange', check);
    removeEventListener('online', check);
  };
}

/** The match began under rules this version no longer has. */
function isOutdated(game: Game, { session }: Room): boolean {
  const saved = session as { rulesetVersion?: unknown } | null;
  return saved !== null && saved.rulesetVersion !== game.ruleset;
}

/** Connects while `active` and leaves the room when the page is left. */
export function useOnlineGame(
  definition: Game,
  { roomId, secret }: Invite,
  active: boolean,
): { opening: Opening; takeOver: () => void } {
  const [opening, setOpening] = useState<Opening>({ step: 'opening' });
  /** Counts how often this tab was told to take the match from another one. */
  const [takeovers, setTakeovers] = useState(0);

  useEffect(() => {
    if (!active) return;
    let left = false;
    let game: OnlineGame | null = null;
    let forget: (() => void) | null = null;
    let release: (value?: unknown) => void = () => undefined;
    const released = new Promise((resolve) => (release = resolve));

    const leave = () => {
      left = true;
      forget?.();
      // The next visit may only begin once this one has let go of the room.
      void (game?.stop() ?? Promise.resolve()).finally(release);
    };
    const open = async () => {
      const { createTransport } = await import('./transport');
      const onLost = () => {
        if (left) return;
        leave();
        setOpening({ step: 'elsewhere' });
      };
      const claimed = await claimRoom(roomId, { steal: takeovers > 0, released, onLost });
      if (left) return;
      if (!claimed) return setOpening({ step: 'elsewhere' });
      const room = rooms.get(roomId) ?? {
        v: 1,
        roomId,
        secret,
        gameId: definition.id,
        hosting: null,
        session: null,
        game: null,
        round: 0,
        archived: false,
        updatedAt: Date.now(),
      };
      if (isOutdated(definition, room)) return setOpening({ step: 'outdated' });
      game = OnlineGame.open(definition, room, createTransport({ roomId, secret }), {
        rooms,
        archive: (record) => store.save(record),
        newId,
        onEvent: playSound,
      });
      forget = reviveOnReturn(game);
      setOpening({ step: 'open', game });
      await game.start();
    };
    open().catch((error: unknown) => {
      console.error(error);
      if (!left) setOpening({ step: 'broken' });
    });
    return () => {
      if (!left) leave();
    };
  }, [definition, roomId, secret, active, takeovers]);

  return {
    opening,
    takeOver: () => {
      setOpening({ step: 'opening' });
      setTakeovers((n) => n + 1);
    },
  };
}

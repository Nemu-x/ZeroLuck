import { type ReactNode, use, useMemo } from 'react';
import { GameContext, gameTranslate } from '../app/game';
import { useI18n } from '../app/i18n';
import { gameName } from '../app/labels';
import { engineReady } from '../app/services';
import { loadGame } from '../games';

/** Provides a game to everything inside. Suspends until its code and the engine are there. */
export function WithGame({ id, children }: { id: string; children: ReactNode }) {
  const { locale } = useI18n();
  const wait = loadGame(id);
  const engine = engineReady();
  const game = use(wait);
  use(engine);
  const value = useMemo(() => ({ game, name: gameName(id, locale), t: gameTranslate(game, locale) }), [game, id, locale]);
  return <GameContext value={value}>{children}</GameContext>;
}

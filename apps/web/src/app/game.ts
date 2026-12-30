import type { Locale } from '@zeroluck/localization';
import { createTranslate, type GameTranslate } from '@zeroluck/localization';
import { createContext, useContext } from 'react';
import type { Game } from '../play/definition';

export interface GameContextValue {
  readonly game: Game;
  readonly name: string;
  /** Knows the common texts and those of the game. */
  readonly t: GameTranslate;
}

export const GameContext = createContext<GameContextValue | null>(null);

/** The game this part of the page is about. */
export function useGame(): GameContextValue {
  const value = useContext(GameContext);
  if (!value) throw new Error('no game here');
  return value;
}

const translators = new WeakMap<Game, Partial<Record<Locale, GameTranslate>>>();
export function gameTranslate(game: Game, locale: Locale): GameTranslate {
  const known = translators.get(game) ?? {};
  translators.set(game, known);
  return (known[locale] ??= createTranslate(locale, game.texts[locale]));
}

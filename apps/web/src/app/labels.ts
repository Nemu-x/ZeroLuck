import type { GameTranslate, Locale, Translate } from '@zeroluck/localization';
import type { GameRecord, GameResult } from '@zeroluck/storage';
import { cardOf } from '../games';
import { computerIn } from './services';

/** The name of a game, or its id if this version does not know it. */
export const gameName = (id: string, locale: Locale): string => cardOf(id)?.name[locale] ?? id;

export const sideName = (t: GameTranslate, side: 0 | 1): string => t(side === 0 ? 'side.first' : 'side.second');

export function opponentLabel(t: Translate, record: GameRecord): string {
  const computer = computerIn(record.seats);
  if (record.seats.some((s) => s.kind === 'remote')) return t('games.online');
  if (!computer) return t('games.shared');
  return t('games.against', { level: t(`level.${computer.level}`) });
}

export function resultTitle(t: GameTranslate, record: GameRecord, result: GameResult): string {
  if (result.winner === null) return t('result.draw');
  const winner = record.seats[result.winner].kind;
  if (winner === 'remote') return t('result.opponent.won');
  if (winner === 'computer') return t('result.you.lost');
  if (record.seats.some((s) => s.kind !== 'human')) return t('result.you.won');
  return t(result.winner === 0 ? 'result.first.won' : 'result.second.won');
}

export const resultReason = (t: GameTranslate, { reason }: GameResult): string => t(`result.${reason}`);

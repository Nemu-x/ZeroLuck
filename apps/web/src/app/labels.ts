import type { TimeControl } from '@zeroluck/clock';
import type { GameTranslate, Locale, Translate } from '@zeroluck/localization';
import type { GameRecord, GameResult } from '@zeroluck/storage';
import { cardOf } from '../games';
import { computerIn, isWatched } from './services';

/** The name of a game, or its id if this version does not know it. */
export const gameName = (id: string, locale: Locale): string => cardOf(id)?.name[locale] ?? id;

export const sideName = (t: GameTranslate, side: 0 | 1): string => t(side === 0 ? 'side.first' : 'side.second');

export function opponentLabel(t: Translate, record: GameRecord): string {
  const computer = computerIn(record.seats);
  if (isWatched(record.seats)) {
    const [first, second] = record.seats.map((s) => (s.kind === 'computer' ? t(`level.${s.level}`) : ''));
    return t('games.watched', { first: first ?? '', second: second ?? '' });
  }
  if (record.seats.some((s) => s.kind === 'remote')) return t('games.online');
  if (!computer) return t('games.shared');
  return t('games.against', { level: t(`level.${computer.level}`) });
}

/** Such as 5+3: minutes for the game and seconds for every turn. */
export const controlLabel = ({ initial, increment }: TimeControl): string => `${initial / 60}+${increment}`;

export function resultTitle(t: GameTranslate, record: GameRecord, result: GameResult): string {
  if (result.winner === null) return t('result.draw');
  if (isWatched(record.seats)) return t(result.winner === 0 ? 'result.first.won' : 'result.second.won');
  const winner = record.seats[result.winner].kind;
  if (winner === 'remote') return t('result.opponent.won');
  if (winner === 'computer') return t('result.you.lost');
  if (record.seats.some((s) => s.kind !== 'human')) return t('result.you.won');
  return t(result.winner === 0 ? 'result.first.won' : 'result.second.won');
}

export function resultReason(t: GameTranslate, { seats }: GameRecord, { winner, reason }: GameResult): string {
  if (reason !== 'time' || winner === null) return t(`result.${reason}`);
  const loser = winner === 0 ? 1 : 0;
  if (seats.every((s) => s.kind === 'human')) return t('result.time.side', { side: sideName(t, loser) });
  return t(`result.time.${seats[loser].kind}`);
}

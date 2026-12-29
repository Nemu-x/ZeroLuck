import type { MessageKey, Translate } from '@zeroluck/localization';
import type { GameRecord, GameResult } from '@zeroluck/storage';
import { computerIn } from './services';

export const sideName = (t: Translate, side: 0 | 1): string => t(side === 0 ? 'side.first' : 'side.second');

export function opponentLabel(t: Translate, record: GameRecord): string {
  const computer = computerIn(record.seats);
  if (!computer) return t('games.shared');
  return t('games.against', { level: t(`level.${computer.level}`) });
}

export function resultTitle(t: Translate, record: GameRecord, result: GameResult): string {
  if (result.winner === null) return t('result.draw');
  if (computerIn(record.seats)) {
    const won = record.seats[result.winner].kind === 'human';
    return t(won ? 'result.you.won' : 'result.you.lost');
  }
  return t(result.winner === 0 ? 'result.first.won' : 'result.second.won');
}

const REASONS: Readonly<Record<string, MessageKey>> = {
  pieces: 'result.pieces',
  blocked: 'result.blocked',
  resign: 'result.resign',
  repetition: 'result.repetition',
  quiet: 'result.quiet',
};
export function resultReason(t: Translate, { reason }: GameResult): string {
  const key = REASONS[reason];
  return key ? t(key) : '';
}

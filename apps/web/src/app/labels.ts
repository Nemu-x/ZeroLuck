import type { MessageKey, Translate } from '@zeroluck/localization';
import type { GameRecord, GameResult } from '@zeroluck/storage';
import { computerIn } from './services';

export const sideName = (t: Translate, side: 0 | 1): string => t(side === 0 ? 'side.first' : 'side.second');

export function opponentLabel(t: Translate, record: GameRecord): string {
  const computer = computerIn(record.seats);
  if (record.seats.some((s) => s.kind === 'remote')) return t('games.online');
  if (!computer) return t('games.shared');
  return t('games.against', { level: t(`level.${computer.level}`) });
}

export function resultTitle(t: Translate, record: GameRecord, result: GameResult): string {
  if (result.winner === null) return t('result.draw');
  const winner = record.seats[result.winner].kind;
  if (winner === 'remote') return t('result.opponent.won');
  if (winner === 'computer') return t('result.you.lost');
  if (record.seats.some((s) => s.kind !== 'human')) return t('result.you.won');
  return t(result.winner === 0 ? 'result.first.won' : 'result.second.won');
}

const REASONS: Readonly<Record<string, MessageKey>> = {
  pieces: 'result.pieces',
  blocked: 'result.blocked',
  resign: 'result.resign',
  repetition: 'result.repetition',
  quiet: 'result.quiet',
  agreement: 'result.agreement',
  'mutual-resignation': 'result.mutualResignation',
};
export function resultReason(t: Translate, { reason }: GameResult): string {
  const key = REASONS[reason];
  return key ? t(key) : '';
}

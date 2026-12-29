import type { Translate } from '@zeroluck/localization';
import type { MatchState, Reason } from '@zeroluck/network';
import { isOver } from './game';

type ProblemName =
  | 'version'
  | 'full'
  | 'desync'
  | 'misbehaving'
  | 'left'
  | 'signaling'
  | 'blocked'
  | 'link'
  | 'linkHost'
  | 'transport';

const NAMES: Readonly<Record<Reason['code'], ProblemName>> = {
  'protocol-version': 'version',
  'game-mismatch': 'version',
  'ruleset-version': 'version',
  'unknown-variant': 'version',
  'initial-state': 'version',
  'seat-taken': 'full',
  'side-not-agreed': 'desync',
  desync: 'desync',
  'peer-misbehaving': 'misbehaving',
  'peer-left': 'left',
  'signaling-unavailable': 'signaling',
  'peer-unreachable': 'blocked',
  'wrong-secret': 'link',
  'transport-error': 'transport',
};

export interface Problem {
  readonly name: ProblemName;
  readonly title: string;
  readonly text: string;
  /** Nothing on this page can bring the match back. */
  readonly final: boolean;
}

/** What went wrong and what helps, or null while there is nothing to say. */
export function problemOf(t: Translate, match: MatchState): Problem | null {
  const { status, reason, role } = match;
  const final = isOver(match);
  // The peer reports a mismatch first and then repairs or ends the match itself.
  if (!reason || status === 'playing' || (reason.code === 'desync' && !final)) return null;
  const found = NAMES[reason.code];
  const name = found === 'link' && role === 'host' ? 'linkHost' : found;
  return { name, title: t(`problem.${name}`), text: t(`problem.${name}.text`), final };
}

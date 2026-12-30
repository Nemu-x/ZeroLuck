import { type Invite, parseInvite } from '@zeroluck/network/invite';
import { useSyncExternalStore } from 'react';
import { cardOf } from '../games';

/** Hash routes work on any static host and survive a refresh. `game` is always a known game. */
export type Route =
  | { readonly name: 'home' | 'games' | 'settings' | 'missing' }
  | { readonly name: 'setup' | 'rules'; readonly game: string }
  | { readonly name: 'game'; readonly game: string; readonly id: string }
  /** Whether a game has that many lessons is for its page to find out. */
  | { readonly name: 'learn'; readonly game: string; readonly lesson: number }
  /** Null when the link is damaged, for example cut short by a messenger. */
  | { readonly name: 'room'; readonly game: string; readonly invite: Invite | null };

const MISSING: Route = { name: 'missing' };

export function parseRoute(hash: string): Route {
  const [a, b, c, ...more] = hash.replace(/^#?\/?/, '').split('/').filter(Boolean);
  if (a === undefined) return { name: 'home' };
  if (b === undefined && (a === 'games' || a === 'settings')) return { name: a };
  if (!cardOf(a)) return MISSING;
  const game = a;
  // Whatever is left of a damaged link, its page explains what happened.
  if (b?.startsWith('room')) return { name: 'room', game, invite: parseInvite(hash) };
  if (more.length > 0) return MISSING;
  if (b === undefined) return { name: 'setup', game };
  if (b === 'rules' && c === undefined) return { name: 'rules', game };
  if (b === 'learn' && /^([1-9]\d?)?$/.test(c ?? '')) return { name: 'learn', game, lesson: Number(c ?? 1) };
  if (b === 'game' && c !== undefined && /^[\w-]{1,64}$/.test(c)) return { name: 'game', game, id: c };
  return MISSING;
}

export const roomRoute = (game: string): string => `/${game}/room`;

export const href = {
  home: '#/',
  games: '#/games',
  settings: '#/settings',
  setup: (game: string) => `#/${game}`,
  rules: (game: string) => `#/${game}/rules`,
  learn: (game: string, lesson: number) => `#/${game}/learn/${lesson}`,
  game: (game: string, id: string) => `#/${game}/game/${id}`,
  room: (game: string, { roomId, secret }: Invite) => `#${roomRoute(game)}/${roomId}/${secret}`,
} as const;

/**
 * Finds an invite in whatever was copied: the bare link, or a whole message around it.
 * Only the part after `#` counts, so a foreign address can lead nowhere but into this app.
 */
export function inviteIn(text: string): string | null {
  const [link, game] = /#\/([a-z-]+)\/room\/[\w-]{22}\/[\w-]{43}(?![\w-])/.exec(text) ?? [];
  return link && cardOf(game ?? '') ? link : null;
}

export function navigate(to: string, replace = false): void {
  if (replace) location.replace(to);
  else location.hash = to;
}

const subscribe = (listener: () => void) => {
  addEventListener('hashchange', listener);
  return () => removeEventListener('hashchange', listener);
};

export const useHash = (): string => useSyncExternalStore(subscribe, () => location.hash);

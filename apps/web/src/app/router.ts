import { useSyncExternalStore } from 'react';

/** Hash routes work on any static host and survive a refresh. */
export type Route =
  | { readonly name: 'home' | 'setup' | 'rules' | 'games' | 'settings' | 'missing' }
  | { readonly name: 'game'; readonly id: string }
  | { readonly name: 'learn'; readonly lesson: number };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#?\/?/, '').split('/').filter(Boolean);
  const [a, b, c, extra] = parts;
  if (extra !== undefined) return { name: 'missing' };
  if (a === undefined) return { name: 'home' };
  if (b === undefined) {
    if (a === 'morris') return { name: 'setup' };
    if (a === 'games' || a === 'settings') return { name: a };
  }
  if (a === 'morris') {
    if (b === 'rules' && c === undefined) return { name: 'rules' };
    if (b === 'learn' && /^[1-8]?$/.test(c ?? '')) return { name: 'learn', lesson: Number(c ?? 1) };
    if (b === 'game' && c !== undefined && /^[\w-]{1,64}$/.test(c)) return { name: 'game', id: c };
  }
  return { name: 'missing' };
}

export const href = {
  home: '#/',
  setup: '#/morris',
  rules: '#/morris/rules',
  games: '#/games',
  settings: '#/settings',
  learn: (lesson: number) => `#/morris/learn/${lesson}`,
  game: (id: string) => `#/morris/game/${id}`,
} as const;

export function navigate(to: string, replace = false): void {
  if (replace) location.replace(to);
  else location.hash = to;
}

const subscribe = (listener: () => void) => {
  addEventListener('hashchange', listener);
  return () => removeEventListener('hashchange', listener);
};

export const useHash = (): string => useSyncExternalStore(subscribe, () => location.hash);

import { detectLocale, isLocale, type Locale } from '@zeroluck/localization';
import { useSyncExternalStore } from 'react';

export const THEMES = ['system', 'light', 'dark', 'oled'] as const;
export type Theme = (typeof THEMES)[number];

export interface Settings {
  readonly theme: Theme;
  /** Null follows the browser. */
  readonly locale: Locale | null;
  readonly sound: boolean;
  readonly hints: boolean;
  readonly reduceMotion: boolean;
}

const KEY = 'zeroluck.settings';
const DEFAULTS: Settings = {
  theme: 'system',
  locale: null,
  sound: true,
  hints: true,
  reduceMotion: false,
};

/** Reads whatever is stored, replacing anything unusable with its default. */
export function parseSettings(text: string | null): Settings {
  let raw: Partial<Record<keyof Settings, unknown>>;
  try {
    raw = { ...JSON.parse(text ?? '{}') };
  } catch {
    return DEFAULTS;
  }
  const flag = (key: 'sound' | 'hints' | 'reduceMotion') => {
    const value = raw[key];
    return typeof value === 'boolean' ? value : DEFAULTS[key];
  };
  return {
    theme: THEMES.find((t) => t === raw.theme) ?? DEFAULTS.theme,
    locale: isLocale(raw.locale) ? raw.locale : null,
    sound: flag('sound'),
    hints: flag('hints'),
    reduceMotion: flag('reduceMotion'),
  };
}

function load(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return DEFAULTS;
  }
}

let current = typeof localStorage === 'undefined' ? DEFAULTS : load();
const listeners = new Set<() => void>();

export const getSettings = (): Settings => current;

export function updateSettings(change: Partial<Settings>): void {
  current = { ...current, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Storage is off: the choice lasts until the page closes.
  }
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useSettings = (): Settings => useSyncExternalStore(subscribe, getSettings);

export const localeOf = (settings: Settings): Locale =>
  settings.locale ?? detectLocale(navigator.languages);

const motionQuery = () => matchMedia('(prefers-reduced-motion: reduce)');
const subscribeMotion = (listener: () => void) => {
  const query = motionQuery();
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};

export function useReducedMotion(): boolean {
  const system = useSyncExternalStore(subscribeMotion, () => motionQuery().matches);
  return useSettings().reduceMotion || system;
}

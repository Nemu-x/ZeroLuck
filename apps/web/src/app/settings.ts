import { parseControl, type TimeControl } from '@zeroluck/clock';
import { detectLocale, isLocale, type Locale } from '@zeroluck/localization';
import { FIELD_STYLES, type FieldStyle, MEN_STYLES, type MenStyle } from '@zeroluck/engine';
import { useSyncExternalStore } from 'react';
import { isBatteryLow, watchBattery } from './battery';

export const THEMES = ['system', 'light', 'dark', 'oled'] as const;
export type Theme = (typeof THEMES)[number];

/** How the board is drawn: flat, or in 3D at a given quality. */
export const BOARDS = ['high', 'medium', 'low', 'flat'] as const;
export type BoardStyle = (typeof BOARDS)[number];

export interface Settings {
  readonly theme: Theme;
  /** Null picks one that suits the device. */
  readonly board: BoardStyle | null;
  /** What the field and the men are made of, in every game. */
  readonly field: FieldStyle;
  readonly men: MenStyle;
  /** Null follows the browser. */
  readonly locale: Locale | null;
  readonly sound: boolean;
  readonly hints: boolean;
  /** Suggestions and warnings against the two weakest levels. */
  readonly help: boolean;
  readonly reduceMotion: boolean;
  /** The time control chosen last. Null plays without a clock. */
  readonly time: TimeControl | null;
  /** The number of the last game the computer played against itself. */
  readonly watched: number;
  /** Null saves battery by itself when it runs low, if the browser can tell. */
  readonly saver: boolean | null;
}

const KEY = 'zeroluck.settings';
const DEFAULTS: Settings = {
  theme: 'system',
  board: null,
  field: 'classic',
  men: 'classic',
  locale: null,
  sound: true,
  hints: true,
  help: true,
  reduceMotion: false,
  time: null,
  watched: 0,
  saver: null,
};

/** Reads whatever is stored, replacing anything unusable with its default. */
export function parseSettings(text: string | null): Settings {
  let raw: Partial<Record<keyof Settings, unknown>>;
  try {
    raw = { ...JSON.parse(text ?? '{}') };
  } catch {
    return DEFAULTS;
  }
  const flag = (key: 'sound' | 'hints' | 'help' | 'reduceMotion') => {
    const value = raw[key];
    return typeof value === 'boolean' ? value : DEFAULTS[key];
  };
  return {
    theme: THEMES.find((t) => t === raw.theme) ?? DEFAULTS.theme,
    board: BOARDS.find((b) => b === raw.board) ?? null,
    field: FIELD_STYLES.find((f) => f === raw.field) ?? DEFAULTS.field,
    men: MEN_STYLES.find((m) => m === raw.men) ?? DEFAULTS.men,
    locale: isLocale(raw.locale) ? raw.locale : null,
    sound: flag('sound'),
    hints: flag('hints'),
    help: flag('help'),
    reduceMotion: flag('reduceMotion'),
    time: parseControl(raw.time),
    watched: Number.isSafeInteger(raw.watched) && Number(raw.watched) >= 0 ? Number(raw.watched) : 0,
    saver: typeof raw.saver === 'boolean' ? raw.saver : null,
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

export const boardOf = (settings: Settings): BoardStyle =>
  settings.board ?? (matchMedia('(pointer: coarse)').matches ? 'medium' : 'high');

const darkQuery = () => matchMedia('(prefers-color-scheme: dark)');
const subscribeDark = (listener: () => void) => {
  const query = darkQuery();
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};
/** The theme that is really shown. */
export function useRoom(): Exclude<Theme, 'system'> {
  const { theme } = useSettings();
  const dark = useSyncExternalStore(subscribeDark, () => darkQuery().matches);
  return theme === 'system' ? (dark ? 'dark' : 'light') : theme;
}

/** Whether to save battery now. */
export const isSaving = (): boolean => current.saver ?? isBatteryLow();
export function useSaving(): boolean {
  const low = useSyncExternalStore(watchBattery, isBatteryLow);
  return useSettings().saver ?? low;
}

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

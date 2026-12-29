import { en } from './en';
import { ru } from './ru';

export type MessageKey = keyof typeof en;
export type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { readonly other: string };
export type Catalogue = {
  readonly [K in MessageKey]: (typeof en)[K] extends string ? string : Plural;
};
export type Params = Readonly<Record<string, string | number>>;
export type Translate = (key: MessageKey, params?: Params) => string;

export const CATALOGUES = { en, ru } as const satisfies Record<string, Catalogue>;
export type Locale = keyof typeof CATALOGUES;
export const LOCALES = Object.keys(CATALOGUES) as Locale[];
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { en: 'English', ru: 'Русский' };

export const isLocale = (x: unknown): x is Locale => LOCALES.includes(x as Locale);

/** The first of the reader's languages we have, or English. */
export function detectLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const language = tag.toLowerCase().split('-')[0];
    if (isLocale(language)) return language;
  }
  return 'en';
}

/** Plural messages choose their form by the `count` parameter. */
export function createTranslate(locale: Locale): Translate {
  const catalogue: Catalogue = CATALOGUES[locale];
  const rules = new Intl.PluralRules(locale);
  return (key, params = {}) => {
    const message: string | Plural = catalogue[key];
    const text =
      typeof message === 'string'
        ? message
        : (message[rules.select(Number(params['count']))] ?? message.other);
    return text.replace(/\{(\w+)\}/g, (hole, name: string) => String(params[name] ?? hole));
  };
}

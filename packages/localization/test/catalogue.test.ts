import { expect, test } from 'vitest';
import { CATALOGUES, type Catalogue, createTranslate, detectLocale, LOCALES } from '../src/index';

const { en } = CATALOGUES;
const forms = (message: string | object): string[] =>
  typeof message === 'string' ? [message] : Object.values(message);
const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();

test.each(LOCALES)('%s has every message with the same parameters', (locale) => {
  const catalogue: Catalogue = CATALOGUES[locale];
  expect(Object.keys(catalogue)).toEqual(Object.keys(en));
  for (const [key, message] of Object.entries(catalogue)) {
    const [reference = ''] = forms(en[key as keyof typeof en]);
    for (const text of forms(message)) {
      expect(text.trim(), key).not.toBe('');
      expect(holes(text), key).toEqual(holes(reference));
    }
  }
});

test.each(LOCALES)('%s covers every plural form of its language', (locale) => {
  const needed = new Intl.PluralRules(locale).resolvedOptions().pluralCategories.sort();
  for (const [key, message] of Object.entries(CATALOGUES[locale])) {
    if (typeof message !== 'string') expect(Object.keys(message).sort(), key).toEqual(needed);
  }
});

test('fills parameters and picks Russian plurals', () => {
  const t = createTranslate('ru');
  expect([1, 3, 11, 25].map((count) => t('result.moves', { count }))).toEqual([
    '1 ход',
    '3 хода',
    '11 ходов',
    '25 ходов',
  ]);
  expect(t('say.slide', { side: 'X', from: 'a7', to: 'd7' })).toBe('X: ход a7 — d7.');
});

test('detects a supported language', () => {
  expect(detectLocale(['de-DE', 'ru-RU', 'en'])).toBe('ru');
  expect(detectLocale(['ja'])).toBe('en');
});

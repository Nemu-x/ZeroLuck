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
  expect(t('replay.position', { move: 3, total: 9 })).toBe('Ход 3 из 9');
});

test('a game adds texts and may replace common ones', () => {
  const t = createTranslate('en', { 'side.first': 'Goats', 'game.new': 'Another hunt' });
  expect([t('side.first'), t('game.new'), t('game.close')]).toEqual(['Goats', 'Another hunt', 'Close']);
});

test('detects a supported language', () => {
  expect(detectLocale(['de-DE', 'ru-RU', 'en'])).toBe('ru');
  expect(detectLocale(['ja'])).toBe('en');
});

import { type Browser, expect, test } from '@playwright/test';
import { noOverflow, point, press, selfPlay, start } from './helpers';

const ORIGIN = 'http://localhost:4917';
const SIZES = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
  small: { width: 320, height: 568 },
  landscape: { width: 844, height: 390 },
} as const;

/** Visits every screen, checks that nothing overflows and keeps a picture of each. */
async function tour(browser: Browser, size: keyof typeof SIZES, locale: 'en' | 'ru', theme: string) {
  const context = await browser.newContext({
    viewport: SIZES[size],
    locale,
    hasTouch: size !== 'desktop',
    baseURL: ORIGIN,
    storageState: {
      cookies: [],
      origins: [
        {
          origin: ORIGIN,
          localStorage: [{ name: 'zeroluck.settings', value: JSON.stringify({ theme, board: 'flat' }) }],
        },
      ],
    },
  });
  const page = await context.newPage();
  const shoot = async (name: string) => {
    await page.waitForTimeout(500);
    await noOverflow(page);
    await page.screenshot({ path: `test-results/screens/${size}-${locale}-${theme}-${name}.png` });
  };
  await page.goto('/');
  await shoot('home');
  await page.goto('/#/morris');
  await shoot('setup');
  await page.goto('/#/morris/rules');
  await shoot('rules');
  await page.goto('/#/morris/learn/3');
  await expect(page.locator('.board')).toBeVisible();
  await shoot('learn');

  const { moves } = await selfPlay([4, 1]);
  await start(page, [/Two players|Вдвоём/]);
  const mill = moves.findIndex((code) => code >> 10 === 2);
  for (const code of moves.slice(0, mill)) await press(page, code);
  await shoot('mill');
  for (const code of moves.slice(mill)) await press(page, code);
  await expect(page.getByRole('slider')).toBeVisible();
  await shoot('result');

  await start(page, [/^(Computer|Компьютер)$/]);
  await point(page, 'd6').click();
  await expect(page.locator('.board .piece')).toHaveCount(2, { timeout: 10_000 });
  await shoot('game');
  if (size !== 'desktop') {
    await page.getByRole('button', { name: /^(Moves|Ходы)$/ }).click();
    await shoot('drawer');
    await page.keyboard.press('Escape');
  }
  await page.goto('/');
  await shoot('home-continue');
  await page.goto('/#/games');
  await shoot('games');
  await page.goto('/#/settings');
  await shoot('settings');
  await context.close();
}

test('desktop, English, dark', ({ browser }) => tour(browser, 'desktop', 'en', 'dark'));
test('desktop, Russian, light', ({ browser }) => tour(browser, 'desktop', 'ru', 'light'));
test('phone, Russian, dark', ({ browser }) => tour(browser, 'phone', 'ru', 'dark'));
test('phone, English, light', ({ browser }) => tour(browser, 'phone', 'en', 'light'));
test('small phone, Russian, black', ({ browser }) => tour(browser, 'small', 'ru', 'oled'));
test('landscape phone, English, black', ({ browser }) => tour(browser, 'landscape', 'en', 'oled'));

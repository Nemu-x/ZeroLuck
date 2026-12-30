import { type Browser, expect, test } from '@playwright/test';
import { type GameId, noOverflow, press, selfPlay, start } from './helpers';
import { ORIGIN, visitor } from './origin';

const SIZES = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
  small: { width: 320, height: 568 },
  landscape: { width: 844, height: 390 },
} as const;

/** A lesson to show, how the two sides play, and where to stop for a picture. */
const SCENES: Record<GameId, readonly [number, readonly [number, number], (moves: readonly number[]) => number]> = {
  // The capture that a mill has earned is still due.
  morris: [3, [4, 1], (moves) => moves.findIndex((code) => code >> 10 === 2)],
  // Some goat has been caught.
  'bagh-chal': [4, [3, 4], (moves) => moves.findIndex((code) => code >> 10 === 2) + 4],
  gomoku: [5, [4, 1], (moves) => moves.length - 1],
};

/** Visits every screen, checks that nothing overflows and keeps a picture of each. */
async function tour(browser: Browser, size: keyof typeof SIZES, locale: 'en' | 'ru', theme: string) {
  const context = await browser.newContext({
    viewport: SIZES[size],
    locale,
    hasTouch: size !== 'desktop',
    baseURL: ORIGIN,
    storageState: visitor({ theme, board: 'flat' }),
  });
  const page = await context.newPage();
  const shoot = async (name: string, fullPage = false) => {
    await page.waitForTimeout(500);
    await noOverflow(page);
    await page.screenshot({ path: `test-results/screens/${size}-${locale}-${theme}-${name}.png`, fullPage });
  };
  await page.goto('/');
  await expect(page.locator('.hero-board')).toHaveCount(3);
  await page.waitForTimeout(500);
  await shoot('home', true);
  for (const game of ['morris', 'bagh-chal', 'gomoku'] as const) {
    const [lesson, depth, middle] = SCENES[game];
    await page.goto(`/#/${game}`);
    await shoot(`${game}-1-setup`);
    await page.goto(`/#/${game}/rules`);
    await shoot(`${game}-2-rules`, true);
    await page.goto(`/#/${game}/learn/${lesson}`);
    await expect(page.locator('.board')).toBeVisible();
    await shoot(`${game}-3-learn`);

    const { moves } = await selfPlay(depth, game);
    await start(page, [/One device|Одно устройство/], game);
    const pause = middle(moves);
    for (const code of moves.slice(0, pause)) await press(page, code, game);
    await shoot(`${game}-4-middle`);
    for (const code of moves.slice(pause)) await press(page, code, game);
    await expect(page.getByRole('slider')).toBeVisible();
    await shoot(`${game}-5-result`);
  }
  await start(page, [/^(Computer|Компьютер)$/, /^(Novice|Новичок)$/, /^(Tigers|Тигры)/], 'bagh-chal');
  await expect(page.locator('.seat-bottom .seat.active')).toBeVisible({ timeout: 10_000 });
  await shoot('game');
  if (size !== 'desktop') {
    await page.getByRole('button', { name: /^(Moves|Ходы)$/ }).click();
    await shoot('drawer');
    await page.keyboard.press('Escape');
  }
  await page.goto('/');
  await expect(page.locator('.resume svg').first()).toBeVisible();
  await shoot('home-continue');
  await page.goto('/#/games');
  await shoot('games');
  await page.getByRole('button', { name: /^(Bagh-Chal|Багх-Чал)$/ }).click();
  await shoot('games-one', true);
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

import { type Browser, expect, type Page } from '@playwright/test';
import { GAME_IDS, type GameId, noOverflow, press, selfPlay, start } from './helpers';
import { ORIGIN, visitor } from './origin';
import { test } from './test';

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
  // A full board needs more care than these two take, so the lesson shows it.
  'twelve-mens-morris': [8, [4, 1], (moves) => moves.findIndex((code) => code >> 10 === 2)],
  // Some goat has been caught.
  'bagh-chal': [4, [3, 4], (moves) => moves.findIndex((code) => code >> 10 === 2) + 4],
  gomoku: [5, [4, 1], (moves) => moves.length - 1],
  // A turn that may go on.
  fanorona: [2, [4, 1], (moves) => moves.findIndex((code, i) => i > 8 && code >> 12 === 3)],
  // The fight is on and some men are gone.
  hnefatafl: [2, [1, 3], (moves) => Math.floor(moves.length / 2)],
  // Both sides have come out and some pieces are gone.
  raumschach: [7, [1, 3], (moves) => Math.floor(moves.length / 2)],
  // The offer to swap.
  hex: [3, [2, 1], () => 1],
};

const GAMES = GAME_IDS;
type Shoot = (name: string, fullPage?: boolean) => Promise<void>;

/** A page of the given kind and a camera that also checks that nothing overflows. */
async function open(browser: Browser, size: keyof typeof SIZES, locale: 'en' | 'ru', theme: string) {
  const context = await browser.newContext({
    viewport: SIZES[size],
    locale,
    hasTouch: size !== 'desktop',
    baseURL: ORIGIN,
    storageState: visitor({ theme, board: 'flat' }),
  });
  const page = await context.newPage();
  const shoot: Shoot = async (name, fullPage = false) => {
    await page.waitForTimeout(500);
    await noOverflow(page);
    await page.screenshot({ path: `test-results/screens/${size}-${locale}-${theme}-${name}.png`, fullPage });
  };
  return { page, shoot };
}

/** Plays a whole game on one device and stops once on the way. */
async function playThrough(page: Page, game: GameId, halfway: () => Promise<void> = async () => undefined) {
  const [, depth, middle] = SCENES[game];
  const { moves } = await selfPlay(depth, game);
  await start(page, [/One device|Одно устройство/], game);
  const pause = middle(moves);
  for (const code of moves.slice(0, pause)) await press(page, code, game);
  await halfway();
  for (const code of moves.slice(pause)) await press(page, code, game);
  await expect(page.getByRole('slider')).toBeVisible();
}

async function gameScreens(page: Page, shoot: Shoot, game: GameId) {
  const [lesson] = SCENES[game];
  await page.goto(`/#/${game}`);
  await shoot(`${game}-1-setup`);
  await page.goto(`/#/${game}/rules`);
  await shoot(`${game}-2-rules`, true);
  await page.goto(`/#/${game}/learn/${lesson}`);
  await expect(page.locator('.board')).toBeVisible();
  await shoot(`${game}-3-learn`);
  await playThrough(page, game, () => shoot(`${game}-4-middle`));
  await shoot(`${game}-5-result`);
}

async function commonScreens(page: Page, shoot: Shoot, wide: boolean, played: readonly GameId[]) {
  await page.goto('/');
  await expect(page.locator('.hero-board')).toHaveCount(GAME_IDS.length);
  await page.waitForTimeout(500);
  await shoot('home', true);
  for (const game of played) await playThrough(page, game);
  await start(page, [/^(Computer|Компьютер)$/, /^(Novice|Новичок)$/, /^(Tigers|Тигры)/], 'bagh-chal');
  await expect(page.locator('.seat-bottom .seat.active')).toBeVisible({ timeout: 10_000 });
  await shoot('game');
  if (!wide) {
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
}

// One test per game and kind of screen: tests of similar length keep the CI shards even.
for (const [size, locale, theme] of [
  ['desktop', 'en', 'dark'],
  ['desktop', 'ru', 'light'],
  ['phone', 'ru', 'dark'],
  ['phone', 'en', 'light'],
  ['small', 'ru', 'oled'],
  ['landscape', 'en', 'oled'],
] as const) {
  for (const part of ['common', ...GAMES] as const) {
    test(`${part} screens: ${size}, ${locale}, ${theme}`, async ({ browser, browserName }) => {
      if (part === 'common' || browserName === 'webkit') test.setTimeout(180_000);
      const { page, shoot } = await open(browser, size, locale, theme);
      if (part === 'common') {
        // WebKit and Firefox need minutes for all of them on the machines of the CI.
        // The tests of the single games play each one there, in the same sizes.
        const played = browserName === 'chromium' ? GAMES : (['morris', 'bagh-chal'] as const);
        await commonScreens(page, shoot, size === 'desktop', played);
      } else await gameScreens(page, shoot, part);
    });
  }
}

for (const viewport of [
  { width: 667, height: 375 },
  { width: 640, height: 480 },
  { width: 568, height: 320 },
]) {
  test.describe(`a small phone on its side, ${viewport.width} by ${viewport.height}`, () => {
    test.use({ viewport, locale: 'ru-RU', hasTouch: true, storageState: visitor({ board: 'flat' }) });

    test('every action at the table can be reached', async ({ page }) => {
      await start(page, [/Одно устройство/], 'hnefatafl');
      const actions = page.locator('.actions button');
      expect(await actions.count()).toBeGreaterThan(5);
      for (const button of await actions.filter({ visible: true }).all()) await expect(button).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: `test-results/screens/side-${viewport.width}.png` });
    });
  });
}

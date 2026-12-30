import { type Browser, expect, type Page } from '@playwright/test';
import { test } from './test';
import type { GameRecord } from '@zeroluck/storage';
import { type GameId, needs3D, noOverflow, point, selfPlay, start } from './helpers';
import { button, heading, invite, join, Lab, myTurn } from './lab';
import { ORIGIN, visitor } from './origin';

/** A finished game between a careless and a careful side, as an import file. */
async function finished(game: GameId, variant: string, depth: readonly [number, number]): Promise<GameRecord> {
  const { moves, outcome } = await selfPlay(depth, game);
  const [kind, a = '', b = ''] = outcome.split(':');
  return {
    v: 1,
    id: `whole-${game}`,
    game,
    rules: '1.0',
    variant,
    seats: [{ kind: 'human' }, { kind: 'computer', level: 3 }],
    moves,
    result: kind === 'win' ? { winner: a === '0' ? 0 : 1, reason: b } : { winner: null, reason: a },
    startedAt: 1,
    updatedAt: 1,
  };
}

async function open(page: Page, record: GameRecord) {
  await page.goto('/#/settings');
  const buffer = Buffer.from(JSON.stringify({ format: 'zeroluck-games', version: 1, games: [record] }));
  await page.locator('input[type=file]').setInputFiles({ name: 'g.json', mimeType: 'application/json', buffer });
  await expect(page.getByRole('status').filter({ hasText: /1/ })).toBeVisible();
  await page.goto(`/#/${record.game}/game/${record.id}`);
}

const ANALYSE = /^(Analyse the game|Разобрать партию)$/;
const now = (page: Page) => page.locator('.analysis-now');

test('a finished game is analysed on request, can be cancelled, and is ready at once the next time', async ({ page }) => {
  await open(page, await finished('bagh-chal', 'standard', [1, 3]));
  await button(page, ANALYSE).click();
  await expect(page.getByRole('progressbar')).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect.poll(() => page.workers().length).toBe(0);

  await button(page, ANALYSE).click();
  await expect(now(page)).toHaveText(/The game is over/, { timeout: 60_000 });
  await expect.poll(() => page.workers().length).toBe(0);
  await expect(page.getByText(/300,000 positions/)).toBeVisible();

  // A turning point leads to the position before it, with the better move on the board.
  await page.locator('.turning-points button').first().click();
  await expect(now(page)).toHaveText(/The engine prefers .+Played: /);
  await expect(page.getByRole('button', { name: /available$/ })).toHaveCount(1);
  const slider = page.getByRole('slider');
  await expect(slider).toHaveAttribute('aria-valuetext', /Move \d+ of \d+, .+, (About even|.+: .+)/);

  // The slider works from the keyboard and the chart under the pointer.
  await slider.press('Home');
  await expect(page.getByText('Start position').first()).toBeVisible();
  await expect(now(page)).toHaveText(/The engine (prefers|would play)/);
  const chart = page.locator('.chart');
  const box = (await chart.boundingBox()) as { width: number; height: number };
  await chart.click({ position: { x: box.width - 3, y: box.height / 2 } });
  await expect(now(page)).toHaveText(/The game is over/);

  await page.reload();
  await expect(now(page)).toBeVisible();
  expect(page.workers()).toHaveLength(0);
});

test('taking back: undoes the turn, asks once and keeps the game out of the statistics', async ({ page }) => {
  await start(page, [/Novice/]);
  const undo = button(page, 'Take back');
  await expect(undo).toBeDisabled();
  await point(page, 'a7').click();
  await expect(page.locator('.moves li')).toHaveCount(2);
  await undo.click();
  await expect(page.getByRole('dialog')).toContainText('will then not count in your statistics');
  await page.getByRole('dialog').getByRole('button', { name: 'Take back' }).click();
  await expect(point(page, 'a7')).toHaveAccessibleName(/empty/);
  await expect(undo).toBeDisabled();
  await point(page, 'd6').click();
  await expect(page.locator('.moves li')).toHaveCount(2);
  await undo.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(point(page, 'd6')).toHaveAccessibleName(/empty/);
  await button(page, 'Resign').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Resign' }).click();
  await expect(page.getByText(/Not in the statistics/).first()).toBeVisible();
  await page.goto('/#/games');
  await expect(heading(page, 'Finished')).toBeVisible();
  await expect(page.locator('.stats')).toHaveCount(0);

  // Two people at one device just take turns back.
  await start(page, [/One device/]);
  await point(page, 'a7').click();
  await undo.click();
  await expect(point(page, 'a7')).toHaveAccessibleName(/empty/);
});

test('an online game can be analysed only once it is over', async ({ browser }) => {
  const lab = new Lab(browser);
  const [host, guest] = [await lab.visitor(), await lab.visitor()];
  await join(guest, await invite(host));
  await myTurn(host);
  await point(host, 'a7').click();
  await myTurn(guest);
  for (const page of [host, guest]) await expect(button(page, ANALYSE)).toHaveCount(0);
  await button(guest, 'Resign').click();
  await guest.getByRole('dialog').getByRole('button', { name: 'Resign' }).click();
  await expect(heading(host, 'You win')).toBeVisible();
  await button(host, ANALYSE).click();
  await expect(now(host)).toBeVisible({ timeout: 30_000 });
  // The next round starts without it.
  await button(host, 'Play again').click();
  await button(guest, 'Play again').click();
  await myTurn(guest);
  await expect(host.locator('.analysis')).toHaveCount(0);
});

test('the battery saver: by itself on a low battery, otherwise as chosen', async ({ browser, browserName }) => {
  const page = await browser.newPage({ baseURL: ORIGIN, locale: 'en', storageState: visitor({ board: 'high' }) });
  await needs3D(page, browserName);
  await page.addInitScript(() => {
    const battery = Object.assign(new EventTarget(), { charging: true, level: 0.1 });
    Object.assign(window, { battery });
    Object.defineProperty(Navigator.prototype, 'getBattery', { value: async () => battery });
  });
  await start(page, [/One device/]);
  const canvas = page.locator('.stage-3d canvas').first();
  await expect(canvas).toBeVisible({ timeout: 60_000 });
  await canvas.evaluate((c) => c.setAttribute('data-first', ''));
  await page.evaluate(() => {
    const { battery } = window as unknown as { battery: EventTarget & { charging: boolean } };
    battery.charging = false;
    battery.dispatchEvent(new Event('chargingchange'));
  });
  // Another quality needs another canvas.
  await expect(page.locator('canvas[data-first]')).toHaveCount(0, { timeout: 30_000 });
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  await page.goto('/#/settings');
  await expect(page.getByRole('radio', { name: 'Automatic' })).toBeChecked();
  await page.getByRole('radio', { name: 'Off', exact: true }).press('Space');
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Off', exact: true })).toBeChecked();
});

const SIZES = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
  small: { width: 320, height: 568 },
  landscape: { width: 844, height: 390 },
} as const;

const GAMES = [
  ['morris', 'standard'],
  ['bagh-chal', 'standard'],
  ['gomoku', 'freestyle'],
  ['hex', '7x7'],
  ['fanorona', 'standard'],
  ['hnefatafl', 'copenhagen'],
  ['raumschach', 'maack'],
] as const;

// One test for each screen: a machine without a graphics card draws a 3D board slowly, and the tests share it.
for (const [size, locale, theme, board] of [
  ['desktop', 'en', 'dark', 'medium'],
  ['desktop', 'ru', 'light', 'flat'],
  ['phone', 'ru', 'dark', 'medium'],
  ['small', 'ru', 'oled', 'flat'],
  ['small', 'en', 'light', 'flat'],
  ['landscape', 'ru', 'dark', 'flat'],
] as const) {
  const visit = async (browser: Browser, shown: string) => {
    const context = await browser.newContext({
      viewport: SIZES[size],
      locale,
      hasTouch: size !== 'desktop',
      baseURL: ORIGIN,
      storageState: visitor({ theme, board: shown, time: { initial: 180, increment: 2 } }),
    });
    const page = await context.newPage();
    const shoot = async (name: string, fullPage = false) => {
      await page.waitForTimeout(700);
      await noOverflow(page);
      await page.screenshot({ path: `test-results/screens/analysis-${size}-${locale}-${theme}-${name}.png`, fullPage });
    };
    return { context, page, shoot };
  };

  for (const [game, variant] of GAMES) {
    test(`analysis screens: ${size}, ${locale}, ${theme}, ${game}`, async ({ browser }) => {
      test.setTimeout(150_000);
      // The 3D boards of the other games have their own tests.
      const { context, page, shoot } = await visit(browser, game === 'morris' ? board : 'flat');
      await open(page, await finished(game, variant, [1, 3]));
      if (game === 'morris') await shoot('1-before', true);
      await button(page, ANALYSE).click();
      await expect(now(page)).toBeVisible({ timeout: 90_000 });
      const first = page.locator('.turning-points button').first();
      if (await first.count()) await first.click();
      await shoot(`2-${game}`, true);
      await context.close();
    });
  }

  test(`settings and toolbar screens: ${size}, ${locale}, ${theme}`, async ({ browser }) => {
    test.setTimeout(150_000);
    const { context, page, shoot } = await visit(browser, board);
    await page.goto('/#/settings');
    await shoot('3-settings', true);
    await start(page, []);
    await shoot('4-toolbar');
    // The keys reach the flat board even where a 3D one is shown.
    await point(page, 'a7').press('Enter');
    await expect(button(page, /^(Take back|Вернуть ход)$/)).toBeEnabled();
    await button(page, /^(Take back|Вернуть ход)$/).click();
    await shoot('5-take-back');
    await context.close();
  });
}

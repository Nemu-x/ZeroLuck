import { expect } from '@playwright/test';
import { GAME_IDS, point, savedMoves, start } from './helpers';
import { visitor } from './origin';
import { test } from './test';

const suggest = /^(Suggest a move|Подсказать ход)$/;

for (const game of GAME_IDS) {
  test(`${game}: a suggested move can be played as marked`, async ({ page }) => {
    await start(page, [/^Computer$/, /Casual/], game);
    const button = page.locator('.help');
    await expect(button).toBeEnabled({ timeout: 30_000 });
    const before = (await savedMoves(page)).length;
    await button.click();
    await page.getByRole('dialog').getByRole('button', { name: suggest }).click();
    await expect(page.getByRole('heading', { name: 'Try this move' })).toBeVisible({ timeout: 30_000 });
    // Only the suggested move is marked, and its piece is in the hand already.
    expect(await savedMoves(page)).toHaveLength(before);
    await page.locator('.point.target').first().click();
    await expect.poll(async () => (await savedMoves(page)).length).toBeGreaterThan(before);
    // It asks only once in a game.
    await expect(button).toBeEnabled({ timeout: 30_000 });
    await button.click();
    await expect(page.getByRole('heading', { name: 'Try this move' })).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Try this move' })).toHaveCount(0);
  });
}

test('help is for the weak levels only, and can be turned off', async ({ page }) => {
  await start(page, [/^Computer$/, /Seasoned/]);
  await expect(point(page, 'a7')).toBeVisible();
  await expect(page.locator('.help')).toHaveCount(0);
  await page.goto('/#/settings');
  await page.getByRole('switch', { name: 'Suggestions and warnings on Novice and Casual' }).click();
  await start(page, [/^Computer$/, /Novice/]);
  await expect(point(page, 'a7')).toBeVisible();
  await expect(page.locator('.help')).toHaveCount(0);
});

for (const [size, viewport] of Object.entries({
  desktop: { width: 1440, height: 900 },
  small: { width: 320, height: 568 },
  landscape: { width: 844, height: 390 },
})) {
  test.describe(size, () => {
    test.use({ viewport, locale: 'ru-RU', storageState: visitor({ board: 'flat', help: true }) });
    test('the suggestion and its button have room', async ({ page }) => {
      await start(page, [/^Компьютер$/, /Любитель/, /^Светлые/]);
      await page.locator('.help').click();
      await page.getByRole('dialog').getByRole('button', { name: suggest }).click();
      await expect(page.getByRole('heading', { name: 'Попробуйте этот ход' })).toBeVisible({ timeout: 30_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/screens/help-${size}.png` });
    });
  });
}

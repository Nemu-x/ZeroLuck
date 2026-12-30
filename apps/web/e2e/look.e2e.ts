import { expect, type Page } from '@playwright/test';
import { needs3D, noOverflow, point, start } from './helpers';
import { visitor } from './origin';
import { test } from './test';

const open = (page: Page) => page.getByRole('button', { name: /^(Look|Оформление)$/ }).click();
const slab = (page: Page) => page.locator('.stage .slab-light').first().evaluate((stop) => getComputedStyle(stop).stopColor);

test('a look is chosen at the table, holds in every game and changes nothing else', async ({ page }) => {
  await page.goto('/');
  await start(page, [/One device/]);
  await point(page, 'a7').click();
  const before = await slab(page);
  await open(page);
  await page.getByRole('radio', { name: 'Lapis' }).press('Space');
  await page.getByRole('radio', { name: 'Amber' }).press('Space');
  expect(await slab(page)).not.toBe(before);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(point(page, 'a7')).toHaveAccessibleName(/^a7, ivory/);
  const lapis = await slab(page);
  await page.reload();
  await expect(point(page, 'a7')).toHaveAccessibleName(/^a7, ivory/);
  expect(await slab(page)).toBe(lapis);
  // Its own green stone gives way too.
  await start(page, [/One device/], 'twelve-mens-morris');
  expect(await slab(page)).toBe(lapis);
  await page.goto('/#/settings');
  await expect(page.getByRole('radio', { name: 'Lapis' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Amber' })).toBeChecked();
});

test('a set brings its field and its pieces', async ({ page }) => {
  await page.goto('/#/settings');
  const set = page.getByRole('group', { name: 'Set' });
  await set.getByRole('radio', { name: 'Orbit' }).press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-field', 'orbit');
  await expect(page.locator('html')).toHaveAttribute('data-men', 'orbit');
  await page.getByRole('group', { name: 'Pieces' }).getByRole('radio', { name: 'Steampunk' }).press('Space');
  await expect(set.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Field' }).getByRole('radio', { name: 'Orbit' })).toBeChecked();
});

for (const [world, game] of [['steampunk', 'morris'], ['orbit', 'hex'], ['city', 'gomoku']] as const) {
  test.describe(`${world} in 3D`, () => {
    test.use({ storageState: visitor({ board: 'low', field: world, men: world, reduceMotion: true }) });
    test('the board is drawn without errors', async ({ page, browserName }) => {
      await needs3D(page, browserName);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      // three reports a shader that does not compile on the console only.
      page.on('console', (m) => /THREE|WebGL: INVALID/.test(m.text()) && m.type() === 'error' && errors.push(m.text()));
      await start(page, [/One device/], game);
      await expect(page.locator('.stage-3d div[style*="opacity"]').first()).toHaveCSS('opacity', '1', { timeout: 30_000 });
      await page.waitForTimeout(500);
      expect(errors).toEqual([]);
    });
  });
}

test.describe('in 3D', () => {
  test.use({ storageState: visitor({ board: 'low', reduceMotion: true }) });
  test('the board is made anew in the chosen look', async ({ page, browserName }) => {
    await needs3D(page, browserName);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // What the security policy blocks is the business of test.ts, which knows what WebKit's own pictures cause.
    page.on('console', (m) => m.type() === 'error' && !/Content[- ]Security[- ]Policy/i.test(m.text()) && errors.push(m.text()));
    await start(page, [/One device/]);
    const stage = page.locator('.stage-3d');
    await expect(stage.locator('div[style*="opacity"]').first()).toHaveCSS('opacity', '1', { timeout: 30_000 });
    /** A piece of the slab, between the rings. */
    const middle = async () => {
      const box = await stage.boundingBox();
      if (!box) throw new Error('no stage');
      return page.screenshot({ clip: { x: box.x + box.width * 0.3, y: box.y + box.height * 0.4, width: 40, height: 40 } });
    };
    const before = await middle();
    await open(page);
    await page.getByRole('radio', { name: 'Malachite' }).press('Space');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.poll(async () => (await middle()).equals(before), { timeout: 20_000 }).toBe(false);
    expect(errors).toEqual([]);
  });
});

for (const [size, viewport] of Object.entries({
  desktop: { width: 1440, height: 900 },
  small: { width: 320, height: 568 },
  landscape: { width: 844, height: 390 },
})) {
  test.describe(size, () => {
    test.use({ viewport, locale: 'ru-RU', storageState: visitor({ board: 'flat', field: 'lapis', men: 'jade' }) });
    test('the picker fits', async ({ page }) => {
      await start(page, [/^Одно устройство/]);
      await open(page);
      await expect(page.getByRole('button', { name: 'Готово' })).toBeInViewport();
      await expect(page.getByRole('radio', { name: 'Лазурит' })).toBeFocused();
      // The lowest row may need a scroll. The current choice is already in sight in it.
      await page.getByText('Отмечать доступные ходы').scrollIntoViewIfNeeded();
      await expect(page.getByRole('button', { name: 'Готово' })).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.sample', { hasText: 'Нефрит' })).toBeInViewport({ ratio: 0.9 });
      await noOverflow(page);
      await page.screenshot({ path: `test-results/screens/look-${size}.png`, animations: 'disabled' });
      await page.goto('/#/settings');
      await noOverflow(page);
      await page.screenshot({ path: `test-results/screens/look-settings-${size}.png`, fullPage: true });
      await page.goto('/');
      await expect(page.locator('.hero-board').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: `test-results/screens/look-home-${size}.png` });
    });
  });
}

import { expect } from '@playwright/test';
import { newEngine, point, press, savedMoves, selfPlay, start } from './helpers';
import { test } from './test';

test('a full game against the computer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, [/^Computer$/, /Novice/, /Ivory/]);
  await expect(page.getByRole('heading', { name: 'Place a piece' })).toBeVisible();
  for (;;) {
    const thinking = page.getByRole('heading', { name: 'Computer is thinking' });
    await expect(thinking).toHaveCount(0, { timeout: 15_000 });
    const engine = await newEngine(await savedMoves(page));
    if (engine.outcome !== 'ongoing') break;
    if (engine.player !== 0) continue;
    await press(page, engine.search(5, 200_000, 2_000).best as number);
  }
  await expect(page.getByRole('heading', { name: /You win|Computer wins|Draw/ })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Replay' })).toBeVisible();
  expect(errors).toEqual([]);

  await page.goto('/#/games');
  await expect(page.getByRole('row', { name: /Novice/ })).toContainText('1');
});

test('a full two-player game, its replay, and a refresh', async ({ page }) => {
  const { moves, outcome } = await selfPlay([4, 1]);
  await start(page, [/One device/]);
  const half = Math.floor(moves.length / 2);
  for (const code of moves.slice(0, half)) await press(page, code);
  await page.reload();
  for (const code of moves.slice(half)) await press(page, code);

  const headline = outcome.startsWith('draw') ? 'Draw' : outcome.startsWith('win:0') ? 'Ivory wins' : 'Graphite wins';
  await expect(page.getByRole('heading', { name: headline })).toBeVisible();
  expect(await savedMoves(page)).toEqual(moves);

  await page.reload();
  await page.getByRole('button', { name: 'To the start' }).click();
  await expect(page.getByText('Start position')).toBeVisible();
  await expect(point(page, 'a7')).toHaveAccessibleName('a7, empty');
  const slider = page.getByRole('slider', { name: 'Replay' });
  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', new RegExp(`Move 1 of ${moves.length}`));
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText(`Move 3 of ${moves.length}`)).toBeVisible();
});

test('the board can be played from the keyboard', async ({ page }) => {
  await start(page, [/One device/]);
  await page.locator('.point[tabindex="0"]').focus();
  await expect(point(page, 'a7')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(point(page, 'd6')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(point(page, 'd6')).toHaveAccessibleName('d6, ivory piece');
  await expect(page.getByRole('status')).toContainText('Ivory places on d6. Graphite to move');
  await page.keyboard.press('Space');
  await expect(page.getByRole('status')).toContainText('That point is taken');
});

test('leaving a thinking computer and coming back', async ({ page }) => {
  await start(page, [/^Computer$/, /Master/, /Graphite/]);
  await expect(page.getByRole('heading', { name: 'Computer is thinking' })).toBeVisible();
  await expect.poll(() => page.workers().length).toBe(1);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect.poll(() => page.workers().length).toBe(0);
  await page.getByRole('link', { name: /Continue/ }).click();
  await expect(page.getByRole('heading', { name: 'Place a piece' })).toBeVisible({ timeout: 15_000 });
  expect(await savedMoves(page)).toHaveLength(1);
});

test('resign, restart and clear', async ({ page }) => {
  await start(page, [/One device/]);
  await point(page, 'a7').click();
  await page.getByRole('button', { name: 'Restart' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restart' }).click();
  await expect(point(page, 'a7')).toHaveAccessibleName(/empty/);
  await point(page, 'a7').click();
  await page.getByRole('button', { name: 'Resign' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Resign' }).click();
  await expect(page.getByRole('heading', { name: 'Ivory wins' })).toBeVisible();

  await page.goto('/#/games');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await page.goto('/#/settings');
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export' }).click(),
  ]);
  await page.getByRole('button', { name: 'Delete all' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete all' }).click();
  await expect(page.getByText('All saved games have been deleted.')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles(await file.path());
  await expect(page.getByText('Added: 1. Already here: 0. Rejected: 0.')).toBeVisible();
});

test('the whole tutorial', async ({ page }) => {
  await page.goto('/#/morris/learn/1');
  const lessons: string[][] = [
    ['a7', 'g1'],
    ['d5'],
    ['b4'],
    ['g4', 'g7'],
    ['d7', 'd6', 'f2', 'd6', 'd7', 'e3'],
    ['e3', 'g7'],
    ['f4', 'g4'],
    ['f4', 'f6', 'g4'],
  ];
  for (const [i, names] of lessons.entries()) {
    await expect(page.getByText(`Lesson ${i + 1} of 8`)).toBeVisible();
    if (i === 1) {
      await point(page, 'a7').click();
      await expect(page.getByText('Not quite. Try another move.')).toBeVisible();
      await expect(point(page, 'a7')).toHaveAccessibleName(/empty/);
    }
    for (const name of names) {
      await expect(point(page, name)).toHaveAccessibleName(/available/);
      await point(page, name).click();
    }
    await page.getByRole('link', { name: i < 7 ? 'Next lesson' : 'Play a game' }).click();
  }
  await expect(page).toHaveURL(/#\/morris$/);
});

import { expect, type Page } from '@playwright/test';
import { needs3D, point, savedMoves, start } from './helpers';
import { visitor } from './origin';
import { test } from './test';

/** Share of ivory-bright pixels in a strip that runs down from a point of the page. */
async function ivory(page: Page, x: number, y: number): Promise<number> {
  const [width, height] = [8, 56];
  const shot = await page.screenshot({ clip: { x: x - width / 2, y, width, height } });
  // An empty page, because the site itself allows no data: pictures.
  const desk = await page.context().newPage();
  const share = await desk.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const { width: w, height: h } = image;
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.drawImage(image, 0, 0);
    const { data: rgba } = context.getImageData(0, 0, w, h);
    let bright = 0;
    for (let i = 0; i < rgba.length; i += 4) if (Math.min(...rgba.subarray(i, i + 3)) > 130) bright++;
    return bright / (w * h);
  }, shot.toString('base64'));
  await desk.close();
  return share;
}

/** Waits until the 3D scene stands and returns its place on the page. */
async function scene(page: Page) {
  const stage = page.locator('.stage-3d');
  const box = await stage.boundingBox();
  if (!box) throw new Error('no stage');
  // A new canvas is 300 by 150 pixels and transparent until the scene stands.
  const canvas = stage.locator('canvas').first();
  await expect.poll(async () => (await canvas.boundingBox())?.height, { timeout: 30_000 }).toBeCloseTo(box.height, 0);
  await expect(stage.locator('div[style*="opacity"]').first()).toHaveCSS('opacity', '1');
  return { box };
}

const TO = 'Choose where to go';
type Path = readonly (readonly [x: number, y: number, title?: string])[];
/** Where to press for a first move that takes more than one press, and what the page says after each. */
const PATHS: Readonly<Record<string, Readonly<Record<'desktop' | 'phone', Path>>>> = {
  // d3 to e3 has black men in front and behind, so f3 says which ones to take.
  fanorona: {
    desktop: [[0.5, 0.36, TO], [0.5, 0.46, 'Which men do you take?'], [0.5, 0.545]],
    phone: [[0.5, 0.38, TO], [0.5, 0.46, 'Which men do you take?'], [0.5, 0.54]],
  },
  // The attacker on f2 stands in front of the others and has room beside him.
  hnefatafl: { desktop: [[0.5, 0.71, TO], [0.56, 0.71]], phone: [[0.5, 0.65, TO], [0.56, 0.65]] },
  // The pawn in the middle of level B, and the cell in front of it.
  raumschach: { desktop: [[0.655, 0.695, TO], [0.655, 0.64]], phone: [[0.746, 0.695, TO], [0.746, 0.64]] },
};

for (const [name, viewport, still] of [
  ['desktop', { width: 1440, height: 900 }, true],
  ['phone', { width: 390, height: 844 }, false],
] as const) {
  test.describe(name, () => {
    test.use({ viewport, storageState: visitor({ board: 'low', reduceMotion: still }) });

    test('the 3D board takes presses and gives way to the keyboard', async ({ page, browserName }) => {
      await needs3D(page, browserName);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await start(page, [/One device/]);
      const { box } = await scene(page);
      // Walk down the middle line until both sides have placed a piece on it.
      const x = box.x + box.width / 2;
      let first = 0;
      for (let y = 0.1; y < 0.95 && (await savedMoves(page)).length < 2; y += 0.03) {
        await page.mouse.click(x, box.y + box.height * y);
        await page.waitForTimeout(150);
        if (!first && (await savedMoves(page)).length === 1) first = box.y + box.height * y;
      }
      const moves = await savedMoves(page);
      expect(moves).toHaveLength(2);
      for (const p of moves) expect([1, 9, 17, 21, 13, 5]).toContain(p);
      // The ivory piece must really stand on the board, not only in the saved game.
      await expect.poll(() => ivory(page, x, first), { timeout: 30_000 }).toBeGreaterThan(0.25);
      await page.screenshot({ path: `test-results/screens/3d-${name}.png` });

      await expect(page.locator('.stage-keys')).toHaveCSS('opacity', '0');
      await page.locator('.point[tabindex="0"]').focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('.stage-keys')).toHaveCSS('opacity', '1');
      await page.keyboard.press('Enter');
      await expect(point(page, 'a7')).toHaveAccessibleName('a7, ivory piece');
      expect(errors).toEqual([]);
    });

    test('a piece in the hand goes back to its place on the 3D board', async ({ page, browserName }) => {
      await needs3D(page, browserName);
      const use = async (board: string) => {
        await page.evaluate((settings) => localStorage.setItem('zeroluck.settings', settings), JSON.stringify({ board, reduceMotion: true }));
        await page.reload();
      };
      // Without a graphics card every press takes seconds in 3D, so the pieces are placed on the flat board.
      await page.goto('/#/morris');
      await use('flat');
      await start(page, [/One device/]);
      const placing = 'd3 d2 d1 a4 a1 g1 g4 d6 d7 f4 e4 c4 c3 b4 d3 d3 e3 c5 f2';
      for (const name of placing.split(' ')) await point(page, name).click();
      await expect.poll(async () => (await savedMoves(page)).length).toBe(19);
      await use('low');
      const { box } = await scene(page);
      const d7 = () => page.mouse.click(box.x + box.width / 2, box.y + box.height * (name === 'phone' ? 0.27 : 0.2));
      const picked = page.locator('.stage-keys .point[aria-pressed="true"]');

      await d7();
      await expect(picked).toHaveAccessibleName(/^d7,/);
      await page.screenshot({ path: `test-results/screens/3d-${name}-picked.png` });
      await d7();
      await expect(picked).toHaveCount(0);

      await point(page, 'c5').press('Enter');
      await expect(picked).toHaveAccessibleName(/^c5,/);
      // The flat board lies on top while the keyboard is in use.
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await d7();
      await expect(picked).toHaveAccessibleName(/^d7,/);
      await page.keyboard.press('Escape');
      await expect(picked).toHaveCount(0);

      await d7();
      await expect(picked).toHaveCount(1);
      await page.mouse.click(box.x + 6, box.y + 6);
      await expect(picked).toHaveCount(0);
      expect(await savedMoves(page)).toHaveLength(19);
    });

    for (const game of ['bagh-chal', 'gomoku', 'twelve-mens-morris', 'hex', 'fanorona', 'hnefatafl', 'raumschach'] as const) {
      test(`the 3D board of ${game} takes a press`, async ({ page, browserName }) => {
        await needs3D(page, browserName);
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await start(page, [/One device/], game);
        const { box } = await scene(page);
        const before = await page.screenshot({ clip: box });
        const confirm = page.getByRole('button', { name: 'Place here' });
        const path = PATHS[game]?.[name] ?? [];
        for (const [u, v, title] of path) {
          await page.mouse.click(box.x + box.width * u, box.y + box.height * v);
          if (title) await expect(page.getByRole('heading', { name: title })).toBeVisible();
        }
        for (let y = 0.5; path.length === 0 && y < 0.75 && (await savedMoves(page)).length === 0; y += 0.03) {
          await page.mouse.click(box.x + box.width / 2, box.y + box.height * y);
          await page.waitForTimeout(150);
          if (await confirm.isVisible()) await confirm.click();
        }
        await expect.poll(async () => (await savedMoves(page)).length).toBe(1);
        // Let the piece land before the picture is taken.
        await page.waitForTimeout(1500);
        const after = await page.screenshot({ path: `test-results/screens/3d-${name}-${game}.png`, clip: box });
        expect(after.equals(before)).toBe(false);
        expect(errors).toEqual([]);
      });
    }
  });
}

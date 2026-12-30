import { type Browser, expect, type Page } from '@playwright/test';
import { noOverflow, point, savedMoves, start } from './helpers';
import { button, heading, invite, join, Lab, myTurn } from './lab';
import { ORIGIN, visitor } from './origin';
import { test } from './test';

const time = (page: Page, side: 'top' | 'bottom') => page.locator(`.seat-${side}`).getByRole('timer');
const status = (page: Page) => page.getByRole('status');

/** Chooses a time by the words of its option. */
async function choose(page: Page, label: string | RegExp, game = 'morris') {
  await page.goto(`/#/${game}`);
  const select = page.getByRole('combobox');
  const name = await select.locator('option').filter({ hasText: label }).textContent();
  await select.selectOption({ label: name ?? '' });
}

test('a game on one device with a clock: run out, warning, reload and replay', async ({ page }) => {
  await page.clock.install();
  await choose(page, '3 min + 2 s');
  await page.getByRole('radio', { name: /One device/ }).press('Space');
  await button(page, 'Start game').click();
  await expect(time(page, 'bottom')).toHaveText('3:00');
  await page.clock.runFor(30_000);
  await expect(time(page, 'bottom')).toHaveText('3:00');
  await point(page, 'a7').click();
  await page.clock.runFor(60_500);
  await expect(time(page, 'top')).toHaveText('2:00');

  // A reload stops the clock and nothing else.
  await page.reload();
  await expect(time(page, 'top')).toHaveText(/^(2:00|1:5\d)$/);
  await point(page, 'd7').click();
  await expect(time(page, 'top')).toHaveText(/^(2:02|2:01|2:00)$/);

  await button(page, 'Pause').click();
  await expect(heading(page, 'Paused')).toBeVisible();
  await page.clock.runFor(100_000);
  await point(page, 'g7').click();
  await expect(point(page, 'g7')).toHaveAccessibleName('g7, empty');
  await button(page, 'Resume').first().click();

  await page.clock.runFor(125_000);
  await expect(status(page).last()).toHaveText('Ivory: 60 seconds left');
  await page.clock.runFor(40_000);
  await expect(status(page).last()).toHaveText('Ivory: 20 seconds left');
  await expect(time(page, 'bottom')).toHaveClass(/low/);
  await page.clock.runFor(20_000);
  await expect(heading(page, 'Graphite wins')).toBeVisible();
  await expect(page.locator('.prompt').getByText('Out of time: Ivory')).toBeVisible();
  await expect(time(page, 'bottom')).toHaveText('0:00');

  await button(page, 'To the start').click();
  await expect(time(page, 'bottom')).toHaveText('3:00');
  // The last choice is still there.
  await page.goto('/#/gomoku');
  await expect(page.getByRole('combobox')).toHaveValue('0');
  await page.goto('/#/games');
  await expect(page.getByText('· 3+2')).toBeVisible();
});

test('the strongest level keeps to its clock with a custom time', async ({ page }) => {
  await choose(page, 'Custom', 'bagh-chal');
  await page.getByRole('radio', { name: 'Master' }).press('Space');
  await page.getByRole('spinbutton', { name: 'Minutes' }).fill('0');
  await button(page, 'Start game').click();
  await expect(page).toHaveURL(/#\/bagh-chal$/);
  await page.getByRole('spinbutton', { name: 'Minutes' }).fill('1');
  await page.getByRole('spinbutton', { name: 'Seconds per turn' }).fill('0');
  await button(page, 'Start game').click();
  await expect(time(page, 'top')).toHaveText('1:00');
  for (const name of ['c3', 'b3', 'd3']) {
    await point(page, name).click();
    await expect(page.locator('.seat-top .seat.active')).toHaveCount(0, { timeout: 6_000 });
  }
  await expect(time(page, 'top')).toHaveText(/^0:[45]\d$/);
});

test('the computer plays itself: pause, step, speed, the same game again', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/morris');
  await page.getByRole('radio', { name: /^Watch/ }).press('Space');
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await expect(page.getByText('The computer never plays by chance.')).toBeVisible();
  await page.getByRole('group', { name: /^Ivory/ }).getByRole('radio', { name: 'Novice' }).press('Space');
  await page.getByRole('group', { name: /^Graphite/ }).getByRole('radio', { name: 'Casual' }).press('Space');
  await page.getByRole('spinbutton', { name: 'Game number' }).fill('41');
  await button(page, 'Another number').click();
  await button(page, /^Watch$/).click();
  await expect(page.getByText('Game number 42')).toBeVisible();

  await button(page, 'Pause').click();
  await expect(heading(page, 'Paused')).toBeVisible();
  const before = await savedMoves(page);
  expect(before.length).toBeGreaterThanOrEqual(4);
  await button(page, 'One move').click();
  await expect.poll(async () => (await savedMoves(page)).length).toBe(before.length + 1);
  await page.getByRole('radio', { name: 'Fast' }).press('Space');
  await button(page, 'Resume').click();
  await expect.poll(async () => (await savedMoves(page)).length, { timeout: 15_000 }).toBeGreaterThan(before.length + 8);
  await button(page, 'Pause').click();
  await expect(heading(page, 'Paused')).toBeVisible();
  const first = await savedMoves(page);

  // The same number once more.
  await button(page, 'Restart').click();
  await expect.poll(async () => (await savedMoves(page)).length).toBeGreaterThanOrEqual(4);
  await page.getByRole('radio', { name: 'Fast' }).press('Space');
  await expect.poll(async () => (await savedMoves(page)).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(first.length);
  expect((await savedMoves(page)).slice(0, first.length)).toEqual(first);

  await page.goto('/#/games');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('Computer: Novice – Casual')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  expect(errors).toEqual([]);
});

async function timedPair(browser: Browser, options = {}, settings: object = {}) {
  const lab = new Lab(browser);
  const own = { time: { initial: 180, increment: 2 }, ...settings };
  const [host, guest] = [await lab.visitor(options, own), await lab.visitor(options, settings)];
  for (const page of [host, guest]) await page.clock.install();
  const link = await invite(host);
  await join(guest, link);
  await Promise.all([expect(guest.locator('.board')).toBeVisible(), myTurn(host)]);
  return { lab, host, guest };
}

test('an online game with clocks: both see them, they stop without a connection, and time decides', async ({
  browser,
}) => {
  const { lab, host, guest } = await timedPair(browser);
  for (const page of [host, guest]) await expect(time(page, 'top')).toHaveText('3:00');
  await point(host, 'a7').click();
  await myTurn(guest);
  const both = async (ms: number) => {
    // Together, so that neither finds the other silent.
    for (let i = 0; i < ms; i += 2_000) {
      await Promise.all([host.clock.runFor(2_000), guest.clock.runFor(2_000)]);
      await guest.waitForTimeout(20);
    }
  };
  await both(60_000);
  for (const face of [time(host, 'top'), time(guest, 'bottom')]) await expect(face).toHaveText(/^(2:00|1:5\d)$/);

  lab.cut(guest);
  await expect(host.getByText('Both clocks are stopped.').first()).toBeVisible();
  const stopped = await time(host, 'top').textContent();
  await host.clock.runFor(60_000);
  await expect(time(host, 'top')).toHaveText(stopped ?? '');
  lab.restore(guest);
  await guest.reload();
  await both(4_000);
  await myTurn(guest);
  await both(124_000);
  await expect(heading(host, 'You win')).toBeVisible();
  await expect(host.locator('.prompt').getByText('Your opponent ran out of time')).toBeVisible();
  await expect(guest.locator('.prompt').getByText('Your time ran out')).toBeVisible();
});

const SIZES = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
  small: { width: 320, height: 568 },
  landscape: { width: 844, height: 390 },
} as const;

for (const [size, locale, theme] of [
  ['desktop', 'en', 'dark'],
  ['desktop', 'ru', 'light'],
  ['phone', 'ru', 'dark'],
  ['small', 'ru', 'oled'],
  ['small', 'en', 'light'],
  ['landscape', 'ru', 'dark'],
] as const) {
  test(`clock and watch screens: ${size}, ${locale}, ${theme}`, async ({ browser, browserName }) => {
    // The other tests of this file cover its behaviour, screens.e2e.ts its layout.
    test.skip(browserName === 'webkit', 'turning the clock on by minutes takes WebKit too long');
    test.setTimeout(180_000);
    const context = await browser.newContext({
      viewport: SIZES[size],
      locale,
      hasTouch: size !== 'desktop',
      baseURL: ORIGIN,
      storageState: visitor({ theme, board: 'flat' }),
    });
    const page = await context.newPage();
    await page.clock.install();
    const shoot = async (name: string, fullPage = false) => {
      await page.clock.runFor(500);
      // Transitions go by real time.
      await page.waitForTimeout(250);
      await noOverflow(page);
      await page.screenshot({ path: `test-results/screens/clock-${size}-${locale}-${theme}-${name}.png`, fullPage });
    };
    await choose(page, /Custom|Своё/);
    await shoot('1-setup', true);
    await page.getByRole('radio', { name: /^(Watch|Смотреть)/ }).press('Space');
    await shoot('2-setup-watch', true);
    await button(page, /^(Watch|Смотреть)$/).click();
    await expect(page.locator('.watch')).toBeVisible();
    await shoot('3-watch');
    await button(page, /^(Pause|Пауза)$/).click();
    await shoot('4-watch-paused');

    for (const [game, points] of [['morris', ['a7', 'd7', 'g7']], ['bagh-chal', ['c3']], ['gomoku', ['h8', 'j8']]] as const) {
      await choose(page, /15/, game);
      await start(page, [/One device|Одно устройство/], game);
      for (const name of points) await point(page, name).click();
      await page.clock.runFor(61_000);
      await shoot(`5-${game}`);
    }
    await page.clock.runFor(822_000);
    await shoot('6-low');
    await button(page, /^(Pause|Пауза)$/).click();
    await shoot('7-paused');
    await page.clock.runFor(1_000);
    await button(page, /^(Resume|Продолжить)$/).first().click();
    await page.clock.runFor(30_000);
    await expect(page.getByRole('slider')).toBeVisible();
    await shoot('8-time-up');
    await page.goto('/#/games');
    await shoot('9-games');

    // The fullest a player's line gets: level, pieces and hours.
    for (const game of ['morris', 'bagh-chal'] as const) {
      await choose(page, /Custom|Своё/, game);
      await page.getByRole('radio', { name: /^(Seasoned|Бывалый)$/ }).press('Space');
      await page.getByRole('spinbutton').first().fill('100');
      await button(page, /^(Start game|Начать партию)$/).click();
      await point(page, game === 'morris' ? 'a7' : 'c3').click();
      await shoot(`10-computer-${game}`);
      const crowded = () => page.evaluate(() =>
        [...document.querySelectorAll('.seat')].some((seat) => {
          const boxes = [...seat.children].filter((c) => !c.classList.contains('sr-only')).map((c) => c.getBoundingClientRect());
          const name = seat.querySelector('.seat-name');
          return (
            boxes.some((box, i) => i > 0 && box.left < (boxes[i - 1]?.right ?? 0) - 0.5) ||
            (name !== null && name.scrollWidth > name.clientWidth) ||
            seat.scrollWidth > seat.clientWidth
          );
        }),
      );
      expect(await crowded()).toBe(false);
      // Some systems have a much wider font than others.
      await page.evaluate(() =>
        document.documentElement.style.setProperty('--sans', '"DejaVu Sans", Verdana, sans-serif'),
      );
      await shoot(`11-wide-font-${game}`);
      expect(await crowded()).toBe(false);
    }
    await context.close();
  });
}

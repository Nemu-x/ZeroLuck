import { readFile } from 'node:fs/promises';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { newEngine, noOverflow, point, press, selfPlay } from './helpers';
import { Lab } from './lab';

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const confirm = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true }).click();

/** Creates a room as Ivory and returns the link the page shows. */
async function invite(page: Page): Promise<string> {
  await page.goto('/#/morris');
  for (const name of [/^(By link|По ссылке)$/, /^(Ivory|Светлые)/]) {
    await page.getByRole('radio', { name }).check({ force: true });
  }
  await button(page, /^(Create a link|Создать ссылку)$/).click();
  return page.getByRole('textbox').inputValue();
}

async function join(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await button(page, /^(Join the game|Вступить в игру)$/).click();
}

const myTurn = (page: Page) => expect(page.locator('.seat-bottom .seat.active')).toBeVisible();

async function pair(browser: Browser): Promise<{ lab: Lab; host: Page; guest: Page; link: string }> {
  const lab = new Lab(browser);
  const [host, guest] = [await lab.visitor(), await lab.visitor()];
  const link = await invite(host);
  await join(guest, link);
  await Promise.all([expect(guest.locator('.board')).toBeVisible(), myTurn(host)]);
  return { lab, host, guest, link };
}

/** Plays a line of moves, each on the page of the player whose turn it is. */
async function playOn(host: Page, guest: Page, before: readonly number[], moves: readonly number[]): Promise<void> {
  const engine = await newEngine(before);
  for (const code of moves) {
    const page = engine.player === 0 ? host : guest;
    await myTurn(page);
    await press(page, code);
    engine.apply(code);
  }
}

test('a whole game by link, with reloads, history and statistics', async ({ browser }) => {
  const { moves, outcome } = await selfPlay([4, 1]);
  const lab = new Lab(browser);
  const [host, guest] = [await lab.visitor(), await lab.visitor()];
  const errors: string[] = [];
  for (const page of [host, guest]) page.on('pageerror', (e) => errors.push(e.message));

  const link = await invite(host);
  expect(link).toBe(host.url());
  await expect(heading(host, 'Waiting for your friend')).toBeVisible();
  await expect(host.getByRole('img', { name: 'QR code with the invite link' })).toBeVisible();
  await button(host, 'Copy link').click();
  await expect(button(host, 'Copied')).toBeVisible();
  expect(await host.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await host.reload();
  await expect(host.getByRole('textbox')).toHaveValue(link);

  await guest.goto(link);
  await expect(guest.getByText('each of you may see the other’s IP address')).toBeVisible();
  const loads = lab.loads;
  await guest.waitForTimeout(500);
  expect(lab.loads).toBe(loads);
  await button(guest, 'Join the game').click();
  await expect(heading(host, 'Place a piece')).toBeVisible();
  await expect(heading(guest, 'Opponent’s turn')).toBeVisible();

  // The guest plays Graphite, so the board is turned and a press out of turn does nothing.
  const [near, far] = [await point(guest, 'a7').boundingBox(), await point(guest, 'a1').boundingBox()];
  expect(near?.y).toBeGreaterThan(far?.y ?? Infinity);
  await point(guest, 'a7').click();
  await expect(point(guest, 'a7')).toHaveAccessibleName('a7, empty');

  const [a, b] = [Math.floor(moves.length / 3), Math.floor((2 * moves.length) / 3)];
  await playOn(host, guest, [], moves.slice(0, a));
  await guest.reload();
  await playOn(host, guest, moves.slice(0, a), moves.slice(a, b));
  await host.reload();
  await playOn(host, guest, moves.slice(0, b), moves.slice(b));

  const [mine, theirs] = outcome.startsWith('draw')
    ? ['Draw', 'Draw']
    : outcome.startsWith('win:0')
      ? ['You win', 'Opponent wins']
      : ['Opponent wins', 'You win'];
  await expect(heading(host, mine)).toBeVisible();
  await expect(heading(guest, theirs)).toBeVisible();

  const secret = link.split('/').at(-1) as string;
  for (const [page, title] of [[host, mine], [guest, theirs]] as const) {
    await page.goto('/#/games');
    await expect(page.getByRole('table')).toHaveCount(1);
    await expect(page.getByRole('table', { name: 'Against people online' })).toContainText('1');
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await page.getByRole('link', { name: new RegExp(title) }).click();
    await expect(heading(page, title)).toBeVisible();
    await expect(page.getByText(`Move ${moves.length} of ${moves.length}`)).toBeVisible();
    await expect(button(page, 'Play again')).toHaveCount(0);

    await page.goto('/#/settings');
    const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Export').click()]);
    const text = await readFile(await file.path(), 'utf8');
    expect(JSON.parse(text).games).toHaveLength(1);
    expect(text).not.toContain(secret);
    expect(text).not.toMatch(/secret|seed/i);
  }
  expect(errors).toEqual([]);
});

test('undo, draw, resignation and a rematch', async ({ browser }) => {
  const { host, guest } = await pair(browser);
  await expect(button(host, 'Take back')).toBeDisabled();
  await point(host, 'a7').click();
  await expect(point(guest, 'a7')).toHaveAccessibleName('a7, ivory piece');

  await button(host, 'Take back').click();
  await confirm(host, 'Ask');
  await expect(heading(guest, 'Your opponent wants to take back a move')).toBeVisible();
  await button(guest, 'Accept').click();
  await expect(point(guest, 'a7')).toHaveAccessibleName(/empty/);
  await myTurn(host);
  await point(host, 'd6').click();

  await button(guest, 'Draw').click();
  await confirm(guest, 'Offer');
  await expect(guest.getByText('You offered a draw').first()).toBeVisible();
  await button(host, 'Decline').click();
  await expect(guest.getByText('Your opponent declined the draw').first()).toBeVisible();

  await button(guest, 'Resign').click();
  await confirm(guest, 'Resign');
  await expect(heading(host, 'You win')).toBeVisible();
  await expect(heading(guest, 'Opponent wins')).toBeVisible();

  await button(host, 'Play again').click();
  await expect(guest.getByText('Your opponent wants to play again').first()).toBeVisible();
  await button(guest, 'Play again').click();
  // The sides swap, so now the guest begins.
  await myTurn(guest);
  await expect(heading(guest, 'Place a piece')).toBeVisible();
  await expect(heading(host, 'Opponent’s turn')).toBeVisible();

  await button(host, 'Draw').click();
  await confirm(host, 'Offer');
  await button(guest, 'Accept').click();
  for (const page of [host, guest]) {
    await expect(heading(page, 'Draw')).toBeVisible();
    await page.goto('/#/games');
    await expect(page.getByRole('listitem')).toHaveCount(2);
  }
});

test('leaving, coming back and losing the network', async ({ browser }) => {
  const { lab, host, guest } = await pair(browser);
  await point(host, 'a7').click();
  await myTurn(guest);
  await guest.getByRole('link', { name: 'Leave' }).click();
  await expect(heading(host, 'Your opponent left')).toBeVisible();
  await point(host, 'd7').click();
  await expect(point(host, 'd7')).toHaveAccessibleName('d7, empty');

  await guest.getByRole('link', { name: /Continue/ }).click();
  await myTurn(guest);
  await point(guest, 'g7').click();
  await expect(point(host, 'g7')).toHaveAccessibleName('g7, graphite piece');

  lab.cut(host);
  for (const page of [host, guest]) await expect(heading(page, 'Reconnecting')).toBeVisible();
  await button(host, 'Try again').click({ timeout: 15_000 });
  await expect(heading(host, 'No connection service answers')).toBeVisible();
  lab.restore(host);
  await button(host, 'Try again').click();
  await expect(heading(host, 'Place a piece')).toBeVisible();
  await point(host, 'd6').click();
  await expect(point(guest, 'd6')).toHaveAccessibleName('d6, ivory piece');
});

test('a third visitor, damaged links and a second tab', async ({ browser }) => {
  const { lab, host, guest, link } = await pair(browser);
  const third = await lab.visitor();
  await join(third, link);
  await expect(heading(third, 'This game already has two players')).toBeVisible();
  await point(host, 'a7').click();
  await expect(point(guest, 'a7')).toHaveAccessibleName('a7, ivory piece');

  await third.goto(link.slice(0, -4));
  await expect(heading(third, 'This link is incomplete')).toBeVisible();

  const tab = await guest.context().newPage();
  await tab.goto(link);
  await expect(heading(tab, 'This game is open in another tab')).toBeVisible();
  await button(tab, 'Play here').click();
  await expect(heading(guest, 'This game is open in another tab')).toBeVisible();
  await myTurn(tab);
  await point(tab, 'd6').click();
  await expect(point(host, 'd6')).toHaveAccessibleName('d6, graphite piece');
});

test('an invitation that fails, is retried and cancelled', async ({ browser }) => {
  const lab = new Lab(browser);
  const [host, guest] = [await lab.visitor(), await lab.visitor()];
  lab.cut(host);
  const link = await invite(host);
  await expect(heading(host, 'No connection service answers')).toBeVisible();
  lab.restore(host);
  await button(host, 'Try again').click();
  await expect(heading(host, 'Waiting for your friend')).toBeVisible();

  const flipped = link.endsWith('A') ? 'E' : 'A';
  await join(guest, link.slice(0, -1) + flipped);
  await expect(heading(guest, 'This link does not fit the game')).toBeVisible();
  await expect(heading(host, 'Someone opened a damaged link')).toBeVisible();

  await host.goto('/#/games');
  await expect(host.getByRole('link', { name: /Waiting for a friend/ })).toBeVisible();
  await host.goBack();
  await button(host, 'Cancel').click();
  await expect(host).toHaveURL(/#\/morris$/);
  await host.goto('/#/games');
  await expect(host.getByRole('listitem')).toHaveCount(0);
});

test('nothing connects outside online play', async ({ browser }) => {
  const lab = new Lab(browser);
  const page = await lab.visitor();
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('websocket', (s) => requests.push(s.url()));
  for (const path of ['', 'morris', 'games', 'settings', 'morris/learn/1']) await page.goto(`/#/${path}`);
  await page.goto('/#/morris');
  await page.getByRole('radio', { name: 'By link' }).check({ force: true });
  await page.waitForLoadState('networkidle');
  expect(lab.loads).toBe(0);
  expect(requests.filter((url) => /RoomScreen|transport/.test(url) || !url.startsWith(new URL(page.url()).origin))).toEqual([]);
});

test('an online move from the keyboard is announced to both', async ({ browser }) => {
  const { host, guest } = await pair(browser);
  await host.locator('.point[tabindex="0"]').focus();
  await host.keyboard.press('Enter');
  await expect(host.locator('p[role=status]')).toContainText('Ivory places on a7. Opponent’s turn');
  await expect(guest.locator('p[role=status]')).toContainText('Ivory places on a7. Place a piece');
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
  ['phone', 'en', 'light'],
  ['phone', 'ru', 'dark'],
  ['small', 'en', 'dark'],
  ['small', 'ru', 'oled'],
  ['landscape', 'ru', 'dark'],
] as const) {
  test(`online screens: ${size}, ${locale}, ${theme}`, async ({ browser }) => {
    const lab = new Lab(browser);
    const options = { viewport: SIZES[size], locale, hasTouch: size !== 'desktop' };
    const host = await lab.visitor(options, { theme });
    const guest = await lab.visitor(options, { theme });
    if (size !== 'desktop') {
      await host.addInitScript(() => Object.assign(navigator, { share: () => Promise.resolve() }));
    }
    const shoot = async (page: Page, name: string) => {
      await page.waitForTimeout(500);
      await noOverflow(page);
      await page.screenshot({ path: `test-results/screens/online-${size}-${locale}-${name}.png`, fullPage: true });
    };
    await host.goto('/#/morris');
    await host.getByRole('radio', { name: /^(By link|По ссылке)$/ }).check({ force: true });
    await shoot(host, '1-setup');
    lab.cut(host);
    const link = await invite(host);
    await expect(host.locator('.room-status button')).toBeVisible();
    await shoot(host, '2-invite-failed');
    lab.restore(host);
    await host.locator('.room-status button').click();
    await expect(host.locator('.thinking')).toBeVisible();
    await shoot(host, '3-invite');
    await guest.goto(link);
    await shoot(guest, '4-join');
    await button(guest, /^(Join the game|Вступить в игру)$/).click();
    await myTurn(host);
    await shoot(host, '5-start');
    await playOn(host, guest, [], [0, 8, 1, 9]);
    await button(guest, /^(Draw|Ничья)$/).click();
    await shoot(guest, '6-draw-dialog');
    await confirm(guest, locale === 'en' ? 'Offer' : 'Предложить');
    await expect(button(host, /^(Decline|Отказаться)$/)).toBeVisible();
    await shoot(host, '7-draw-offered');
    await shoot(guest, '8-draw-sent');
    await button(host, /^(Decline|Отказаться)$/).click();
    await guest.getByRole('link', { name: /^(Leave|Выйти)$/ }).click();
    await expect(heading(host, /^(Your opponent left|Соперник вышел)$/)).toBeVisible();
    await shoot(host, '9-opponent-left');
    await shoot(guest, '10-home');
    await guest.goBack();
    await myTurn(host);
    await button(host, /^(Resign|Сдаться)$/).click();
    await confirm(host, locale === 'en' ? 'Resign' : 'Сдаться');
    await expect(host.getByRole('slider')).toBeVisible();
    await button(host, /^(Play again|Сыграть ещё)$/).click();
    await expect(button(guest, /^(Decline|Отказаться)$/)).toBeVisible();
    await shoot(guest, '11-rematch-offered');
    await shoot(host, '12-rematch-sent');
    const third = await lab.visitor(options, { theme });
    await join(third, link);
    await expect(heading(third, /two players|два игрока/)).toBeVisible();
    await shoot(third, '13-full');
    await guest.goto('/#/games');
    await shoot(guest, '14-games');
  });
}

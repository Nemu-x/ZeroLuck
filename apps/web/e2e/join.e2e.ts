import { expect, type Page } from '@playwright/test';
import { noOverflow } from './helpers';
import { button, heading, invite, Lab, myTurn } from './lab';
import { visitor } from './origin';
import { test } from './test';

const copied = (page: Page, text: string | null) =>
  page.addInitScript((value) => {
    navigator.clipboard.readText = async () => {
      if (value === null) throw new DOMException('no', 'NotAllowedError');
      return value;
    };
  }, text);

test('a message copied from a chat leads into the match', async ({ browser }) => {
  const lab = new Lab(browser);
  const [host, guest] = [await lab.visitor(), await lab.visitor()];
  const link = await invite(host, 'morris');
  await copied(guest, `Let’s play Nine Men’s Morris ${link}`);
  await guest.goto('/');
  await button(guest, /^Join by link/).click();
  await button(guest, 'Paste the link').click();
  await button(guest, 'Join the game').click();
  await expect(guest.locator('.board')).toBeVisible();
  await myTurn(host);
});

test('a link can be pasted by hand, and mistakes are explained', async ({ browser }) => {
  const lab = new Lab(browser);
  const [host, guest] = [await lab.visitor(), await lab.visitor()];
  const link = await invite(host, 'hex');
  await copied(guest, null);
  await guest.goto('/');
  await button(guest, /^Join by link/).click();
  await button(guest, 'Paste the link').click();
  const field = guest.getByRole('textbox');
  await expect(field).toBeFocused();
  await field.fill('hello');
  await button(guest, 'Join the game').click();
  await expect(guest.getByRole('alert')).toContainText('There is no invite here');
  await field.fill(link.slice(0, -4));
  await expect(guest.getByRole('alert')).toHaveCount(0);
  await field.press('Enter');
  await expect(guest.getByRole('alert')).toContainText('Part of it was lost');
  await field.fill(link);
  await expect(heading(guest, 'A friend invites you to play')).toBeVisible();
  expect(guest.url()).toBe(link);
});

test('the page of an invite tells the way into the app', async ({ browser }) => {
  const lab = new Lab(browser);
  const [host, guest] = [await lab.visitor(), await lab.visitor()];
  const link = await invite(host);
  await guest.goto(link);
  await button(guest, 'Play in the app').click();
  await expect(guest.getByRole('status')).toContainText('Join by link');
  if (test.info().project.name === 'chromium') {
    await expect(guest.getByText('The link is copied.')).toBeVisible();
    expect(await guest.evaluate(() => navigator.clipboard.readText())).toBe(link);
  }
  // The app itself has nothing to tell.
  const app = await lab.visitor();
  await app.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await app.goto(link);
  await expect(button(app, 'Join the game')).toBeVisible();
  await expect(button(app, 'Play in the app')).toHaveCount(0);
});

test('the open window of the app takes invites and stays put otherwise', async ({ browser }) => {
  const lab = new Lab(browser);
  const [host, app] = [await lab.visitor(), await lab.visitor()];
  const link = await invite(host);
  await app.addInitScript(() => {
    Object.defineProperty(window, 'launchQueue', {
      value: { setConsumer: (take: (launch: object) => void) => Object.assign(window, { launch: take }) },
    });
  });
  const launch = (targetURL: string) =>
    app.evaluate((url) => (window as unknown as { launch: (l: object) => void }).launch({ targetURL: url }), targetURL);
  await app.goto('/#/morris/learn/2');
  const lesson = app.url();
  // Repeated by the browser when a page is loaded again.
  await launch(link);
  expect(app.url()).toBe(lesson);
  await app.waitForTimeout(1_200);
  await launch(new URL('/', lesson).href);
  expect(app.url()).toBe(lesson);
  await launch(link);
  await expect(heading(app, 'A friend invites you to play')).toBeVisible();
});

for (const [size, viewport] of Object.entries({
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
  small: { width: 320, height: 568 },
  landscape: { width: 844, height: 390 },
})) {
  for (const theme of ['dark', 'light']) {
    test(`joining by link fits the screen: ${size}, ${theme}`, async ({ browser }) => {
      const lab = new Lab(browser);
      const page = await lab.visitor({ viewport, locale: 'ru-RU', storageState: visitor({ theme, board: 'flat' }) });
      const shoot = async (name: string) => {
        await page.waitForTimeout(500);
        await noOverflow(page);
        await page.screenshot({ path: `test-results/screens/join-${size}-${theme}-${name}.png` });
      };
      await page.goto('/');
      await shoot('home');
      await button(page, /^Войти по ссылке/).click();
      await page.getByRole('textbox').fill('привет');
      await page.getByRole('textbox').press('Enter');
      await shoot('dialog');
      await page.goto(`/#/morris/room/${'a'.repeat(22)}/${'b'.repeat(43)}`);
      await button(page, 'Играть в приложении').click();
      await shoot('app');
    });
  }
}

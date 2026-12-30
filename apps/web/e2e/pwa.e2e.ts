import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, type BrowserContextOptions, expect, type Page } from '@playwright/test';
import { createInvite } from '@zeroluck/network/invite';
import { href } from '../src/app/router';
import { buildSite, Pages } from './deployment';
import { GAME_IDS, noOverflow, point, savedMoves } from './helpers';
import { button, heading } from './lab';
import { test } from './test';

let folder: string;
/** Two versions of the site, and one with offline mode switched off. */
let [first, second, off] = ['', '', ''];
let pages: Pages;

test.beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'zeroluck-'));
  [first, second, off] = ['first', 'second', 'off'].map((name) => join(folder, name)) as [string, string, string];
  await buildSite(first, 'first');
  await buildSite(second, 'second');
  await buildSite(off, 'off', false);
});
test.afterAll(() => rm(folder, { recursive: true, force: true }));
test.beforeEach(async () => {
  pages = new Pages(first);
  await pages.start();
});
test.afterEach(() => pages.stop());

async function visit(browser: Browser, settings: object = { board: 'flat' }, options: BrowserContextOptions = {}): Promise<Page> {
  const context = await browser.newContext({
    serviceWorkers: 'allow',
    storageState: {
      cookies: [],
      origins: [
        {
          origin: new URL(pages.url).origin,
          localStorage: [{ name: 'zeroluck.settings', value: JSON.stringify({ locale: 'en', ...settings }) }],
        },
      ],
    },
    ...options,
  });
  const page = await context.newPage();
  await page.goto(pages.url);
  return page;
}

const complete = 'The whole site is on this device.';
async function settled(page: Page, text = complete): Promise<void> {
  await page.goto(`${pages.url}#/settings`);
  await expect(page.getByText(text)).toBeVisible({ timeout: 20_000 });
}

/** Which builds the code on this page came from. */
const builds = (page: Page) =>
  page.evaluate(() => [...new Set((globalThis as unknown as { builds: string[] }).builds)]);
const cacheNames = (page: Page) => page.evaluate(() => caches.keys());
const lookForUpdate = (page: Page) =>
  page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())?.update()));

/** Deploys and lets the open page find out about it. */
async function deploy(page: Page, dir: string): Promise<void> {
  pages.dir = dir;
  await lookForUpdate(page);
  await expect
    .poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting)), {
      timeout: 30_000,
    })
    .toBe(true);
}

async function startGame(page: Page, game = 'morris', against = 'One device'): Promise<void> {
  await page.goto(`${pages.url}#/${game}`);
  await page.getByRole('radio', { name: new RegExp(`^${against}`) }).press('Space');
  await button(page, 'Start game').click();
  await expect(page).toHaveURL(new RegExp(`#/${game}/game/`));
}

test('without internet: start, every 3D board, and a game against the computer', async ({ browser }) => {
  // Seven scenes after each other, and the machines of the CI draw them without a graphics card.
  test.setTimeout(240_000);
  const visitor = await visit(browser, { board: 'low', reduceMotion: true });
  await settled(visitor);
  const sockets: string[] = [];
  await visitor.close();
  await pages.stop();

  const page = await visitor.context().newPage();
  page.on('websocket', (socket) => sockets.push(socket.url()));
  await page.goto(pages.url);
  await expect(page.locator('.hero-board')).toHaveCount(GAME_IDS.length);
  for (const game of GAME_IDS) {
    await startGame(page, game);
    const canvas = page.locator('.stage-3d canvas').first();
    await expect.poll(async () => (await canvas.boundingBox())?.height, { timeout: 30_000 }).toBeGreaterThan(200);
  }

  await page.goto(`${pages.url}#/morris`);
  for (const name of [/^Computer/, /Novice/, /^Ivory/]) await page.getByRole('radio', { name }).press('Space');
  await button(page, 'Start game').click();
  await expect(page.locator('.stage-3d canvas').first()).toBeVisible({ timeout: 30_000 });
  // The board for the keyboard lies behind the 3D one. The answer comes from the engine in its own worker.
  await page.locator('.point[tabindex="0"]').focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await savedMoves(page)).length, { timeout: 15_000 }).toBe(2);

  await page.goto(`${pages.url}licences.html`);
  await expect(heading(page, /^three /)).toBeVisible();
  expect(sockets).toEqual([]);

  // Nothing but the files of the site is kept.
  const [name = ''] = await cacheNames(page);
  const kept = await page.evaluate(async (n) => (await (await caches.open(n)).keys()).map((r) => r.url), name);
  for (const url of kept) expect(url.startsWith(pages.url)).toBe(true);
});

test('with little data only the small part is loaded, and the rest on demand', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'allow', locale: 'en' });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  });
  const page = await context.newPage();
  await page.goto(pages.url);
  await settled(page, 'All games work without internet.');
  expect(pages.requests.filter((name) => /transport|RoomScreen|licences/.test(name))).toEqual([]);

  await pages.stop();
  await startGame(page, 'gomoku');
  // The 3D board is not here, so the flat one takes over.
  await point(page, 'h8').click();
  await expect.poll(async () => (await savedMoves(page)).length).toBe(1);
  await settled(page, 'All games work without internet.');
  await button(page, 'Download everything').click();
  await expect(page.getByText('The download did not finish.')).toBeVisible();

  await pages.start();
  await button(page, 'Download everything').click();
  await expect(page.getByText(complete)).toBeVisible();
  await context.close();
});

test('an update waits for the game, for other tabs and for a yes', async ({ browser }) => {
  const page = await visit(browser, { board: 'low', reduceMotion: true });
  await settled(page);
  await startGame(page);
  await deploy(page, second);
  await expect(page.getByText('A new version is ready.')).toHaveCount(0);

  // The server has forgotten the files of the first version. This page has not.
  await page.reload();
  await expect(page.locator('.stage-3d canvas').first()).toBeVisible({ timeout: 30_000 });
  await startGame(page, 'gomoku');
  await expect(page.locator('.stage-3d canvas').first()).toBeVisible({ timeout: 30_000 });
  expect(await builds(page)).toEqual(['first']);

  const other = await page.context().newPage();
  await other.goto(pages.url);
  await expect(other.getByText('A new version is ready.')).toBeVisible();
  await button(other, 'Update').click();
  await expect(other.getByText('open in another tab')).toBeVisible();
  expect(await builds(other)).toEqual(['first']);
  expect(await builds(page)).toEqual(['first']);
  await page.close();
  await button(other, 'Update').click();
  await expect.poll(() => builds(other).catch(() => [])).toEqual(['second']);

  await settled(other);
  await expect(other.getByText('A new version is ready.')).toHaveCount(0);
  expect(await cacheNames(other)).toHaveLength(1);
  await other.goto(`${pages.url}#/games`);
  await expect(other.getByRole('listitem')).toHaveCount(2);
});

test('an update starts by itself with the next visit, once', async ({ browser }) => {
  const page = await visit(browser);
  await settled(page);
  await deploy(page, second);
  await expect(page.getByText('A new version is ready.').first()).toBeVisible({ timeout: 30_000 });
  let loads = 0;
  page.on('load', () => loads++);
  await page.reload();
  await expect.poll(() => builds(page).catch(() => [])).toEqual(['second']);
  await page.waitForTimeout(1_000);
  expect(loads).toBeLessThanOrEqual(2);
  await settled(page);
});

test('an invitation is answered with the new version, because both players need the same', async ({ browser }) => {
  const page = await visit(browser);
  await settled(page);
  await deploy(page, second);
  const link = pages.url + href.room('morris', createInvite());
  await page.goto(link);
  await page.reload();
  await expect.poll(() => builds(page).catch(() => [])).toEqual(['second']);
  expect(page.url()).toBe(link);
  await expect(heading(page, 'A friend invites you to play')).toBeVisible();
});

test('a half finished deployment changes nothing', async ({ browser }) => {
  const page = await visit(browser);
  await settled(page);
  pages.dir = second;
  pages.mixed.set('index.html', first);
  await lookForUpdate(page).catch(() => undefined);
  await page.waitForTimeout(1_500);
  await page.reload();
  expect(await builds(page)).toEqual(['first']);
  expect(await page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting))).toBe(false);

  pages.mixed.clear();
  await deploy(page, second);
  await page.reload();
  await expect.poll(() => builds(page).catch(() => [])).toEqual(['second']);
});

test('a page whose files are gone gets the new version by reloading', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'allow', locale: 'en' });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  });
  const page = await context.newPage();
  await page.goto(pages.url);
  await settled(page, 'All games work without internet.');
  pages.dir = second;
  await page.goto(`${pages.url}#/morris/room/${'a'.repeat(4)}`);
  await expect(heading(page, 'This link is incomplete')).toBeVisible();
  await page.goto(`${pages.url}#/morris`);
  await page.getByRole('radio', { name: /^Friend online/ }).press('Space');
  await button(page, 'Create a link').click();
  await expect(heading(page, 'The game could not be loaded')).toBeVisible({ timeout: 15_000 });
  await button(page, 'Reload').click();
  await expect(heading(page, 'Waiting for your friend')).toBeVisible({ timeout: 15_000 });
  expect(await builds(page)).toEqual(['second']);
  await context.close();
});

test('downloading again loads the site again and keeps the games', async ({ browser }) => {
  const page = await visit(browser);
  await startGame(page);
  await point(page, 'a7').click();
  await settled(page);
  await pages.stop();
  await button(page, 'Download again').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText(complete)).toBeVisible();

  await pages.start();
  pages.requests.length = 0;
  await button(page, 'Download again').click();
  await expect.poll(() => pages.requests.filter((name) => name === 'sw.js').length).toBeGreaterThan(0);
  await expect(page.getByText(complete)).toBeVisible({ timeout: 15_000 });
  await page.goto(`${pages.url}#/games`);
  await expect(page.getByRole('listitem')).toHaveCount(1);
});

test('the kill switch removes the worker and its files, not the games', async ({ browser }) => {
  const page = await visit(browser);
  await startGame(page);
  await point(page, 'a7').click();
  await settled(page);
  pages.dir = off;
  await lookForUpdate(page).catch(() => undefined);
  const gone = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistration()) === undefined);
  await expect.poll(gone).toBe(true);
  // The open page still has its own files.
  await startGame(page, 'bagh-chal');
  expect(await builds(page)).toEqual(['first']);

  await page.goto(`${pages.url}#/games`);
  await page.reload();
  expect(await builds(page)).toEqual(['off']);
  await expect.poll(() => cacheNames(page)).toEqual([]);
  expect(await gone()).toBe(true);
  await expect(page.getByRole('listitem')).toHaveCount(2);
});

test('browsers can install it', async ({ browser }) => {
  const page = await visit(browser, {}, { viewport: { width: 320, height: 568 } });
  await settled(page);
  const session = await page.context().newCDPSession(page);
  const { errors, url } = await session.send('Page.getAppManifest');
  expect(errors).toEqual([]);
  expect(url).toBe(`${pages.url}manifest.en.webmanifest`);
  const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
  // Private windows, which tests use, never install anything.
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual([]);
  for (const lang of ['en', 'ru']) {
    const { icons, scope } = JSON.parse(await readFile(join(first, `manifest.${lang}.webmanifest`), 'utf8'));
    expect(scope).toBe('./');
    for (const { src } of icons) expect(await readdir(first)).toContain(src.slice(2));
  }

  await expect(heading(page, 'Install')).toHaveCount(0);
  await page.evaluate(() => {
    const offer = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(offer, { prompt: async () => void (document.title = 'asked') });
    dispatchEvent(offer);
  });
  await button(page, 'Install ZeroLuck').click();
  await expect(page).toHaveTitle('asked');
  await expect(heading(page, 'Install')).toHaveCount(0);
});

for (const [locale, theme] of [['en', 'light'], ['ru', 'dark'], ['ru', 'oled']] as const) {
  test(`the settings and the notice fit a small phone: ${locale}, ${theme}`, async ({ browser }) => {
    const page = await visit(browser, { locale, theme }, { viewport: { width: 320, height: 568 } });
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: false }));
    await page.goto(`${pages.url}#/settings`);
    await expect(page.getByText(/The whole site is on|Весь сайт сохранён/)).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await deploy(page, second);
    await expect(page.locator('.update')).toBeVisible();
    await expect(heading(page, /^(Install|Установка)$/)).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: `test-results/screens/app-${locale}-${theme}.png`, fullPage: true });
    await button(page, /^(Later|Позже)$/).click();
    await expect(page.locator('.update')).toHaveCount(0);
  });
}

test('the same commit gives the same files', async () => {
  const again = join(folder, 'again');
  await buildSite(again, 'first');
  const names = (await readdir(first, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
  expect(names.length).toBeGreaterThan(30);
  for (const { name, parentPath } of names) {
    const path = join(parentPath, name);
    const [a, b] = await Promise.all([readFile(path), readFile(path.replace(first, again))]);
    expect(a.equals(b), name).toBe(true);
  }
});

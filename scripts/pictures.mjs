// Draws the icons and the picture for link previews into apps/web/public, from
// icon.svg and a 3D board of the site itself. Run `pnpm build` first, then
// `pnpm pictures`. The results are committed, so that a build needs no browser.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const web = new URL('../apps/web/', import.meta.url);
const { chromium } = createRequire(new URL('package.json', web))('@playwright/test');
const out = (name) => fileURLToPath(new URL(`public/${name}`, web));

const [, inside] = readFileSync(out('icon.svg'), 'utf8').match(/<svg[^>]*>(.*)<\/svg>/s);
const [background, ...lines] = inside.split(/(?=<(?!\/))/);
const mark = lines.join('');
const svg = (size, content) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">${content}</svg>`;

/** The mark at a share of its size, so that round masks and cut corners spare it. */
const scaled = (share) => `<g transform="translate(16 16) scale(${share}) translate(-16 -16)">${mark}</g>`;
const square = '<rect width="32" height="32" fill="#0c1119"/>';
const ICONS = {
  'icon-192.png': [192, background + mark],
  'icon-512.png': [512, background + mark],
  // Android may cut everything outside a circle of 80%.
  'icon-maskable.png': [512, square + scaled(0.95)],
  // Only the shape counts, the system paints it.
  'icon-monochrome.png': [512, scaled(0.95).replaceAll(/stroke="#\w+"/g, 'stroke="#fff"')],
  // iOS rounds the corners itself and turns transparent ones black.
  'apple-touch-icon.png': [180, square + mark],
};

async function drawIcons(browser) {
  for (const [name, [size, content]] of Object.entries(ICONS)) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg(size, content)}`);
    await page.screenshot({ path: out(name), omitBackground: true });
    await page.close();
  }
}

/** A game of Nine Men's Morris with pieces of both sides all over the board. */
const GAME = {
  v: 1,
  id: 'picture',
  game: 'morris',
  rules: '1.0',
  variant: 'standard',
  seats: [{ kind: 'human' }, { kind: 'human' }],
  moves: [9, 11, 13, 15, 3, 1, 19, 5, 8, 7, 23, 10, 12, 17, 16],
  result: null,
  startedAt: 0,
  updatedAt: 0,
};

/** The page of a game with everything but its 3D board hidden, and the name of the site beside it. */
const STYLE = `
  .table > :not(.table-stage), .update { display: none !important; }
  .table { display: block !important; padding: 0 !important; max-width: none !important; }
  .table-stage { position: fixed !important; inset: -34px -40px -34px 440px; mask-image: linear-gradient(90deg, transparent, #000 150px); }
  .stage { width: 100% !important; height: 100% !important; max-width: none !important; }
  #title { position: fixed; left: 72px; top: 0; height: 630px; z-index: 9; display: flex; flex-direction: column; justify-content: center; }
  #title b { font-size: 92px; font-weight: 700; letter-spacing: -0.045em; line-height: 1; margin: 26px 0 30px -4px; }
  #title span { font-size: 38px; line-height: 1.3; color: #a5b0c1; }
`;

async function drawPreview(browser) {
  const server = await preview({
    root: fileURLToPath(web),
    logLevel: 'warn',
    preview: { port: Number(process.env.E2E_PORT ?? 4917), strictPort: true },
  });
  try {
    const url = server.resolvedUrls.local[0];
    const page = await browser.newPage({
      viewport: { width: 1200, height: 630 },
      // The security policy of the site would forbid the added style.
      bypassCSP: true,
      serviceWorkers: 'block',
    });
    await page.addInitScript(() => {
      const settings = { theme: 'dark', board: 'high', locale: 'en', sound: false, reduceMotion: true };
      localStorage.setItem('zeroluck.settings', JSON.stringify(settings));
    });
    await page.goto(`${url}#/settings`);
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import' }).click();
    const text = JSON.stringify({ format: 'zeroluck-games', version: 1, games: [GAME] });
    await (await chooser).setFiles({ name: 'game.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await page.getByText('Added: 1.').waitFor();
    await page.goto(`${url}#/morris/game/picture`);
    await page.locator('.stage-3d canvas').first().waitFor();
    await page.addStyleTag({ content: STYLE });
    await page.evaluate((logo) => {
      const title = document.createElement('div');
      title.id = 'title';
      title.innerHTML = `${logo}<b>ZeroLuck</b><span>No dice. No luck.<br>Just skill.</span>`;
      document.body.append(title);
    }, svg(96, scaled(1.45)));
    // The board grows into its new place and the textures are drawn.
    await page.waitForTimeout(4_000);
    await page.screenshot({ path: out('social.jpg'), type: 'jpeg', quality: 82 });
  } finally {
    await server.close();
  }
}

const browser = await chromium.launch();
try {
  await drawIcons(browser);
  await drawPreview(browser);
} finally {
  await browser.close();
}

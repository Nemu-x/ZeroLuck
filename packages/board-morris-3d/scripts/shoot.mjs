// Renders the demo and saves screenshots. Usage: node scripts/shoot.mjs <out-dir> [name-filter]
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const out = process.argv[2] ?? 'test-results';
const filter = new RegExp(process.argv[3] ?? '.');
mkdirSync(out, { recursive: true });

const desktop = { width: 1280, height: 800 };
const phone = { width: 390, height: 780 };
/** `then` switches to another position; `at` lists the milliseconds to photograph after that. */
const shots = [
  { name: 'opening', shot: 'opening' },
  { name: 'midgame', shot: 'early' },
  { name: 'selected', shot: 'selected' },
  { name: 'capture', shot: 'mill' },
  { name: 'win', shot: 'won' },
  { name: 'phone', shot: 'early', size: phone, scale: 2 },
  { name: 'phone-selected-medium', shot: 'selected', size: phone, scale: 2, quality: 'medium' },
  { name: 'low', shot: 'mill', quality: 'low' },
  { name: 'medium', shot: 'mill', quality: 'medium' },
  { name: 'flipped', shot: 'mill', quality: 'medium', extra: '&flipped' },
  { name: 'nohints', shot: 'mill', quality: 'medium', extra: '&nohints' },
  { name: 'anim-place', shot: 'before', then: 'mill', at: [280, 520, 900, 1300] },
  { name: 'anim-capture', shot: 'mill', then: 'taken', at: [250, 500, 750] },
  { name: 'anim-win', shot: 'last', then: 'won', at: [1100, 1500, 2100, 3600] },
  { name: 'reduced', shot: 'last', then: 'won', at: [450], quality: 'medium', extra: '&reduced' },
  { name: 'orbit', shot: 'mill', drag: [500, 160] },
  { name: 'square', shot: 'early', size: { width: 700, height: 700 }, quality: 'medium' },
].filter((s) => filter.test(s.name));

const server = await createServer({
  root: fileURLToPath(new URL('../demo', import.meta.url)),
  server: { port: 0 },
  logLevel: 'error',
});
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  // CHROMIUM points at an already installed build when Playwright's own is missing.
  executablePath: process.env.CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.env.GL_ARGS?.split(' ') ?? [])],
});

let failed = false;
try {
  for (const s of shots) {
    const page = await browser.newPage({
      viewport: s.size ?? desktop,
      deviceScaleFactor: s.scale ?? 1,
    });
    page.on('console', (m) => {
      if (m.type() !== 'error' && m.type() !== 'warning') return;
      if (/GPU stall/.test(m.text())) return;
      console.log(`${s.name}: ${m.text()}`);
      failed ||= m.type() === 'error';
    });
    page.on('pageerror', (e) => {
      console.log(`${s.name}: ${e.stack}`);
      failed = true;
    });
    await page.goto(`${base}?bare&shot=${s.shot}&quality=${s.quality ?? 'high'}${s.extra ?? ''}`);
    await page.waitForSelector('canvas');
    await page.waitForTimeout(2200);
    if (s === shots[0]) {
      console.log(
        await page.evaluate(() => {
          const gl = document.createElement('canvas').getContext('webgl2');
          const info = gl?.getExtension('WEBGL_debug_renderer_info');
          return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown renderer';
        }),
      );
    }
    if (s.drag) {
      await page.mouse.move(300, 300);
      await page.mouse.down();
      await page.mouse.move(300 + s.drag[0], 300 + s.drag[1], { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(600);
    }
    if (!s.then) {
      await page.screenshot({ path: `${out}/${s.name}.png` });
    } else {
      const started = Date.now();
      await page.evaluate((then) => {
        for (const b of document.querySelectorAll('nav button')) if (b.textContent === then) b.click();
      }, s.then);
      for (const at of s.at) {
        await page.waitForTimeout(Math.max(0, at - (Date.now() - started)));
        const real = Date.now() - started;
        await page.screenshot({ path: `${out}/${s.name}-${at}.png` });
        console.log(`${s.name} ${at} taken at ${real} ms`);
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;

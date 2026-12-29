// Behaviour the screenshots cannot show: idle frames, taps, drags, jumps, remounts, network.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const root = fileURLToPath(new URL('../demo', import.meta.url));
await build({ root, logLevel: 'error' });
const server = await preview({ root, preview: { port: 0 }, logLevel: 'error' });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.env.GL_ARGS?.split(' ') ?? [])],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('request', (r) => {
    if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) problems.push(`request: ${r.url()}`);
  });
  await page.addInitScript(() => {
    window.draws = 0;
    window.live = 0;
    const proto = WebGL2RenderingContext.prototype;
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = proto[name];
      proto[name] = function (...args) {
        window.draws++;
        return original.apply(this, args);
      };
    }
    // Buffers and textures created minus deleted.
    for (const kind of ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer']) {
      const [create, remove] = [proto[`create${kind}`], proto[`delete${kind}`]];
      proto[`create${kind}`] = function () {
        window.live++;
        return create.call(this);
      };
      proto[`delete${kind}`] = function (o) {
        if (o) window.live--;
        return remove.call(this, o);
      };
    }
  });
  const press = (label) =>
    page.evaluate((l) => {
      for (const b of document.querySelectorAll('nav button')) if (b.textContent === l) b.click();
    }, label);
  const clicked = () => page.evaluate(() => document.querySelector('[data-clicked]').dataset.clicked);
  const drawsIn = async (ms) => {
    const before = await page.evaluate(() => window.draws);
    await page.waitForTimeout(ms);
    return (await page.evaluate(() => window.draws)) - before;
  };

  for (const quality of ['low', 'medium', 'high']) {
    await page.goto(`${base}?bare&shot=selected&quality=${quality}`);
    await page.waitForSelector('canvas');
    const timeline = [];
    for (let i = 0; i < 8; i++) timeline.push(await drawsIn(500));
    console.log(`${quality}: draw calls per 500 ms after load: ${timeline.join(' ')}`);
    assert.equal(timeline.at(-1), 0, `${quality}: idle board must not draw`);

    await page.mouse.click(846, 533);
    assert.equal(await clicked(), '12', `${quality}: tap on a target`);
    await page.mouse.click(1155, 635);
    await page.mouse.click(430, 533);
    assert.equal(await clicked(), '12', `${quality}: tray and non-target taps are ignored`);
    await page.mouse.move(824, 207);
    await page.mouse.down();
    await page.mouse.move(1000, 260, { steps: 5 });
    await page.mouse.up();
    assert.equal(await clicked(), '12', `${quality}: a drag is not a tap`);
    await page.waitForTimeout(700);
    assert.equal(await drawsIn(500), 0, `${quality}: idle after orbit`);

    for (const step of ['slid', 'last', 'won', 'mill', 'taken', 'opening', 'won', 'before', 'mill']) {
      await press(step);
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(2500);
    assert.equal(await drawsIn(500), 0, `${quality}: idle after jumps`);
    const live = await page.evaluate(() => window.live);

    await press('flip');
    await page.waitForTimeout(600);
    await press('flip');
    await page.waitForTimeout(600);
    const again = await page.evaluate(() => window.live);
    assert.ok(Math.abs(again - live) <= 2, `${quality}: resources grow (${live} to ${again})`);

    await press('mounted');
    await page.waitForTimeout(1500);
    const left = await page.evaluate(() => [window.live, document.querySelectorAll('canvas').length]);
    await press('mounted');
    await page.waitForTimeout(1500);
    assert.ok((await page.evaluate(() => window.live)) > left[0], `${quality}: remounts`);
    console.log(`${quality}: ok, GPU objects ${live} mounted, ${left[0]} after unmount`);
  }
  assert.deepEqual(problems, []);
} finally {
  await browser.close();
  await server.close();
}

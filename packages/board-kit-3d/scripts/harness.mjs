// Shared by the boards' scripts: photographs and behaviour checks on production builds.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

export * from './extra.mjs';

const DESKTOP = { width: 1280, height: 800 };

/** Builds the demo at `root`, serves it and opens a browser for the length of `work`. */
async function withDemo(root, work) {
  await build({ root, logLevel: 'error' });
  const server = await preview({ root, preview: { port: 0 }, logLevel: 'error' });
  let browser;
  try {
    browser = await chromium.launch({
      // CHROMIUM points at an already installed build when Playwright's own is missing.
      executablePath: process.env.CHROMIUM,
      args: [
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        ...(process.env.GL_ARGS?.split(' ') ?? []),
      ],
    });
    await work(browser, server.resolvedUrls.local[0]);
  } finally {
    await browser?.close();
    await server.close();
  }
}

/** The board fades in; on a busy machine that can start late. */
const faded = (page) =>
  page.waitForFunction(() => {
    const shade = document.querySelector('canvas')?.parentElement.parentElement;
    return shade && getComputedStyle(shade).opacity === '1';
  });

/** Presses a button of the demo page, visible or not. */
export const press = (page, label) =>
  page.evaluate((l) => {
    for (const b of document.querySelectorAll('nav button')) if (b.textContent === l) b.click();
  }, label);

/**
 * Saves screenshots. In a shot, `then` switches to another position and `at`
 * lists the milliseconds to photograph after that; `act` does anything else.
 * Usage: node shoot.mjs <out-dir> [name-filter]
 */
export async function shoot(root, all) {
  const out = process.argv[2] ?? 'test-results';
  const filter = new RegExp(process.argv[3] ?? '.');
  const shots = all.filter((s) => filter.test(s.name));
  mkdirSync(out, { recursive: true });
  await withDemo(root, async (browser, base) => {
    for (const s of shots) {
      const page = await browser.newPage({
        viewport: s.size ?? DESKTOP,
        deviceScaleFactor: s.scale ?? 1,
        hasTouch: s.touch ?? false,
      });
      page.on('console', (m) => {
        if (m.type() !== 'error' && m.type() !== 'warning') return;
        if (/GPU stall|THREE\.Clock/.test(m.text())) return;
        console.log(`${s.name}: ${m.text()}`);
        if (m.type() === 'error') process.exitCode = 1;
      });
      page.on('pageerror', (e) => {
        console.log(`${s.name}: ${e.stack}`);
        process.exitCode = 1;
      });
      await page.goto(`${base}?bare&shot=${s.shot}&quality=${s.quality ?? 'high'}${s.extra ?? ''}`);
      await page.waitForSelector('canvas');
      await page.waitForTimeout(1800);
      await faded(page);
      await page.waitForTimeout(400);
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
      await s.act?.(page);
      if (!s.then) {
        await page.screenshot({ path: `${out}/${s.name}.png`, clip: s.clip });
      } else {
        const started = Date.now();
        await press(page, s.then);
        for (const at of s.at) {
          await page.waitForTimeout(Math.max(0, at - (Date.now() - started)));
          const real = Date.now() - started;
          await page.screenshot({ path: `${out}/${s.name}-${at}.png` });
          console.log(`${s.name} ${at} taken at ${real} ms`);
        }
      }
      await page.close();
    }
  });
}

function instrument() {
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
  const contexts = new Set();
  window.contexts = () => [...contexts].filter((c) => !c.isContextLost()).length;
  // Buffers and textures created minus deleted.
  for (const kind of ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer']) {
    const [create, remove] = [proto[`create${kind}`], proto[`delete${kind}`]];
    proto[`create${kind}`] = function () {
      window.live++;
      contexts.add(this);
      return create.call(this);
    };
    proto[`delete${kind}`] = function (o) {
      if (o) window.live--;
      return remove.call(this, o);
    };
  }
}

/** Mean and worst difference between two screenshots of one size, per colour channel of 255. */
const compare = (page, a, b) =>
  page.evaluate(
    async (sources) => {
      const pixels = await Promise.all(
        sources.map(async (source) => {
          const image = new Image();
          image.src = `data:image/png;base64,${source}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          [canvas.width, canvas.height] = [image.width, image.height];
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      let [sum, worst] = [0, 0];
      for (let i = 0; i < pixels[0].length; i++) {
        const d = Math.abs(pixels[0][i] - pixels[1][i]);
        sum += d;
        worst = Math.max(worst, d);
      }
      return { mean: sum / pixels[0].length, worst };
    },
    [a.toString('base64'), b.toString('base64')],
  );

/**
 * Behaviour that screenshots cannot show, at every quality level.
 *
 * - `all`: a position in which every point is a target; each one is tapped,
 *   dead centre and `wobble` (a share of the distance to its neighbour) off it.
 * - `some`: a position with targets and other points; the others must not answer.
 * - `jumps`: positions to rush through.
 * - `cuts`: pairs [from, to]. Moving there, with and without motion, must end in
 *   the same picture as opening the second position directly.
 * - `extra(page, tools)`: anything only this board does.
 *
 * QUALITY limits the run to some levels, PART to `idle`, `taps`, `cuts` or `extra`.
 */
export async function check(root, { all, some, jumps, cuts, wobble = 0.35, extra }) {
  const levels = process.env.QUALITY?.split(',') ?? ['low', 'medium', 'high'];
  const parts = process.env.PART?.split(',') ?? ['idle', 'taps', 'cuts', 'extra'];
  await withDemo(root, async (browser, base) => {
    const problems = [];
    const open = async (options, shot, quality, query = '') => {
      const page = await browser.newPage(options);
      page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('request', (r) => {
        if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) {
          problems.push(`request: ${r.url()}`);
        }
      });
      await page.addInitScript(instrument);
      await page.goto(`${base}?bare&shot=${shot}&quality=${quality}${query}`);
      await page.waitForSelector('canvas');
      await still(page);
      await faded(page);
      return page;
    };
    const drawsIn = async (page, ms) => {
      const before = await page.evaluate(() => window.draws);
      await page.waitForTimeout(ms);
      return (await page.evaluate(() => window.draws)) - before;
    };
    /** Waits until the board has drawn something and then stopped. */
    const still = async (page) => {
      const deadline = Date.now() + 30000;
      while ((await page.evaluate(() => window.draws)) === 0 || (await drawsIn(page, 400)) > 0) {
        assert.ok(Date.now() < deadline, 'the board never stops drawing');
      }
    };
    const clicked = (page) =>
      page.evaluate(() => document.querySelector('[data-clicked]').dataset.clicked);
    const spots = (page) => page.evaluate(() => window.spots());

    for (const quality of levels) {
      if (parts.includes('idle')) {
        const page = await open({ viewport: DESKTOP }, some.shot, quality);
        assert.equal(await drawsIn(page, 1000), 0, `${quality}: idle board must not draw`);
        const at = await spots(page);
        for (const p of some.dead) await page.mouse.click(...at[p]);
        await page.mouse.click(6, 6);
        assert.equal(await clicked(page), '', `${quality}: only targets answer`);
        await page.mouse.click(...at[some.live]);
        assert.equal(await clicked(page), String(some.live), `${quality}: a target answers`);
        const [x, y] = at[some.other];
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 150, y + 40, { steps: 5 });
        await page.mouse.up();
        assert.equal(await clicked(page), String(some.live), `${quality}: a drag is not a tap`);
        await still(page);
        assert.equal(await drawsIn(page, 600), 0, `${quality}: idle after orbit`);

        for (const step of jumps) {
          await press(page, step);
          await page.waitForTimeout(120);
        }
        await still(page);
        await page.waitForTimeout(1500);
        assert.equal(await drawsIn(page, 600), 0, `${quality}: idle after jumps`);
        const live = await page.evaluate(() => window.live);
        for (let i = 0; i < 2; i++) {
          await press(page, 'flip');
          await still(page);
        }
        const again = await page.evaluate(() => window.live);
        assert.ok(Math.abs(again - live) <= 2, `${quality}: resources grow (${live} to ${again})`);
        await press(page, 'mounted');
        await page.waitForTimeout(1200);
        const left = await page.evaluate(() => window.live);
        await press(page, 'mounted');
        await page.waitForTimeout(400);
        await still(page);
        const back = await page.evaluate(() => window.live);
        assert.ok(back > left, `${quality}: remounts`);
        await press(page, 'mounted');
        await page.waitForTimeout(1200);
        const end = await page.evaluate(() => window.live);
        // three keeps a few placeholder textures per context; losing the context frees them.
        assert.ok(left <= 12 && end <= left * 2, `${quality}: mounts leak (${left}, then ${end})`);
        assert.equal(await page.evaluate(() => window.contexts()), 0, `${quality}: context kept`);
        console.log(`${quality}: idle ok; GPU objects ${live} mounted, ${left} and ${end} unmounted`);
        await page.close();
      }

      if (parts.includes('taps')) {
        for (const [name, viewport] of [
          ['desktop', DESKTOP],
          ['phone', { width: 390, height: 780 }],
          ['small phone', { width: 320, height: 568 }],
        ]) {
          for (const flip of ['', '&flipped']) {
            const page = await open({ viewport }, all, quality, `&reduced${flip}`);
            const at = await spots(page);
            for (const [p, [x, y]] of at.entries()) {
              const near = Math.min(
                ...at.filter((_, q) => q !== p).map(([a, b]) => Math.hypot(a - x, b - y)),
              );
              const angle = p * 2.4;
              for (const off of [0, wobble]) {
                await page.mouse.click(
                  x + Math.cos(angle) * near * off,
                  y + Math.sin(angle) * near * off,
                );
                assert.equal(await clicked(page), String(p), `${quality} ${name}${flip}: point ${p}`);
              }
            }
            await page.close();
          }
          console.log(`${quality}: every point answers its taps, ${name}`);
        }
      }

      if (parts.includes('cuts')) {
        for (const [from, to] of cuts) {
          for (const motion of ['&reduced', '']) {
            const size = { viewport: { width: 640, height: 420 } };
            const moved = await open(size, from, quality, motion);
            const before = await moved.screenshot();
            await press(moved, to);
            await moved.waitForTimeout(60);
            await still(moved);
            const after = await moved.screenshot();
            const direct = await open(size, to, quality, motion);
            const fresh = await direct.screenshot();
            const same = await compare(direct, after, fresh);
            const change = await compare(direct, before, fresh);
            console.log(
              `${quality}: ${motion ? 'cut' : 'motion'} ${from} to ${to}: off by ${same.mean.toFixed(3)}, the move itself is ${change.mean.toFixed(3)}`,
            );
            // A piece may be turned a little differently, but it must stand in its new place.
            assert.ok(same.mean * 15 < change.mean, 'a move must end where the position says');
            await moved.close();
            await direct.close();
          }
        }
      }

      if (parts.includes('extra') && extra) {
        await extra({ open, spots, clicked, still, drawsIn, compare, quality });
      }
    }
    assert.deepEqual(problems, []);
  });
}

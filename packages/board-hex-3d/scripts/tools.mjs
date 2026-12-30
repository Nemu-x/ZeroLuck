// Checks both new boards need on top of the kit's; the same file in both packages.
import assert from 'node:assert/strict';
import { press } from '@zeroluck/board-kit-3d/scripts';

/** Draw calls and triangles of the last frame of a redraw, shadow and glow passes included. */
export async function cost(page) {
  await page.evaluate(() => {
    const proto = WebGL2RenderingContext.prototype;
    const frame = { draws: 0, triangles: 0 };
    window.frames = [];
    const count = (name, size, copies) => {
      const original = proto[name];
      proto[name] = function (...args) {
        frame.draws++;
        if (args[0] === this.TRIANGLES) frame.triangles += (args[size] / 3) * (copies ? args[copies] : 1);
        return original.apply(this, args);
      };
    };
    count('drawElements', 1);
    count('drawArrays', 2);
    count('drawElementsInstanced', 1, 4);
    count('drawArraysInstanced', 2, 3);
    const loop = () => {
      if (frame.draws) window.frames.push({ ...frame });
      frame.draws = frame.triangles = 0;
      requestAnimationFrame(loop);
    };
    loop();
  });
  await press(page, 'flip');
  await page.waitForTimeout(1200);
  return page.evaluate(() => window.frames.at(-1));
}

/** Loses the graphics context and gives it back: the board must look as before. */
export async function survivesContextLoss({ open, still, compare, quality }, shot) {
  const page = await open({ viewport: { width: 640, height: 420 } }, shot, quality, '&reduced');
  const before = await page.screenshot();
  await page.evaluate(async () => {
    const canvas = document.querySelector('canvas');
    const handle = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    window.old = canvas;
    handle.loseContext();
    await new Promise((done) => setTimeout(done, 200));
    handle.restoreContext();
  });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas');
    return canvas && canvas !== window.old;
  });
  await page.waitForTimeout(300);
  await still(page);
  const { mean } = await compare(page, before, await page.screenshot());
  assert.ok(mean < 0.5, `${quality}: a restored board looks different (${mean})`);
  console.log(`${quality}: context loss survived, off by ${mean.toFixed(3)}`);
  await page.close();
}

/** Leaves a position in the middle of an animation: nothing of it may stay behind. */
export async function leavesNothing({ open, still, compare, quality }, [from, through, to], wait) {
  const size = { viewport: { width: 640, height: 420 } };
  const page = await open(size, from, quality);
  await press(page, through);
  await page.waitForTimeout(wait);
  await press(page, to);
  await page.waitForTimeout(300);
  await still(page);
  const direct = await open(size, to, quality);
  const { mean } = await compare(page, await page.screenshot(), await direct.screenshot());
  assert.ok(mean < 0.05, `${quality}: ${through} left something behind (${mean})`);
  console.log(`${quality}: ${through} cut short leaves nothing, off by ${mean.toFixed(3)}`);
  await page.close();
  await direct.close();
}

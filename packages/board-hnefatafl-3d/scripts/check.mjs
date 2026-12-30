// Behaviour the screenshots cannot show. QUALITY and PART limit the run, as in the kit.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { check } from '@zeroluck/board-kit-3d/scripts';
import { cost, leavesNothing, survivesContextLoss } from './tools.mjs';

await check(fileURLToPath(new URL('../demo', import.meta.url)), {
  all: 'every',
  // The picked attacker stands on i4 (41) and can go to i5 (52).
  some: { shot: 'selected', live: 52, dead: [0, 60, 49, 48], other: 41 },
  wobble: 0.3,
  jumps: ['triple', 'king', 'escaped', 'start', 'before', 'triple', 'wall', 'closed', 'siege', 'seized', 'start', 'early'],
  cuts: [
    ['before', 'triple'],
    ['wall', 'closed'],
    ['king', 'escaped'],
    ['siege', 'seized'],
    ['escaped', 'start'],
  ],
  extra: async (tools) => {
    const { open, spots, still, drawsIn, quality } = tools;
    const page = await open({ viewport: { width: 390, height: 560 } }, 'selected', quality);
    await page.mouse.move(...(await spots(page))[52]);
    await still(page);
    assert.equal(await drawsIn(page, 500), 0, `${quality}: idle while hovering`);
    await page.close();
    await leavesNothing(tools, ['before', 'triple', 'start'], 800);
    await survivesContextLoss(tools, 'middle');
    const full = await open({ viewport: { width: 390, height: 560 } }, 'start', quality);
    const { draws, triangles } = await cost(full);
    console.log(`${quality}: ${draws} draw calls, ${Math.round(triangles)} triangles a frame`);
    await full.close();
  },
});

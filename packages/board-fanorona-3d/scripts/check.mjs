// Behaviour the screenshots cannot show. QUALITY and PART limit the run, as in the kit.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { check, cost, leavesNothing, survivesContextLoss } from '@zeroluck/board-kit-3d/scripts';

await check(fileURLToPath(new URL('../demo', import.meta.url)), {
  all: 'every',
  // f4 (32) is picked and can go to g4 (33); a1, a5 and the empty g2 are no targets.
  some: { shot: 'picked', live: 33, dead: [0, 36, 15], other: 32 },
  jumps: ['choice', 'withdrawn', 'won', 'turn3', 'ended', 'start', 'approached', 'ivory', 'last', 'won', 'picked', 'early'],
  cuts: [
    ['choice', 'approached'],
    ['choice', 'withdrawn'],
    ['turn0', 'turn1'],
    ['quiet', 'paika'],
    ['last', 'won'],
  ],
  extra: async (tools) => {
    const { open, spots, clicked, still, drawsIn, quality } = tools;
    const small = { viewport: { width: 320, height: 420 }, hasTouch: true };
    const phone = await open(small, 'choice', quality);
    const at = await spots(phone);
    for (const point of [34, 35, 27, 28, 29, 30, 31]) {
      await phone.touchscreen.tap(...at[point]);
      assert.equal(await clicked(phone), String(point), `${quality}: a tap on ${point} picks its group`);
    }
    await phone.close();
    const page = await open({ viewport: { width: 390, height: 560 } }, 'choice', quality);
    await page.mouse.move(...(await spots(page))[29]);
    await still(page);
    assert.equal(await drawsIn(page, 500), 0, `${quality}: idle while hovering`);
    await page.close();
    await leavesNothing(tools, ['choice', 'withdrawn', 'start'], 600);
    await leavesNothing(tools, ['last', 'won', 'start'], 1300);
    // The next step of a turn arrives while the piece is still on its way.
    await leavesNothing(tools, ['turn0', 'turn1', 'turn2'], 200);
    await survivesContextLoss(tools, 'turn3');
    for (const shot of ['start', 'choice']) {
      const full = await open({ viewport: { width: 390, height: 560 } }, shot, quality);
      const { draws, triangles } = await cost(full);
      console.log(`${quality}: ${shot}: ${draws} draw calls, ${Math.round(triangles)} triangles a frame`);
      await full.close();
    }
  },
});

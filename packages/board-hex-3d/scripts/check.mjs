// Behaviour the screenshots cannot show. QUALITY and PART limit the run, as in the kit;
// SIZE sets the size of the board whose cells are all tapped.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { check } from '@zeroluck/board-kit-3d/scripts';
import { cost, leavesNothing, survivesContextLoss } from './tools.mjs';

await check(fileURLToPath(new URL('../demo', import.meta.url)), {
  all: `empty&size=${process.env.SIZE ?? 13}`,
  // On 11x11 the swapped stone stands on cell 17, the only one that is not a target.
  some: { shot: 'swapped', live: 60, dead: [17], other: 61 },
  jumps: ['won', 'opened', 'swapped', 'late', 'lost', 'full', 'empty', 'opened', 'swapped', 'early'],
  cuts: [
    ['opened', 'swapped'],
    ['late', 'won'],
    ['won', 'opened'],
  ],
  extra: async (tools) => {
    const { open, spots, clicked, still, drawsIn, quality } = tools;
    const page = await open({ viewport: { width: 390, height: 560 } }, 'opened', quality);
    const at = await spots(page);
    await page.mouse.click(...at[67]);
    assert.equal(await clicked(page), '67', `${quality}: the stone answers when a swap is legal`);
    await page.mouse.move(...at[60]);
    await still(page);
    assert.equal(await drawsIn(page, 500), 0, `${quality}: idle while hovering`);
    await page.close();
    const small = { viewport: { width: 320, height: 420 }, hasTouch: true };
    const phone = await open(small, 'empty&size=13', quality);
    const cells = await spots(phone);
    for (const cell of [0, 12, 84, 97, 168]) {
      await phone.touchscreen.tap(...cells[cell]);
      assert.equal(await clicked(phone), String(cell), `${quality}: a fingertip picks cell ${cell}`);
    }
    await phone.close();
    await leavesNothing(tools, ['opened', 'swapped', 'empty'], 700);
    await survivesContextLoss(tools, 'late');
    for (const [shot, name] of [['late&size=11', '11x11'], ['full&size=13', '13x13, every cell taken']]) {
      const full = await open({ viewport: { width: 390, height: 560 } }, shot, quality);
      const { draws, triangles } = await cost(full);
      console.log(`${quality}: ${name}: ${draws} draw calls, ${Math.round(triangles)} triangles a frame`);
      await full.close();
    }
  },
});

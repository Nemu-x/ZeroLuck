// Behaviour the screenshots cannot show: idle frames, taps, drags, jumps, remounts, network,
// and what only this board does: a press that previews, commits on release and can be cancelled.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { check } from '@zeroluck/board-kit-3d/scripts';

const CENTRE = 157;

async function press({ open, spots, clicked, still, compare, quality }) {
  for (const [width, height] of [
    [390, 780],
    [320, 568],
    [320, 320],
  ]) {
    const viewport = { width, height };
    const page = await open({ viewport, hasTouch: true }, 'middle', quality);
    const at = await spots(page);
    const [x, y] = at[CENTRE];
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...points) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([a, b]) => ({ x: a, y: b })) });
    const lens = () =>
      page.evaluate(() => getComputedStyle(document.querySelector('canvas[aria-hidden]')).opacity);
    const calm = await page.screenshot();

    await touch('touchStart', [x, y]);
    await still(page);
    const held = await page.screenshot();
    assert.equal(await clicked(page), '', 'a press alone commits nothing');
    assert.equal(await lens(), '1', 'the magnifier shows');
    assert.ok((await compare(page, calm, held)).mean > 0.5, 'the preview is visible');
    await touch('touchMove', [x + 3, y + 3]);
    await touch('touchEnd');
    assert.equal(await clicked(page), String(CENTRE), 'release commits, a small tremble is forgiven');
    await still(page);
    assert.equal(await lens(), '0', 'the magnifier goes away');
    assert.ok((await compare(page, calm, await page.screenshot())).mean < 0.02, 'nothing stays behind');

    const other = CENTRE + 30;
    await touch('touchStart', at[other]);
    await page.waitForTimeout(60);
    for (let i = 1; i <= 5; i++) await touch('touchMove', [at[other][0] - i * 9, at[other][1]]);
    // The magnifier fades out; a finger still down must not keep it there.
    for (let i = 0; i < 20 && (await lens()) !== '0'; i++) await page.waitForTimeout(50);
    assert.equal(await lens(), '0', 'sliding off hides the magnifier');
    await touch('touchEnd');
    assert.equal(await clicked(page), String(CENTRE), 'sliding off cancels');

    await touch('touchStart', at[other]);
    await touch('touchStart', at[other], at[other + 5]);
    await touch('touchEnd');
    assert.equal(await clicked(page), String(CENTRE), 'a second finger cancels');
    await still(page);
    await page.close();
  }

  const page = await open({ viewport: { width: 390, height: 300 }, hasTouch: true }, 'middle', quality);
  await page.evaluate(() => {
    document.documentElement.style.cssText = 'height: auto; overflow: auto';
    document.body.style.cssText = 'height: 1500px; overflow: visible';
    document.querySelector('#root').style.height = '300px';
  });
  await page.waitForTimeout(300);
  const cdp = await page.context().newCDPSession(page);
  const swipe = (type, ...points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((y) => ({ x: 195, y })) });
  await swipe('touchStart', 250);
  for (let y = 240; y > 60; y -= 15) {
    await swipe('touchMove', y);
    await page.waitForTimeout(16);
  }
  await swipe('touchEnd');
  await page.waitForTimeout(300);
  assert.ok((await page.evaluate(() => window.scrollY)) > 60, 'a vertical swipe scrolls the page');
  assert.equal(await clicked(page), '', 'and commits nothing');
  await page.close();

  const mouse = await open({ viewport: { width: 1280, height: 800 } }, 'middle', quality);
  const at = await spots(mouse);
  const calm = await mouse.screenshot();
  await mouse.mouse.move(...at[CENTRE]);
  await still(mouse);
  const hover = await mouse.screenshot();
  assert.ok((await compare(mouse, calm, hover)).mean > 0.1, 'hovering previews');
  await mouse.mouse.move(4, 4);
  await still(mouse);
  assert.ok((await compare(mouse, calm, await mouse.screenshot())).mean < 0.02, 'and leaves no trace');
  await mouse.close();
  console.log(`${quality}: press, commit, cancel, scroll and hover ok`);
}

await check(fileURLToPath(new URL('../demo', import.meta.url)), {
  all: 'opening',
  some: { shot: 'middle', live: 157, dead: [97, 112, 113], other: 40 },
  jumps: ['won', 'before', 'won2', 'full', 'opening', 'one', 'early', 'before2', 'won2', 'middle'],
  cuts: [
    ['opening', 'one'],
    ['before', 'won'],
    ['before2', 'won2'],
    ['won', 'before'],
  ],
  extra: press,
});

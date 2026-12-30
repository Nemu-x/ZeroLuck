// Renders the demo and saves screenshots. Usage: node scripts/shoot.mjs <out-dir> [name-filter]
import { fileURLToPath } from 'node:url';
import { shoot } from '@zeroluck/board-kit-3d/scripts';

const phone = { width: 390, height: 780 };
const small = { width: 320, height: 568 };

/** Puts a finger down on a cell and leaves it there. */
const hold = (cell) => async (page) => {
  const [x, y] = await page.evaluate((c) => window.spots()[c], cell);
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(400);
};

const shots = [
  { name: 'opening', shot: 'opening' },
  { name: 'middle', shot: 'middle' },
  { name: 'close', shot: 'middle', scale: 2, clip: { x: 380, y: 180, width: 520, height: 325 } },
  { name: 'pinned', shot: 'pinned' },
  { name: 'win-slate', shot: 'won' },
  { name: 'win-shell', shot: 'won2' },
  { name: 'full', shot: 'full' },
  { name: 'phone', shot: 'middle', size: phone, scale: 2 },
  { name: 'phone-medium-win', shot: 'won2', size: phone, scale: 2, quality: 'medium' },
  { name: 'phone-touch', shot: 'middle', size: phone, scale: 2, touch: true, act: hold(157) },
  { name: 'small-medium', shot: 'middle', size: small, scale: 2, quality: 'medium' },
  { name: 'small-low', shot: 'middle', size: small, scale: 2, quality: 'low' },
  { name: 'small-touch', shot: 'middle', size: { width: 320, height: 320 }, scale: 2, quality: 'medium', touch: true, act: hold(33) },
  { name: 'low', shot: 'middle', quality: 'low' },
  { name: 'low-win', shot: 'won', quality: 'low' },
  { name: 'medium', shot: 'middle', quality: 'medium' },
  { name: 'flipped', shot: 'middle', quality: 'medium', extra: '&flipped' },
  { name: 'nohints', shot: 'middle', quality: 'medium', extra: '&nohints' },
  { name: 'anim-place', shot: 'opening', then: 'one', at: [200, 420, 560, 1100] },
  { name: 'anim-win', shot: 'before', then: 'won', at: [700, 950, 1250, 2600] },
  { name: 'orbit', shot: 'middle', drag: [500, 160] },
  { name: 'square', shot: 'middle', size: { width: 700, height: 700 }, quality: 'medium' },
];

await shoot(fileURLToPath(new URL('../demo', import.meta.url)), shots);

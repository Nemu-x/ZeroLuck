// Renders the demo and saves screenshots. Usage: node scripts/shoot.mjs <out-dir> [name-filter]
import { fileURLToPath } from 'node:url';
import { shoot } from '@zeroluck/board-kit-3d/scripts';

const phone = { width: 390, height: 560 };
const small = { width: 320, height: 420 };
const shots = [
  { name: 'desk-start', shot: 'start' },
  { name: 'desk-early', shot: 'early' },
  { name: 'desk-middle', shot: 'middle' },
  { name: 'desk-selected', shot: 'selected' },
  { name: 'desk-king', shot: 'king' },
  { name: 'desk-escaped', shot: 'escaped' },
  { name: 'desk-seized', shot: 'seized' },
  { name: 'phone-start', shot: 'start', size: phone, scale: 2 },
  { name: 'phone-selected', shot: 'selected', size: phone, scale: 2, quality: 'medium' },
  { name: 'phone-escaped', shot: 'escaped', size: phone, scale: 2 },
  { name: 'small-middle', shot: 'middle', size: small, scale: 2, quality: 'medium' },
  { name: 'small-king', shot: 'king', size: small, scale: 2, quality: 'low' },
  { name: 'light-middle', shot: 'middle', extra: '&theme=light' },
  { name: 'light-phone', shot: 'selected', size: phone, scale: 2, quality: 'medium', extra: '&theme=light' },
  { name: 'oled-middle', shot: 'middle', extra: '&theme=oled' },
  { name: 'low-middle', shot: 'middle', quality: 'low' },
  { name: 'flipped', shot: 'middle', quality: 'medium', extra: '&flipped' },
  { name: 'nohints', shot: 'middle', quality: 'medium', extra: '&nohints' },
  { name: 'anim-triple', shot: 'before', then: 'triple', at: [300, 650, 850, 1050, 1300, 2600] },
  { name: 'anim-wall', shot: 'wall', then: 'closed', at: [300, 700, 900, 1200, 2600] },
  { name: 'anim-escape', shot: 'king', then: 'escaped', at: [500, 1200, 1700, 3200] },
  { name: 'anim-seize', shot: 'siege', then: 'seized', at: [600, 900, 1300, 3000] },
  { name: 'reduced', shot: 'before', then: 'triple', at: [400], quality: 'medium', extra: '&reduced' },
  {
    name: 'loupe',
    shot: 'selected',
    size: small,
    scale: 2,
    touch: true,
    quality: 'medium',
    act: async (page) => {
      // A finger that rests on a target of the picked man.
      const [x, y] = await page.evaluate(() => window.spots()[4 * 11 + 8]);
      const client = await page.context().newCDPSession(page);
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForTimeout(400);
    },
  },
];

await shoot(fileURLToPath(new URL('../demo', import.meta.url)), shots);

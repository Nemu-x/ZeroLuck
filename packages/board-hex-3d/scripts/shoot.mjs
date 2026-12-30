// Renders the demo and saves screenshots. Usage: node scripts/shoot.mjs <out-dir> [name-filter]
import { fileURLToPath } from 'node:url';
import { shoot } from '@zeroluck/board-kit-3d/scripts';

const phone = { width: 390, height: 560 };
const small = { width: 320, height: 420 };
const shots = [
  { name: 'desk-empty', shot: 'empty' },
  { name: 'desk-early', shot: 'early' },
  { name: 'desk-late', shot: 'late', extra: '&size=13' },
  { name: 'desk-won', shot: 'won' },
  { name: 'desk-lost', shot: 'lost' },
  { name: 'desk-opened', shot: 'opened' },
  { name: 'desk-seven', shot: 'late', extra: '&size=7' },
  { name: 'phone-early', shot: 'early', size: phone, scale: 2 },
  { name: 'phone-late', shot: 'late', size: phone, scale: 2, quality: 'medium' },
  { name: 'phone-won', shot: 'won', size: phone, scale: 2 },
  { name: 'phone-opened', shot: 'opened', size: phone, scale: 2, quality: 'medium' },
  { name: 'small-late', shot: 'late', size: small, scale: 2, quality: 'medium', extra: '&size=13' },
  { name: 'small-square', shot: 'late', size: { width: 304, height: 307 }, scale: 2, quality: 'medium', extra: '&size=13' },
  { name: 'small-won', shot: 'won', size: small, scale: 2, quality: 'low', extra: '&size=13' },
  { name: 'light-early', shot: 'early', extra: '&theme=light' },
  { name: 'light-medium', shot: 'early', quality: 'medium', extra: '&theme=light' },
  { name: 'light-phone', shot: 'won', size: phone, scale: 2, extra: '&theme=light' },
  { name: 'oled-early', shot: 'early', extra: '&theme=oled' },
  { name: 'low-late', shot: 'late', quality: 'low' },
  { name: 'flipped', shot: 'early', quality: 'medium', extra: '&flipped' },
  { name: 'nohints', shot: 'early', quality: 'medium', extra: '&nohints' },
  { name: 'picked', shot: 'picked', quality: 'medium' },
  { name: 'anim-swap', shot: 'opened', then: 'swapped', at: [250, 700, 950, 1200, 1800, 2600], quality: 'medium' },
  { name: 'anim-won', shot: 'late', then: 'won', at: [250, 900, 1500, 3000], quality: 'medium' },
  { name: 'reduced', shot: 'opened', then: 'swapped', at: [400], quality: 'medium', extra: '&reduced' },
  {
    name: 'loupe',
    shot: 'late',
    size: small,
    scale: 2,
    touch: true,
    quality: 'medium',
    extra: '&size=13',
    act: async (page) => {
      // A finger that rests on a free cell in the middle of a crowded board.
      const point = await page.evaluate(() => window.spots()[6 * 13 + 7]);
      const client = await page.context().newCDPSession(page);
      const [x, y] = point;
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForTimeout(400);
    },
  },
];

await shoot(fileURLToPath(new URL('../demo', import.meta.url)), shots);

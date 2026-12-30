// Renders the demo and saves screenshots. Usage: node scripts/shoot.mjs <out-dir> [name-filter]
import { fileURLToPath } from 'node:url';
import { shoot } from '@zeroluck/board-kit-3d/scripts';

const phone = { width: 390, height: 780 };
const shots = [
  { name: 'opening', shot: 'opening' },
  { name: 'midgame', shot: 'early' },
  { name: 'selected', shot: 'selected' },
  { name: 'capture', shot: 'mill' },
  { name: 'win', shot: 'won' },
  { name: 'phone', shot: 'early', size: phone, scale: 2 },
  { name: 'phone-selected-medium', shot: 'selected', size: phone, scale: 2, quality: 'medium' },
  { name: 'low', shot: 'mill', quality: 'low' },
  { name: 'medium', shot: 'mill', quality: 'medium' },
  { name: 'flipped', shot: 'mill', quality: 'medium', extra: '&flipped' },
  { name: 'nohints', shot: 'mill', quality: 'medium', extra: '&nohints' },
  { name: 'anim-place', shot: 'before', then: 'mill', at: [280, 520, 900, 1300] },
  { name: 'anim-capture', shot: 'mill', then: 'taken', at: [250, 500, 750] },
  { name: 'anim-win', shot: 'last', then: 'won', at: [1100, 1500, 2100, 3600] },
  { name: 'reduced', shot: 'last', then: 'won', at: [450], quality: 'medium', extra: '&reduced' },
  { name: 'orbit', shot: 'mill', drag: [500, 160] },
  { name: 'square', shot: 'early', size: { width: 700, height: 700 }, quality: 'medium' },
  { name: 'twelve-start', shot: 'twelve-start' },
  { name: 'twelve-before', shot: 'twelve-before' },
  { name: 'twelve-triple', shot: 'twelve-triple' },
  { name: 'twelve-selected', shot: 'twelve-selected' },
  { name: 'twelve-full', shot: 'twelve-full' },
  { name: 'twelve-won', shot: 'twelve-won' },
  { name: 'twelve-phone-start', shot: 'twelve-start', size: phone, scale: 2 },
  { name: 'twelve-phone-triple', shot: 'twelve-triple', size: phone, scale: 2, quality: 'medium' },
  { name: 'twelve-small', shot: 'twelve-selected', size: { width: 320, height: 420 }, scale: 2, quality: 'low' },
  { name: 'twelve-low', shot: 'twelve-triple', quality: 'low' },
  { name: 'twelve-flipped', shot: 'twelve-triple', quality: 'medium', extra: '&flipped' },
  { name: 'twelve-anim-triple', shot: 'twelve-before', then: 'twelve-triple', at: [400, 900, 1300, 2600] },
  { name: 'twelve-anim-slide', shot: 'twelve-selected', then: 'twelve-slid', at: [250, 700] },
  { name: 'twelve-anim-win', shot: 'twelve-last', then: 'twelve-won', at: [1500, 2100, 3600] },
];

await shoot(fileURLToPath(new URL('../demo', import.meta.url)), shots);

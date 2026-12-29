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
];

await shoot(fileURLToPath(new URL('../demo', import.meta.url)), shots);

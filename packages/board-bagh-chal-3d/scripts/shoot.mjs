// Renders the demo and saves screenshots. Usage: node scripts/shoot.mjs <out-dir> [name-filter]
import { fileURLToPath } from 'node:url';
import { shoot } from '@zeroluck/board-kit-3d/scripts';

const phone = { width: 390, height: 780 };
const small = { width: 320, height: 568 };
const shots = [
  { name: 'opening', shot: 'opening' },
  { name: 'close', shot: 'selected', scale: 2, clip: { x: 220, y: 300, width: 640, height: 400 } },
  { name: 'midgame', shot: 'early' },
  { name: 'tigers-turn', shot: 'late' },
  { name: 'threat', shot: 'selected' },
  { name: 'trapped', shot: 'shut' },
  { name: 'win-tigers', shot: 'tigers' },
  { name: 'win-goats', shot: 'goats' },
  { name: 'phone', shot: 'early', size: phone, scale: 2 },
  { name: 'phone-threat-medium', shot: 'selected', size: phone, scale: 2, quality: 'medium' },
  { name: 'small-medium', shot: 'selected', size: small, scale: 2, quality: 'medium' },
  { name: 'small-low', shot: 'early', size: small, scale: 2, quality: 'low' },
  { name: 'low', shot: 'selected', quality: 'low' },
  { name: 'medium', shot: 'selected', quality: 'medium' },
  { name: 'flipped', shot: 'selected', quality: 'medium', extra: '&flipped' },
  { name: 'nohints', shot: 'selected', quality: 'medium', extra: '&nohints' },
  { name: 'anim-place', shot: 'opening', then: 'first', at: [250, 480, 1100] },
  { name: 'anim-step', shot: 'late', then: 'stepped', at: [220, 1000] },
  { name: 'anim-jump', shot: 'selected', then: 'jumped', at: [330, 520, 750, 1050, 1350, 2400] },
  { name: 'anim-trap', shot: 'loose', then: 'shut', at: [800, 1000, 2200] },
  { name: 'anim-win-tigers', shot: 'four', then: 'tigers', at: [1300, 1700, 2300, 4000] },
  { name: 'anim-win-goats', shot: 'net', then: 'goats', at: [1100, 1500, 2100, 4000] },
  { name: 'reduced', shot: 'four', then: 'tigers', at: [450], quality: 'medium', extra: '&reduced' },
  { name: 'orbit', shot: 'shut', drag: [500, 160] },
  { name: 'square', shot: 'early', size: { width: 700, height: 700 }, quality: 'medium' },
];

await shoot(fileURLToPath(new URL('../demo', import.meta.url)), shots);

// Renders the demo and saves screenshots. Usage: node scripts/shoot.mjs <out-dir> [name-filter]
import { fileURLToPath } from 'node:url';
import { shoot } from '@zeroluck/board-kit-3d/scripts';

const phone = { width: 390, height: 560 };
const small = { width: 320, height: 420 };
const shots = [
  { name: 'desk-start', shot: 'start' },
  { name: 'desk-early', shot: 'early' },
  { name: 'desk-choice', shot: 'choice' },
  { name: 'desk-ivory', shot: 'ivory' },
  { name: 'desk-turn', shot: 'turn3' },
  { name: 'desk-watching', shot: 'watching' },
  { name: 'desk-paika', shot: 'paika' },
  { name: 'desk-won', shot: 'won' },
  { name: 'phone-start', shot: 'start', size: phone, scale: 2 },
  { name: 'phone-choice', shot: 'choice', size: phone, scale: 2, quality: 'medium' },
  { name: 'phone-turn', shot: 'turn3', size: phone, scale: 2, quality: 'medium' },
  { name: 'phone-won', shot: 'won', size: phone, scale: 2 },
  { name: 'small-choice', shot: 'choice', size: small, scale: 2, quality: 'low' },
  { name: 'small-picked', shot: 'picked', size: small, scale: 2, quality: 'medium' },
  { name: 'light-choice', shot: 'choice', extra: '&theme=light' },
  { name: 'light-phone', shot: 'early', size: phone, scale: 2, quality: 'medium', extra: '&theme=light' },
  { name: 'oled-early', shot: 'early', extra: '&theme=oled' },
  { name: 'low-turn', shot: 'turn3', quality: 'low' },
  { name: 'flipped', shot: 'early', quality: 'medium', extra: '&flipped' },
  { name: 'nohints', shot: 'early', quality: 'medium', extra: '&nohints' },
  { name: 'anim-approach', shot: 'choice', then: 'approached', at: [250, 480, 700, 950, 2400] },
  { name: 'anim-withdrawal', shot: 'choice', then: 'withdrawn', at: [200, 400, 650, 950, 2400] },
  { name: 'anim-end', shot: 'taking', then: 'ended', at: [700], quality: 'medium' },
  { name: 'anim-won', shot: 'last', then: 'won', at: [600, 1300, 1900, 3600] },
  { name: 'reduced', shot: 'choice', then: 'withdrawn', at: [450], quality: 'medium', extra: '&reduced' },
];

await shoot(fileURLToPath(new URL('../demo', import.meta.url)), shots);

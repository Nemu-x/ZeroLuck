// Behaviour the screenshots cannot show: idle frames, taps, drags, jumps, remounts, network.
import { fileURLToPath } from 'node:url';
import { check } from '@zeroluck/board-kit-3d/scripts';

await check(fileURLToPath(new URL('../demo', import.meta.url)), {
  all: 'every',
  some: { shot: 'selected', live: 7, dead: [1, 8, 15, 20], other: 10 },
  jumps: ['jumped', 'goats', 'loose', 'shut', 'opening', 'tigers', 'net', 'goats', 'late', 'jumped'],
  cuts: [
    ['opening', 'first'],
    ['late', 'stepped'],
    ['selected', 'jumped'],
    ['loose', 'shut'],
    ['shut', 'loose'],
    ['four', 'tigers'],
    ['net', 'goats'],
  ],
});

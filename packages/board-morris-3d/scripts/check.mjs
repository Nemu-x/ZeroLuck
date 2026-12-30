// Behaviour the screenshots cannot show: idle frames, taps, drags, jumps, remounts, network.
import { fileURLToPath } from 'node:url';
import { check } from '@zeroluck/board-kit-3d/scripts';

await check(fileURLToPath(new URL('../demo', import.meta.url)), {
  all: 'opening',
  some: { shot: 'selected', live: 12, dead: [0, 7, 13, 20], other: 3 },
  jumps: ['slid', 'last', 'won', 'mill', 'taken', 'opening', 'won', 'before', 'mill'],
  cuts: [
    ['before', 'mill'],
    ['choose', 'slid'],
    ['mill', 'taken'],
    ['last', 'won'],
  ],
});

// Behaviour the screenshots cannot show: idle frames, taps, drags, jumps, remounts, network.
// QUALITY and PART limit the run, as in the kit; GAME=nine or GAME=twelve picks one board.
import { fileURLToPath } from 'node:url';
import { check, cost, leavesNothing, survivesContextLoss } from '@zeroluck/board-kit-3d/scripts';

const demo = fileURLToPath(new URL('../demo', import.meta.url));
const both = !process.env.GAME;

const measure = async ({ open, quality }, shot) => {
  const page = await open({ viewport: { width: 390, height: 560 } }, shot, quality);
  const { draws, triangles } = await cost(page);
  console.log(`${quality}: ${shot}: ${draws} draw calls, ${Math.round(triangles)} triangles a frame`);
  await page.close();
};

const nine = {
  all: 'opening',
  some: { shot: 'selected', live: 12, dead: [0, 7, 13, 20], other: 3 },
  jumps: ['slid', 'last', 'won', 'mill', 'taken', 'opening', 'won', 'before', 'mill'],
  cuts: [
    ['before', 'mill'],
    ['choose', 'slid'],
    ['mill', 'taken'],
    ['last', 'won'],
  ],
  extra: (tools) => measure(tools, 'opening'),
};

const twelve = {
  all: 'twelve-start',
  // b2 (14) is picked and can go to a1 (6) along a diagonal; g7, d7 and e5 are no targets.
  some: { shot: 'twelve-selected', live: 6, dead: [2, 1, 18], other: 4 },
  jumps: ['triple', 'taken', 'won', 'full', 'selected', 'slid', 'start', 'last', 'won', 'before', 'triple'].map(
    (name) => `twelve-${name}`,
  ),
  cuts: [
    ['twelve-before', 'twelve-triple'],
    ['twelve-selected', 'twelve-slid'],
    ['twelve-triple', 'twelve-taken'],
    ['twelve-last', 'twelve-won'],
  ],
  extra: async (tools) => {
    await leavesNothing(tools, ['twelve-before', 'twelve-triple', 'twelve-start'], 900);
    await survivesContextLoss(tools, 'twelve-triple');
    for (const shot of ['twelve-start', 'twelve-full']) await measure(tools, shot);
  },
};

if (both || process.env.GAME === 'nine') await check(demo, nine);
if (both || process.env.GAME === 'twelve') await check(demo, twelve);

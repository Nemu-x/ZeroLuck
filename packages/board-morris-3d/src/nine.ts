import { MORRIS_MILLS } from '@zeroluck/engine';
import { edgesOf } from './layout';
import { net, SLATE } from './surfaces';
import type { Variant } from './variant';

/** Blue marble and brass. */
export const NINE: Variant = {
  mills: MORRIS_MILLS,
  edges: edgesOf(MORRIS_MILLS),
  tray: { pieces: 9, high: 1, pitch: 0.785 },
  dress: { stone: SLATE, inlay: '#d3a35a' },
  net: net(),
  corners: false,
};

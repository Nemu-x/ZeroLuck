import { WORLD_STYLES } from '@zeroluck/engine';
import type { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FIELD_DRESSES, MEN_DRESSES } from '../src/styles';
import { tokenOf } from '../src/tokens';

/** WCAG luminance of a CSS colour. */
const luminance = (css: string) =>
  [0.2126, 0.7152, 0.0722].reduce((sum, share, i) => {
    const v = parseInt(css.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return sum + share * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);

describe.each(WORLD_STYLES)('%s', (world) => {
  it.each([24, 96])('has round men that every board can use, with %i segments', (segments) => {
    for (const side of [0, 1] as const) {
      const token = tokenOf(world, side, segments);
      token.computeBoundingBox();
      const { min, max } = token.boundingBox as Box3;
      expect(min.y).toBeGreaterThanOrEqual(-1e-6);
      // Marks are painted just above 0.21, and cells are 1 wide.
      expect(max.y).toBeLessThanOrEqual(0.22);
      expect(max.y).toBeGreaterThan(0.2);
      expect(Math.max(max.x, -min.x, max.z, -min.z)).toBeLessThanOrEqual(0.46);
      expect(Array.from(token.getAttribute('position').array).every(Number.isFinite)).toBe(true);
      expect(token.getAttribute('color').count).toBe(token.getAttribute('position').count);
      // Gomoku shows up to 225 of them.
      if (segments === 24) expect(token.getAttribute('position').count / 3).toBeLessThan(1500);
    }
  });

  it('keeps the first side pale and the second dark', () => {
    const [pale, dark] = MEN_DRESSES[world].sides;
    expect((luminance(pale.color) + 0.05) / (luminance(dark.color) + 0.05)).toBeGreaterThan(4.5);
    expect(FIELD_DRESSES[world].world?.name).toBe(world);
  });
});

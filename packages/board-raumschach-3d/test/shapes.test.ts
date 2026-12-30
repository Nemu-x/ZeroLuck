import { expect, test } from 'vitest';
import { KING } from '../src/diff';
import { piece } from '../src/shapes';

const KINDS = Array.from({ length: KING }, (_, i) => i + 1);

test('pieces fit their cells, and the king is the tallest', () => {
  for (const black of [false, true]) {
    const heights = KINDS.map((kind) => {
      const geometry = piece(kind, black, { segments: 13, cell: 0.052 });
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox as NonNullable<typeof geometry.boundingBox>;
      expect(min.y).toBeGreaterThan(-0.01);
      // Only the horn reaches over the edge, high above the neighbours' feet.
      expect(Math.max(-min.x, max.x, -min.z, max.z)).toBeLessThan(kind === 4 ? 0.6 : 0.47);
      return max.y;
    });
    expect(Math.max(...heights)).toBe(heights[KING - 1]);
    expect(Math.min(...heights)).toBe(heights[0]);
  }
});

test('every piece is one mesh with its metal marked', () => {
  for (const kind of KINDS) {
    const metal = [false, true].map((black) => {
      const geometry = piece(kind, black, { segments: 13, cell: 0.052 });
      expect(geometry.index).not.toBeNull();
      const { array } = geometry.getAttribute('aTrim');
      return Array.from(array).some((v) => v === 1);
    });
    // Black's band around the foot is on every piece.
    expect(metal[1]).toBe(true);
  }
});

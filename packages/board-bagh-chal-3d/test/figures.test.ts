import { expect, test } from 'vitest';
import { goat, horns, tiger } from '../src/figures';

test('figures fit their points and cost less at lower quality', () => {
  for (const make of [tiger, goat, horns]) {
    const [low, high] = [make('low'), make('high')];
    expect((low.index?.count ?? 0) * 3).toBeLessThan(high.index?.count ?? 0);
    high.computeBoundingBox();
    const box = high.boundingBox;
    expect(box?.min.y).toBeGreaterThan(-0.02);
    for (const reach of [box?.max.x, box?.max.z, -(box?.min.x ?? 9), -(box?.min.z ?? 9)]) {
      expect(reach).toBeLessThan(0.78);
    }
  }
});

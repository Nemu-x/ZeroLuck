import { expect, test } from 'vitest';
import { lensPosition } from '../src/loupe';

const SIZE = 124;

test('the lens sits above the finger and never under it', () => {
  expect(lensPosition(160, 400, 320)).toEqual([98, 242]);
  for (const width of [320, 390, 1024]) {
    for (let x = 0; x <= width; x += 13) {
      for (let y = 0; y <= 500; y += 17) {
        const [left, top] = lensPosition(x, y, width);
        expect(left).toBeGreaterThanOrEqual(4);
        expect(left + SIZE).toBeLessThanOrEqual(width - 4);
        expect(top).toBeGreaterThanOrEqual(4);
        const covered = x > left && x < left + SIZE && y > top && y < top + SIZE;
        expect(covered).toBe(false);
      }
    }
  }
});

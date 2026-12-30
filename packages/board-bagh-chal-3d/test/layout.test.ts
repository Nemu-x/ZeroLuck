import { frameCamera, ORBIT_LIMIT } from '@zeroluck/board-kit-3d';
import { PerspectiveCamera } from 'three';
import { expect, test } from 'vitest';
import { arrangementFor, EDGES, framing, pointPosition, trayPosition } from '../src/layout';

test('a1 is at the bottom left for the goats and at the top right for the tigers', () => {
  expect(pointPosition(0, false).toArray()).toEqual([-3, 0, 3]);
  expect(pointPosition(4, false).toArray()).toEqual([3, 0, 3]);
  expect(pointPosition(20, false).toArray()).toEqual([-3, 0, -3]);
  expect(pointPosition(0, true).toArray()).toEqual([3, 0, -3]);
});

test('forty straight lines and sixteen diagonals, only through even points', () => {
  expect(EDGES).toHaveLength(56);
  const slanted = EDGES.filter(([a, b]) => ![1, 5].includes(b - a));
  expect(slanted).toHaveLength(16);
  for (const [a, b] of slanted) {
    expect((Math.floor(a / 5) + (a % 5)) % 2).toBe(0);
    expect(Math.abs((a % 5) - (b % 5))).toBe(1);
  }
});

test.each([0.42, 0.56, 1, 1.3, 1.78, 2.4])('everything stays in view at aspect %f', (aspect) => {
  const camera = new PerspectiveCamera(26);
  const arrangement = arrangementFor(aspect);
  for (const azimuth of [-ORBIT_LIMIT.azimuth, 0, ORBIT_LIMIT.azimuth]) {
    for (const tilt of [-ORBIT_LIMIT.tilt, 0, ORBIT_LIMIT.tilt]) {
      frameCamera(camera, aspect, framing(arrangement), { azimuth, tilt });
      const spots = [
        ...Array.from({ length: 25 }, (_, p) => pointPosition(p, false)),
        ...Array.from({ length: 20 }, (_, i) => trayPosition('herd', i, arrangement, false)),
        ...Array.from({ length: 5 }, (_, i) => trayPosition('prey', i, arrangement, false)),
      ].flatMap((p) => [p, p.clone().setY(p.y + 0.6)]);
      for (const spot of spots) {
        const p = spot.project(camera);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(0.99);
      }
    }
  }
});

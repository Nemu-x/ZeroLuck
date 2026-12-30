import { frameCamera, ORBIT_LIMIT } from '@zeroluck/board-kit-3d';
import { PerspectiveCamera } from 'three';
import { expect, test } from 'vitest';
import { framing, SQUARES, squarePosition, THRONE, toWorld } from '../src/layout';

test('squares count from a1 at the bottom left', () => {
  expect(squarePosition(0).toArray()).toEqual([-5, 0, 5]);
  expect(squarePosition(10).toArray()).toEqual([5, 0, 5]);
  expect(squarePosition(120).toArray()).toEqual([5, 0, -5]);
  expect(squarePosition(THRONE).length()).toBe(0);
  const [near, far] = [toWorld(squarePosition(3), false), toWorld(squarePosition(3), true)];
  expect(far.x).toBeCloseTo(-near.x);
  expect(far.z).toBeCloseTo(-near.z);
});

const project = (width: number, height: number, azimuth = 0, tilt = 0) => {
  const camera = new PerspectiveCamera(26);
  frameCamera(camera, width / height, framing(width / height), { azimuth, tilt });
  return Array.from({ length: SQUARES }, (_, p) => {
    const v = toWorld(squarePosition(p), false).project(camera);
    return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height] as const;
  });
};

test('squares are at least 18 px apart on a 320 px phone', () => {
  const spots = project(320, 420);
  let closest = Infinity;
  spots.forEach(([x, y], p) => {
    spots.forEach(([ox, oy], q) => {
      if (p < q) closest = Math.min(closest, Math.hypot(x - ox, y - oy));
    });
  });
  expect(closest).toBeGreaterThan(18);
});

test.each([0.5, 1, 1.78])('everything stays in view at aspect %f', (aspect) => {
  for (const azimuth of [-ORBIT_LIMIT.azimuth, 0, ORBIT_LIMIT.azimuth]) {
    for (const tilt of [-ORBIT_LIMIT.tilt, ORBIT_LIMIT.tilt]) {
      for (const [x, y] of project(aspect, 1, azimuth, tilt)) {
        expect(Math.min(x / aspect, 1 - x / aspect, y, 1 - y)).toBeGreaterThan(0.02);
      }
    }
  }
});

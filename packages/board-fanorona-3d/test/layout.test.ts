import { frameCamera, ORBIT_LIMIT } from '@zeroluck/board-kit-3d';
import { PerspectiveCamera } from 'three';
import { expect, test } from 'vitest';
import {
  framing,
  isStrong,
  LINES,
  pointPosition,
  POINTS,
  type Stand,
  stepBetween,
  toWorld,
  turnedFor,
} from '../src/layout';

const all = Array.from({ length: POINTS }, (_, p) => p);

test('points count from a1 at the bottom left', () => {
  expect(pointPosition(0).toArray()).toEqual([-4, 0, 2]);
  expect(pointPosition(8).toArray()).toEqual([4, 0, 2]);
  expect(pointPosition(44).toArray()).toEqual([4, 0, -2]);
});

test('23 strong points have diagonals', () => {
  expect(all.filter(isStrong)).toHaveLength(23);
  // The centre has all eight neighbours, the weak point beside it four.
  const neighbours = (p: number) => all.filter((q) => q !== p && stepBetween(p, q));
  expect(neighbours(22)).toHaveLength(8);
  expect(neighbours(23)).toHaveLength(4);
  for (const p of all) for (const q of all) expect(!!stepBetween(p, q)).toBe(!!stepBetween(q, p));
});

test('the drawn lines cover every step once', () => {
  const steps = all.flatMap((p) => all.filter((q) => p < q && stepBetween(p, q)));
  const length = ([a, b]: readonly [number, number]) =>
    Math.max(Math.abs((a % 9) - (b % 9)), Math.abs(Math.floor(a / 9) - Math.floor(b / 9)));
  expect(LINES.reduce((sum, line) => sum + length(line), 0)).toBe(steps.length);
});

test('turning puts rank 1 on the left, flipping swaps the sides', () => {
  const a1 = (stand: Stand) => toWorld(pointPosition(0), stand);
  expect(a1({ turned: false, flipped: false }).x).toBeLessThan(0);
  expect(a1({ turned: false, flipped: false }).z).toBeGreaterThan(0);
  // Files run towards the player: a1 far left, i1 near left.
  expect(a1({ turned: true, flipped: false }).x).toBeLessThan(0);
  expect(a1({ turned: true, flipped: false }).z).toBeLessThan(0);
  for (const turned of [false, true]) {
    const [plain, flipped] = [a1({ turned, flipped: false }), a1({ turned, flipped: true })];
    expect(flipped.x).toBeCloseTo(-plain.x);
    expect(flipped.z).toBeCloseTo(-plain.z);
  }
});

const project = (width: number, height: number, flipped = false, azimuth = 0, tilt = 0) => {
  const camera = new PerspectiveCamera(26);
  const turned = turnedFor(width / height);
  frameCamera(camera, width / height, framing(turned), { azimuth, tilt });
  return all.map((p) => {
    const v = toWorld(pointPosition(p), { turned, flipped }).project(camera);
    return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height] as const;
  });
};

// The smallest distance between two points, rounded down.
test.each([
  [320, 420, 33],
  [304, 307, 24],
  [390, 560, 43],
])('points on %i x %i px are at least %f px apart', (width, height, least) => {
  for (const flipped of [false, true]) {
    const spots = project(width, height, flipped);
    let closest = Infinity;
    spots.forEach(([x, y], p) => {
      spots.forEach(([ox, oy], q) => {
        if (p < q) closest = Math.min(closest, Math.hypot(x - ox, y - oy));
      });
    });
    expect(closest).toBeGreaterThan(least);
  }
});

test.each([0.5, 0.76, 1, 1.78])('everything stays in view at aspect %f', (aspect) => {
  for (const azimuth of [-ORBIT_LIMIT.azimuth, 0, ORBIT_LIMIT.azimuth]) {
    for (const tilt of [-ORBIT_LIMIT.tilt, ORBIT_LIMIT.tilt]) {
      for (const [x, y] of project(aspect, 1, false, azimuth, tilt)) {
        expect(Math.min(x / aspect, 1 - x / aspect, y, 1 - y)).toBeGreaterThan(0.02);
      }
    }
  }
});

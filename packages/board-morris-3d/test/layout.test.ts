import { frameCamera, ORBIT_LIMIT } from '@zeroluck/board-kit-3d';
import { PerspectiveCamera, type Vector3 } from 'three';
import { expect, test } from 'vitest';
import {
  arrangementFor,
  EDGES,
  framing,
  millsWithin,
  pointPosition,
  trayPosition,
} from '../src/layout';

test('points follow the engine: clockwise from the top left, outer ring first', () => {
  expect(pointPosition(0, false).toArray()).toEqual([-3, 0, -3]);
  expect(pointPosition(3, false).toArray()).toEqual([3, 0, 0]);
  expect(pointPosition(20, false).toArray()).toEqual([1, 0, 1]);
  expect(pointPosition(0, true).toArray()).toEqual([3, 0, 3]);
  expect(new Set(EDGES.map((e) => [...e].sort((a, b) => a - b).join())).size).toBe(32);
});

test('two mills closed at once are told apart', () => {
  expect(millsWithin([0, 1, 2, 9, 17])).toEqual([
    [0, 1, 2],
    [1, 9, 17],
  ]);
  expect(millsWithin([])).toEqual([]);
});

test.each([0.42, 0.75, 1, 1.3, 1.78, 2.4])('everything stays in view at aspect %f', (aspect) => {
  const camera = new PerspectiveCamera(28);
  const arrangement = arrangementFor(aspect);
  for (const azimuth of [-ORBIT_LIMIT.azimuth, 0, ORBIT_LIMIT.azimuth]) {
    for (const tilt of [-ORBIT_LIMIT.tilt, 0, ORBIT_LIMIT.tilt]) {
      frameCamera(camera, aspect, framing(arrangement), { azimuth, tilt });
      const spots: Vector3[] = [];
      for (let p = 0; p < 24; p++) spots.push(pointPosition(p, false));
      for (const side of [0, 1] as const) {
        for (let i = 0; i < 9; i++) spots.push(trayPosition(side, i, arrangement, false));
      }
      let widest = 0;
      for (const spot of spots) {
        const p = spot.project(camera);
        widest = Math.max(widest, Math.abs(p.x), Math.abs(p.y));
      }
      expect(widest).toBeLessThan(0.97);
      expect(widest).toBeGreaterThan(0.75);
    }
  }
});

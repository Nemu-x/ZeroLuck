import { frameCamera, ORBIT_LIMIT } from '@zeroluck/board-kit-3d';
import { PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import {
  arrangementFor,
  BOWL_RADIUS,
  bowlPosition,
  cellPosition,
  EDGE,
  framing,
  GAP,
  TOP,
} from '../src/layout';

test('a15 is far left for the first player and near right for the second', () => {
  expect(cellPosition(0, false).x).toBeCloseTo(-7 * GAP);
  expect(cellPosition(0, false).z).toBeCloseTo(-7 * GAP);
  expect(cellPosition(0, true).z).toBeCloseTo(7 * GAP);
  expect(cellPosition(112, false).length()).toBeCloseTo(0);
  expect(cellPosition(14, false).x).toBeCloseTo(7 * GAP);
});

test.each([0.42, 0.56, 0.8, 1, 1.3, 1.6, 2.4])('all is in view at aspect %f', (aspect) => {
  const camera = new PerspectiveCamera(26);
  const arrangement = arrangementFor(aspect);
  for (const azimuth of [-ORBIT_LIMIT.azimuth, 0, ORBIT_LIMIT.azimuth]) {
    for (const tilt of [-ORBIT_LIMIT.tilt, 0, ORBIT_LIMIT.tilt]) {
      frameCamera(camera, aspect, framing(arrangement), { azimuth, tilt });
      const spots = [-1, 1].flatMap((x) =>
        [-1, 1].map((z) => new Vector3(x * (TOP + EDGE), 0, z * (TOP + EDGE))),
      );
      if (arrangement !== 'bare') {
        for (const side of [0, 1] as const) {
          for (let i = 0; i < 12; i++) {
            const at = bowlPosition(side, arrangement, false);
            at.x += Math.cos(i) * BOWL_RADIUS;
            at.z += Math.sin(i) * BOWL_RADIUS;
            spots.push(at.setY(0));
          }
        }
      }
      for (const spot of spots) {
        const p = spot.project(camera);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(0.985);
      }
    }
  }
});

test.each([
  [320, 320],
  [320, 568],
  [390, 780],
])('cells on a %i by %i screen are at least 16.5 pixels apart', (width, height) => {
  const camera = new PerspectiveCamera(26);
  frameCamera(camera, width / height, framing(arrangementFor(width / height)), {
    azimuth: 0,
    tilt: 0,
  });
  const at = Array.from({ length: 225 }, (_, c) => {
    const p = cellPosition(c, false).project(camera);
    return [(p.x * width) / 2, (p.y * height) / 2] as const;
  });
  for (const [c, [x, y]] of at.entries()) {
    for (const other of [c % 15 < 14 ? c + 1 : null, c < 210 ? c + 15 : null]) {
      const next = other === null ? undefined : at[other];
      if (next) expect(Math.hypot(next[0] - x, next[1] - y)).toBeGreaterThan(16.5);
    }
  }
});

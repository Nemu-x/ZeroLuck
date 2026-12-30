import { frameCamera, ORBIT_LIMIT } from '@zeroluck/board-kit-3d';
import { PerspectiveCamera } from 'three';
import { expect, test } from 'vitest';
import {
  cellPosition,
  framing,
  mirrorCell,
  neighbours,
  ownedEdges,
  reflect,
  rim,
  toWorld,
  turnFor,
  TURNS,
} from '../src/layout';

const SIZES = [7, 9, 11, 13];
const cells = (size: number) => Array.from({ length: size * size }, (_, p) => p);

test.each(SIZES)('neighbours are exactly the cells at distance one on %i', (size) => {
  for (const a of cells(size)) {
    const near = cells(size).filter(
      (b) => Math.abs(cellPosition(a, size).distanceTo(cellPosition(b, size)) - 1) < 1e-9,
    );
    expect(neighbours(a, size).sort((x, y) => x - y)).toEqual(near);
  }
});

test('each row is half a cell further right than the one above', () => {
  const [a, b] = [cellPosition(0, 11), cellPosition(11, 11)];
  expect(b.x - a.x).toBeCloseTo(0.5);
  expect(b.z).toBeGreaterThan(a.z);
  expect(cellPosition(60, 11).length()).toBeCloseTo(0);
});

test('the mirror cell is the reflection in the long diagonal', () => {
  const size = 9;
  const origin = cellPosition(0, size);
  for (const cell of cells(size)) {
    const from = cellPosition(cell, size).sub(origin);
    const to = cellPosition(mirrorCell(cell, size), size).sub(origin);
    const image = reflect(rim(size)[0]?.clone().set(from.x, from.z) as never);
    expect(image.x).toBeCloseTo(to.x);
    expect(image.y).toBeCloseTo(to.z);
  }
});

test('the first player owns top and bottom, the second left and right', () => {
  const size = 7;
  const middle = (side: 0 | 1, i: 0 | 1) => {
    const points = ownedEdges(side, size)[i];
    const sum = points.reduce((s, p) => ({ x: s.x + p.x, y: s.y + p.y }), { x: 0, y: 0 });
    return { x: sum.x / points.length, y: sum.y / points.length };
  };
  expect(middle(0, 0).y).toBeLessThan(-2);
  expect(middle(0, 1).y).toBeGreaterThan(2);
  expect(middle(1, 0).x).toBeLessThan(-2);
  expect(middle(1, 1).x).toBeGreaterThan(2);
});

test('the board turns with the shape of the viewport', () => {
  for (const size of SIZES) {
    expect(turnFor(1.8, size)).toBe(TURNS[0]);
    expect(turnFor(0.6, size)).toBe(TURNS[2]);
  }
});

const project = (size: number, width: number, height: number, azimuth = 0, tilt = 0, flipped = false) => {
  const camera = new PerspectiveCamera(26);
  const stand = { size, turn: turnFor(width / height, size), flipped };
  frameCamera(camera, width / height, framing(stand), { azimuth, tilt });
  return cells(size).map((cell) => {
    const p = toWorld(cellPosition(cell, size), stand).project(camera);
    return [((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height] as const;
  });
};

test.each([
  [320, 420, 16],
  [304, 307, 12.5],
  [390, 560, 21.5],
])('centres of 13x13 cells at %i x %i are at least %f px apart', (width, height, least) => {
  const spots = project(13, width, height);
  let closest = Infinity;
  for (const cell of cells(13)) {
    const [x, y] = spots[cell] as readonly [number, number];
    for (const other of neighbours(cell, 13)) {
      const [ox, oy] = spots[other] as readonly [number, number];
      closest = Math.min(closest, Math.hypot(x - ox, y - oy));
    }
  }
  expect(closest).toBeGreaterThan(least);
});

test.each(SIZES)('size %i stays in view however it is turned', (size) => {
  for (const [w, h] of [[320, 568], [700, 700], [1280, 800]] as const) {
    for (const azimuth of [-ORBIT_LIMIT.azimuth, 0, ORBIT_LIMIT.azimuth]) {
      for (const tilt of [-ORBIT_LIMIT.tilt, ORBIT_LIMIT.tilt]) {
        for (const [x, y] of project(size, w, h, azimuth, tilt, true)) {
          expect(Math.min(x / w, 1 - x / w, y / h, 1 - y / h)).toBeGreaterThan(0.02);
        }
      }
    }
  }
});

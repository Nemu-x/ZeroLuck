import { MORRIS_DIAGONALS } from '@zeroluck/engine';
import { frameCamera, ORBIT_LIMIT } from '@zeroluck/board-kit-3d';
import { PerspectiveCamera, type Vector3 } from 'three';
import { expect, test } from 'vitest';
import {
  areNeighbours,
  arrangementFor,
  framing,
  millsWithin,
  pointPosition,
  trayPosition,
} from '../src/layout';
import { NINE } from '../src/nine';
import { TWELVE } from '../src/twelve';
import game from '../demo/twelve.json';

test('points follow the engine: clockwise from the top left, outer ring first', () => {
  expect(pointPosition(0, false).toArray()).toEqual([-3, 0, -3]);
  expect(pointPosition(3, false).toArray()).toEqual([3, 0, 0]);
  expect(pointPosition(20, false).toArray()).toEqual([1, 0, 1]);
  expect(pointPosition(0, true).toArray()).toEqual([3, 0, 3]);
  const lines = ({ edges }: typeof NINE) =>
    new Set(edges.map((e) => [...e].sort((a, b) => a - b).join())).size;
  expect(lines(NINE)).toBe(32);
  expect(lines(TWELVE)).toBe(40);
});

test('only the twelve board joins the corners', () => {
  expect(NINE.mills).toHaveLength(16);
  expect(TWELVE.mills).toHaveLength(20);
  expect(MORRIS_DIAGONALS).toContainEqual([6, 14, 22]);
  expect(areNeighbours(TWELVE.edges, 6, 14)).toBe(true);
  expect(areNeighbours(NINE.edges, 6, 14)).toBe(false);
  expect(areNeighbours(TWELVE.edges, 6, 22)).toBe(false);
});

test('mills agree with the engine over a whole game with twelve pieces', () => {
  for (const { points, capturing, closedMill, lastMove } of game.record) {
    if (!lastMove || !('to' in lastMove)) continue;
    const { to } = lastMove;
    const own = [...points].flatMap((v, p) => (v === points[to as number] ? [p] : []));
    const mills = millsWithin(TWELVE.mills, own).filter((mill) => mill.includes(to as number));
    expect([...new Set(mills.flat())].sort((a, b) => a - b)).toEqual(closedMill);
    expect(mills.length > 0).toBe(capturing);
  }
});

test('three mills closed at once are told apart', () => {
  const triple = game.record.find(({ closedMill }) => closedMill.length === 7);
  expect(millsWithin(TWELVE.mills, triple?.closedMill ?? [])).toEqual([
    [4, 5, 6],
    [6, 7, 0],
    [6, 14, 22],
  ]);
});

test('twelve pieces in hand lie in six pairs', () => {
  const spots = Array.from({ length: 12 }, (_, i) => trayPosition(0, i, 'rows', false, TWELVE.tray));
  expect(new Set(spots.map((s) => s.y)).size).toBe(2);
  expect(spots.filter((s, i) => spots.some((o, j) => j !== i && o.distanceTo(s) < 0.2))).toEqual([]);
});

test('two mills closed at once are told apart', () => {
  expect(millsWithin(NINE.mills, [0, 1, 2, 9, 17])).toEqual([
    [0, 1, 2],
    [1, 9, 17],
  ]);
  expect(millsWithin(NINE.mills, [])).toEqual([]);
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
        for (const { tray } of [NINE, TWELVE]) {
          for (let i = 0; i < tray.pieces; i++) {
            spots.push(trayPosition(side, i, arrangement, false, tray));
          }
        }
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

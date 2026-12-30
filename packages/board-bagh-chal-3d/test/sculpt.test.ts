import { expect, test } from 'vitest';
import { goat, horns, tiger } from '../src/figures';
import { ellipsoid, mesh } from '../src/sculpt';

test('a ball comes out round, closed and facing outward', () => {
  const ball = mesh(ellipsoid([0, 0, 0], [0.5, 0.5, 0.5]), [-0.6, -0.6, -0.6], [0.6, 0.6, 0.6], 0.07);
  const at = ball.getAttribute('position');
  const index = [...(ball.index?.array ?? [])];
  for (let i = 0; i < at.count; i++) {
    expect(Math.hypot(at.getX(i), at.getY(i), at.getZ(i))).toBeCloseTo(0.5, 2);
  }
  const edges = new Map<string, number>();
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index.slice(i, i + 3) as [number, number, number];
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      edges.set(`${p}>${q}`, (edges.get(`${p}>${q}`) ?? 0) + 1);
    }
    const [x, y, z] = [a, b, c].map((v) => [at.getX(v), at.getY(v), at.getZ(v)]) as [
      number[],
      number[],
      number[],
    ];
    const [x0, x1, x2, y0, y1, y2, z0, z1, z2] = [...x, ...y, ...z] as number[] as [
      number, number, number, number, number, number, number, number, number,
    ];
    volume +=
      (x0 * (y1 * z2 - y2 * z1) - x1 * (y0 * z2 - y2 * z0) + x2 * (y0 * z1 - y1 * z0)) / 6;
  }
  for (const edge of edges.keys()) {
    const [p, q] = edge.split('>');
    expect(edges.get(`${q}>${p}`)).toBe(1);
  }
  expect(volume).toBeGreaterThan(0.48);
  expect(volume).toBeLessThan(0.53);
});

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

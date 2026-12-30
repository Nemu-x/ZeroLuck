import { frameCamera, ORBIT_LIMIT } from '@zeroluck/board-kit-3d';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import {
  cellPosition,
  CELLS,
  fileOf,
  legs,
  LEVELS,
  levelOf,
  LIP,
  rankOf,
  RIM,
  SIDE,
  standFor,
  THICK,
} from '../src/layout';

/** The boxes the board has to fit: a large and a usual desktop, phones, a phone on its side. */
const VIEWPORTS = [
  [1440, 900],
  [1000, 868],
  [390, 844],
  [374, 530],
  [320, 480],
  [844, 390],
] as const;

const cell = (name: string) =>
  'ABCDE'.indexOf(name[0] ?? '') * 25 + (Number(name[2]) - 1) * 5 + 'abcde'.indexOf(name[1] ?? '');

/** Places of the picture in pixels for world positions at rest or turned. */
function camera(width: number, height: number, azimuth = 0, tilt = 0) {
  const stand = standFor(width / height);
  const eye = new PerspectiveCamera(26);
  frameCamera(eye, width / height, stand.framing, { azimuth, tilt });
  const see = (at: Vector3) => {
    const v = at.clone().multiplyScalar(stand.scale).project(eye);
    return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height] as const;
  };
  return { stand, see };
}

test('cells count files, then ranks, then levels', () => {
  expect([0, 124].map((p) => [levelOf(p), rankOf(p), fileOf(p)])).toEqual([[0, 0, 0], [4, 4, 4]]);
  expect(cell('Bc2')).toBe(32);
  expect([levelOf(32), rankOf(32), fileOf(32)]).toEqual([1, 1, 2]);
});

test('turning the board turns every plate where it hangs', () => {
  const stand = standFor(0.5);
  for (let p = 0; p < CELLS; p++) {
    const level = levelOf(p);
    const opposite = level * 25 + 24 - (p % 25);
    expect(cellPosition(p, stand, true).distanceTo(cellPosition(opposite, stand, false))).toBeCloseTo(0);
  }
  const heights = Array.from({ length: LEVELS }, (_, l) => cellPosition(l * 25, stand, true).y);
  expect(heights).toEqual([...heights].sort((a, b) => a - b));
});

describe.each(VIEWPORTS)('at %i by %i', (width, height) => {
  test('no plate hides a cell of another', () => {
    const { stand, see } = camera(width, height);
    // Outlines as the player sees them, rim and lip included, from the lowest up.
    const outline = (level: number, grow: number) => {
      const at = stand.levels[level] as Vector3;
      const [x, far, near] = [
        SIDE / 2 + RIM * grow,
        -(SIDE / 2) * stand.depth - RIM * grow,
        (SIDE / 2) * stand.depth + LIP * grow,
      ];
      return [[-x, far], [x, far], [x, near], [-x, near]].map(([dx = 0, dz = 0]) =>
        see(at.clone().add(new Vector3(dx, 0, dz))),
      );
    };
    // Convex shapes are apart if one side of either has the whole other one behind it.
    type Outline = ReturnType<typeof outline>;
    const parted = (a: Outline, b: Outline) =>
      a.some(([x, y], i) => {
        const [nx, ny] = a[(i + 1) % a.length] as readonly [number, number];
        return b.every(([px, py]) => (nx - x) * (py - y) - (ny - y) * (px - x) <= 0);
      });
    for (let low = 0; low < LEVELS; low++) {
      for (let high = low + 1; high < LEVELS; high++) {
        const [a, b] = [outline(low, 0), outline(high, 1)];
        expect(parted(a, b) || parted(b, a), `level ${high} over ${low}`).toBe(true);
      }
    }
  });

  test('the heads of the last rank show below the plate above', () => {
    const { stand, see } = camera(width, height);
    if (stand.flight) return;
    for (let level = 0; level + 2 < LEVELS; level++) {
      const above = stand.levels[level + 2] as Vector3;
      const [, edge] = see(above.clone().add(new Vector3(0, -THICK, (SIDE / 2) * stand.depth + LIP)));
      const [, head] = see(cellPosition(level * 25 + 22, stand, false).add(new Vector3(0, 1, 0)));
      expect(head, `level ${level}`).toBeGreaterThan(edge);
    }
  });

  test('everything stays in view however the board is turned', () => {
    for (const azimuth of [-ORBIT_LIMIT.azimuth, 0, ORBIT_LIMIT.azimuth]) {
      for (const tilt of [-ORBIT_LIMIT.tilt, 0, ORBIT_LIMIT.tilt]) {
        const { stand, see } = camera(width, height, azimuth, tilt);
        for (let p = 0; p < CELLS; p++) {
          const [x, y] = see(cellPosition(p, stand, false));
          expect(Math.min(x, width - x, y, height - y)).toBeGreaterThan(8);
        }
      }
    }
  });
});

test.each([
  [1440, 900, 46],
  [1000, 868, 39.5],
  [390, 844, 34.5],
  [374, 530, 25],
])('at %i by %i cells are %f px apart', (width, height, least) => {
  const { stand, see } = camera(width, height);
  const spots = Array.from({ length: CELLS }, (_, p) => see(cellPosition(p, stand, false)));
  let closest = Infinity;
  spots.forEach(([x, y], p) => {
    spots.slice(p + 1).forEach(([ox, oy]) => {
      closest = Math.min(closest, Math.hypot(x - ox, y - oy));
    });
  });
  expect(closest).toBeGreaterThan(least);
});

describe('legs between levels', () => {
  const names = (origin: string, ...targets: string[]) => legs(cell(origin), targets.map(cell));

  test('stay out of the way within a level', () => {
    expect(names('Cc3', 'Cc4', 'Ca1')).toEqual([]);
  });

  test('follow a line cell by cell and know where it leads', () => {
    expect(names('Cc3', 'Dd4', 'Ee5')).toEqual([
      { from: cell('Cc3'), to: cell('Dd4'), way: [cell('Dd4'), cell('Ee5')] },
      { from: cell('Dd4'), to: cell('Ee5'), way: [cell('Ee5')] },
    ]);
  });

  test('go straight to a leap and to a cell behind a gap', () => {
    expect(names('Cc3', 'Dc5', 'Ed3')).toMatchObject([
      { from: cell('Cc3'), to: cell('Dc5') },
      { from: cell('Cc3'), to: cell('Ed3') },
    ]);
    expect(names('Cc3', 'Ee5')).toMatchObject([{ from: cell('Cc3'), to: cell('Ee5') }]);
  });
});

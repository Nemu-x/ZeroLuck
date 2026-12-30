import type { FanoronaMove, FanoronaView } from './board';

const FILES = 9;
const POINTS = 45;

export function parseFanoronaView(bytes: Uint8Array): FanoronaView {
  if (bytes.length < POINTS) throw new Error('unexpected Fanorona view');
  return {
    points: Array.from(bytes.subarray(0, POINTS)),
    moving: bytes[POINTS] ?? null,
    visited: Array.from(bytes.subarray(POINTS)),
  };
}

/**
 * The men a step would take: those in front of the point it leads to and those
 * behind the point it leaves. A step takes one of the groups, never both.
 */
export function fanoronaGroups(
  points: readonly number[],
  from: number,
  to: number,
): { readonly approach: readonly number[]; readonly withdrawal: readonly number[] } {
  const place = (p: number) => [p % FILES, Math.floor(p / FILES)] as const;
  const [[x, y], [u, v]] = [place(from), place(to)];
  const enemy = 3 - (points[from] ?? 0);
  const line = ([c, r]: readonly [number, number], dx: number, dy: number) => {
    const taken: number[] = [];
    for (let [i, j] = [c + dx, r + dy]; i >= 0 && j >= 0 && i < FILES && j * FILES < POINTS; i += dx, j += dy) {
      const point = j * FILES + i;
      if (points[point] !== enemy) break;
      taken.push(point);
    }
    return taken;
  };
  return { approach: line([u, v], u - x, v - y), withdrawal: line([x, y], x - u, y - v) };
}

/** A code names the step and its kind. `before` tells which men it takes. */
export function decodeFanoronaMove(code: number, { points }: FanoronaView): FanoronaMove {
  const from = (code >> 6) & 63;
  const to = code & 63;
  const by = (['step', 'approach', 'withdrawal', 'end'] as const)[code >> 12];
  switch (by) {
    case 'step':
      return { type: 'step', from, to };
    case 'approach':
    case 'withdrawal':
      return { type: 'capture', from, to, by, captured: fanoronaGroups(points, from, to)[by] };
    case 'end':
      return { type: 'end' };
    default:
      throw new Error('unknown Fanorona move');
  }
}

import type { MorrisMove, MorrisView } from './board';

/** Topology order matches the engine: rings of eight, clockwise from top-left. */
export const MORRIS_MILLS: readonly (readonly [number, number, number])[] = [
  ...[0, 8, 16].flatMap((r) =>
    [0, 2, 4, 6].map((k) => [r + k, r + k + 1, r + ((k + 2) % 8)] as const),
  ),
  ...[1, 3, 5, 7].map((k) => [k, k + 8, k + 16] as const),
];

/** The four further mills of Twelve Men's Morris, which join the corners of the rings. */
export const MORRIS_DIAGONALS: readonly (readonly [number, number, number])[] = [0, 2, 4, 6].map(
  (k) => [k, k + 8, k + 16] as const,
);

export function parseMorrisView(bytes: Uint8Array): MorrisView {
  if (bytes.length !== 27) throw new Error('unexpected Morris view');
  return {
    points: Array.from(bytes.subarray(0, 24)),
    reserve: [bytes[24] as number, bytes[25] as number],
    capturing: bytes[26] === 1,
  };
}

export function decodeMorrisMove(code: number): MorrisMove {
  const a = (code >> 5) & 31;
  const b = code & 31;
  switch (code >> 10) {
    case 0:
      return { type: 'place', to: b };
    case 1:
      return { type: 'slide', from: a, to: b };
    case 2:
      return { type: 'capture', at: b };
    default:
      throw new Error('unknown Morris move');
  }
}

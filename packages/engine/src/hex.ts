import type { HexMove, HexView } from './board';

export function parseHexView(bytes: Uint8Array): HexView {
  const [size = 0, canSwap] = bytes;
  const cells = Array.from(bytes.subarray(3));
  if (size === 0 || cells.length !== size * size) throw new Error('unexpected Hex view');
  return {
    size,
    cells: cells.map((cell) => cell & 3),
    winning: cells.flatMap((cell, i) => (cell & 4 ? [i] : [])),
    canSwap: canSwap === 1,
  };
}

/** Column and row change places. This is where a swapped stone goes. */
export const mirrorHexCell = (cell: number, size: number): number => (cell % size) * size + Math.floor(cell / size);

/** Moves count in rows of 16, cells in rows of the board. `before` tells its size and the stone to swap. */
export function decodeHexMove(code: number, { size, cells }: HexView): HexMove {
  if (code < 256) return { type: 'place', to: (code >> 4) * size + (code & 15) };
  const from = cells.findIndex((owner) => owner !== 0);
  return { type: 'swap', from, to: mirrorHexCell(from, size) };
}

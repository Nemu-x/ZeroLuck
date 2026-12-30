import type { GomokuMove, GomokuView } from './board';

const CELLS = 225;

export function parseGomokuView(bytes: Uint8Array): GomokuView {
  if (bytes.length < CELLS) throw new Error('unexpected Gomoku view');
  return {
    cells: Array.from(bytes.subarray(0, CELLS)),
    winning: Array.from(bytes.subarray(CELLS)),
  };
}

export const decodeGomokuMove = (code: number): GomokuMove => ({ type: 'place', to: code });

import type { TaflMove, TaflView } from './board';

const SIZE = 11;

export function parseTaflView(bytes: Uint8Array): TaflView {
  if (bytes.length !== SIZE * SIZE) throw new Error('unexpected Hnefatafl view');
  return { squares: Array.from(bytes) };
}

/**
 * Codes are `from * 20 + k`: 0 to 9 are the other squares of the rank, 10 to 19 those
 * of the file. What a move takes shows only in the position `after` it.
 */
export function decodeTaflMove(code: number, before: TaflView, after?: TaflView): TaflMove {
  const [from, k] = [Math.floor(code / 20), code % 20];
  if (from >= SIZE * SIZE) throw new Error('unknown Hnefatafl move');
  const [row, col] = [Math.floor(from / SIZE), from % SIZE];
  const skip = (n: number, own: number) => (n < own ? n : n + 1);
  const to = k < 10 ? row * SIZE + skip(k, col) : skip(k - 10, row) * SIZE + col;
  const captured = after ? before.squares.flatMap((v, p) => (v && p !== from && !after.squares[p] ? [p] : [])) : [];
  return { type: 'move', from, to, captured };
}

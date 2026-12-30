import type { RaumschachMove, RaumschachView } from './board';

const CELLS = 125;
const KING = 7;
const BLACK = 8;

/** The cells, then the side on move and whether it is in check. */
export function parseRaumschachView(bytes: Uint8Array): RaumschachView {
  if (bytes.length !== CELLS + 2) throw new Error('unexpected Raumschach view');
  const cells = Array.from(bytes.subarray(0, CELLS));
  return { cells, check: bytes[CELLS + 1] ? cells.indexOf(KING + (bytes[CELLS] ? BLACK : 0)) : null };
}

/** Codes are `from | to << 7 | promotion << 14`. */
export function decodeRaumschachMove(code: number, before: RaumschachView): RaumschachMove {
  const [from, to, promotion] = [code & 127, (code >> 7) & 127, code >> 14];
  if (from >= CELLS || to >= CELLS || promotion > 6) throw new Error('unknown Raumschach move');
  return { type: 'move', from, to, promotion: promotion || null, captured: before.cells[to] ?? 0 };
}

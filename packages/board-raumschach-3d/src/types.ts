import type { BoardProps } from '@zeroluck/engine';

export interface RaumschachView {
  /**
   * 125 cells, `level * 25 + rank * 5 + file` from Aa1 to Ee5: 0 empty, White's pawn,
   * knight, bishop, unicorn, rook, queen and king 1 to 7, Black's the same plus 8.
   */
  readonly cells: readonly number[];
}

export interface RaumschachMove {
  readonly from: number;
  readonly to: number;
  /** What a pawn became, 2 (knight) to 6 (queen). Null or 0 if it stayed what it was. */
  readonly promotion: number | null;
}

export interface RaumschachBoardProps extends BoardProps<RaumschachView, RaumschachMove> {
  /** Cell of the king that is in check, to be marked. */
  readonly check: number | null;
}

/** What the app gives a board, and the only thing a board reports back. */

export type Side = 0 | 1;
export type Quality = 'low' | 'medium' | 'high';

export interface MorrisView {
  /** 24 points: 0 empty, 1 first player, 2 second player. */
  readonly points: readonly number[];
  readonly reserve: readonly [number, number];
  /** The player on move must now capture a piece. */
  readonly capturing: boolean;
}

export type MorrisMove =
  | { readonly type: 'place'; readonly to: number }
  | { readonly type: 'slide'; readonly from: number; readonly to: number }
  | { readonly type: 'capture'; readonly at: number };

/**
 * What every board gets, whatever the game. Boards draw and report clicks. They
 * never decide what is legal: the app owns selection and derives `targets` from
 * the engine. `V` is the game's view and `M` its decoded move.
 */
export interface BoardProps<V, M> {
  readonly view: V;
  readonly player: Side;
  /** The point or cell picked up so far, if any. */
  readonly selected: number | null;
  /** Points that are meaningful to click now. Empty when input is not allowed. */
  readonly targets: ReadonlySet<number>;
  /** Mark `targets` visibly. When false they stay clickable but unmarked. */
  readonly showHints: boolean;
  readonly lastMove: M | null;
  readonly winner: Side | null;
  readonly flipped: boolean;
  readonly reducedMotion: boolean;
  readonly onPoint: (point: number) => void;
}

export interface MorrisBoardProps extends BoardProps<MorrisView, MorrisMove> {
  /** Points of mills closed by the last action. */
  readonly closedMill: readonly number[];
}

export interface BaghChalView {
  /** 25 points, row by row from a1 (bottom left): 0 empty, 1 goat, 2 tiger. */
  readonly points: readonly number[];
  /** Goats that have not entered yet, of 20. */
  readonly reserve: number;
  /** Goats taken so far. The fifth wins the game for the tigers. */
  readonly captured: number;
  /** Points of tigers that cannot move right now. */
  readonly trapped: readonly number[];
}

export type BaghChalMove =
  | { readonly type: 'place'; readonly to: number }
  | { readonly type: 'step'; readonly from: number; readonly to: number }
  /** The captured goat stood on `over`. */
  | { readonly type: 'jump'; readonly from: number; readonly to: number; readonly over: number };

/** Goats are the first player, tigers the second. */
export type BaghChalBoardProps = BoardProps<BaghChalView, BaghChalMove>;

export interface GomokuView {
  /** 225 cells, row by row from the top left (a15): 0 empty, 1 first, 2 second player. */
  readonly cells: readonly number[];
  /** Cells of the winning line, empty until the game is won. */
  readonly winning: readonly number[];
}

export interface GomokuMove {
  readonly type: 'place';
  readonly to: number;
}

export type GomokuBoardProps = BoardProps<GomokuView, GomokuMove>;

export interface HexView {
  /** Cells per side: 7, 9, 11 or 13. */
  readonly size: number;
  /**
   * `size * size` cells, row by row: 0 empty, 1 first, 2 second player. Neighbours
   * are left, right, up, down, up-right and down-left, so each row is drawn half a
   * cell further right than the one above.
   */
  readonly cells: readonly number[];
  /** The winning chain, empty until the game is won. */
  readonly winning: readonly number[];
  /** The second player may take over the first stone now. */
  readonly canSwap: boolean;
}

/** `swap`: the stone on `from` changes hands and moves to its mirror cell `to`. */
export type HexMove =
  | { readonly type: 'place'; readonly to: number }
  | { readonly type: 'swap'; readonly from: number; readonly to: number };

/** The first player joins top and bottom, the second left and right. */
export type HexBoardProps = BoardProps<HexView, HexMove>;

export interface TaflView {
  /** 121 squares, `rank * 11 + file` from a1: 0 empty, 1 attacker, 2 defender, 3 king. */
  readonly squares: readonly number[];
}

/** One move can take several men at once. `captured` lists their squares. */
export interface TaflMove {
  readonly type: 'move';
  readonly from: number;
  readonly to: number;
  readonly captured: readonly number[];
}

/** Attackers are the first player, the king's side the second. */
export type TaflBoardProps = BoardProps<TaflView, TaflMove>;

export interface FanoronaView {
  /** 45 points, row by row from a1 (bottom left), nine per row: 0 empty, 1 first, 2 second player. */
  readonly points: readonly number[];
  /** The piece that may go on capturing, while a turn is unfinished. */
  readonly moving: number | null;
  /** Points that piece has used in this turn, its own included. Empty between turns. */
  readonly visited: readonly number[];
}

/** One action. A capturing turn may take several, and `end` stops it early. */
export type FanoronaMove =
  | { readonly type: 'step'; readonly from: number; readonly to: number }
  | {
      readonly type: 'capture';
      readonly from: number;
      readonly to: number;
      readonly by: 'approach' | 'withdrawal';
      readonly captured: readonly number[];
    }
  | { readonly type: 'end' };

export interface FanoronaBoardProps extends BoardProps<FanoronaView, FanoronaMove> {
  /**
   * The chosen step captures in both directions, and the player has to pick one group.
   * `targets` then holds the points of both groups, and `selected` stays the piece.
   */
  readonly choice: {
    readonly to: number;
    readonly approach: readonly number[];
    readonly withdrawal: readonly number[];
  } | null;
}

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

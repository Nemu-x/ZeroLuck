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
 * Boards draw and report clicks. They never decide what is legal: the app owns
 * selection and derives `targets` from the engine.
 */
export interface MorrisBoardProps {
  readonly view: MorrisView;
  readonly player: Side;
  readonly selected: number | null;
  /** Points that are meaningful to click now. Empty when input is not allowed. */
  readonly targets: ReadonlySet<number>;
  /** Mark `targets` visibly. When false they stay clickable but unmarked. */
  readonly showHints: boolean;
  readonly lastMove: MorrisMove | null;
  /** Points of mills closed by the last action. */
  readonly closedMill: readonly number[];
  readonly winner: Side | null;
  readonly flipped: boolean;
  readonly reducedMotion: boolean;
  readonly onPoint: (point: number) => void;
}

/** Topology order matches the engine: rings of eight, clockwise from top-left. */
export const MORRIS_MILLS: readonly (readonly [number, number, number])[] = [
  ...[0, 8, 16].flatMap((r) =>
    [0, 2, 4, 6].map((k) => [r + k, r + k + 1, r + ((k + 2) % 8)] as const),
  ),
  ...[1, 3, 5, 7].map((k) => [k, k + 8, k + 16] as const),
];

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

export interface ThinkRequest {
  readonly id: number;
  readonly game: string;
  readonly state: Uint8Array;
  /** One of the names in `LEVELS`. */
  readonly level: string;
  /** Multiplies the thinking time of the level, for a computer that is short of time. */
  readonly timeScale?: number;
}

/** Asks for a judgement of every position of a game, from the last to the first. */
export interface JudgeRequest {
  readonly game: string;
  readonly variant: string;
  readonly moves: readonly number[];
}

export type JudgeResponse =
  | { readonly ply: number; readonly best: number | null; readonly share: number }
  | { readonly error: string };

export type ThinkResponse =
  | { readonly id: number; readonly move: number }
  | { readonly id: number; readonly error: string };

export interface ThinkRequest {
  readonly id: number;
  readonly game: string;
  readonly state: Uint8Array;
  /** One of the names in `LEVELS`. */
  readonly level: string;
  /** Multiplies the thinking time of the level, for a computer that is short of time. */
  readonly timeScale?: number;
}

export type ThinkResponse =
  | { readonly id: number; readonly move: number }
  | { readonly id: number; readonly error: string };

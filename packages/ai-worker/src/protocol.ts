export interface ThinkRequest {
  readonly id: number;
  readonly game: string;
  readonly state: Uint8Array;
  /** One of the names in `LEVELS`. */
  readonly level: string;
}

export type ThinkResponse =
  | { readonly id: number; readonly move: number }
  | { readonly id: number; readonly error: string };

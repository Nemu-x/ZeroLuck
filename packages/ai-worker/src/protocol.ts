import type { SearchLimits } from './levels';

export interface ThinkRequest {
  readonly id: number;
  readonly game: string;
  readonly state: Uint8Array;
  readonly limits: SearchLimits;
}

export type ThinkResponse =
  | { readonly id: number; readonly move: number }
  | { readonly id: number; readonly error: string };

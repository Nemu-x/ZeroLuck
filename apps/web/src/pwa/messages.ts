/** What a page may ask a service worker. A page can meet a newer worker, so existing messages must not change. */
export type Ask =
  /** How much is still missing on this device? */
  | { readonly type: 'status' }
  /** Download everything, or only these files. */
  | { readonly type: 'keep'; readonly urls?: readonly string[] }
  /** Take over, unless another window still uses the old version. */
  | { readonly type: 'activate' };

export interface Answer {
  /** Compressed bytes that are not on this device yet. */
  readonly missing: number;
  readonly failed?: boolean;
  /** Another window is open, so nothing was changed. */
  readonly busy?: boolean;
}

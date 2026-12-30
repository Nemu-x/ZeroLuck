import type { Dress } from './kit';
import type { Edge, Mill, Tray } from './layout';

/** What the two games of the family do not share. */
export interface Variant {
  readonly mills: readonly Mill[];
  readonly edges: readonly Edge[];
  readonly tray: Tray;
  readonly dress: Dress;
  /** The light over all lines when the game is won. */
  readonly net: string;
  /** Marks the corners of the rings, which the diagonals join. */
  readonly corners: boolean;
}

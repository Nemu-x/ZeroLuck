/**
 * The one place that decides how strong each difficulty is. The app only knows
 * the level numbers, so this table can be replaced without touching the UI.
 *
 * These are plain search limits: strength has not been measured by tournaments.
 */
export type Level = 1 | 2 | 3 | 4 | 5;

export interface SearchLimits {
  readonly depth: number;
  readonly nodes: number;
  readonly ms: number;
}

export const LEVELS: Readonly<Record<Level, SearchLimits>> = {
  1: { depth: 1, nodes: 2_000, ms: 200 },
  2: { depth: 2, nodes: 10_000, ms: 300 },
  3: { depth: 4, nodes: 100_000, ms: 600 },
  4: { depth: 7, nodes: 1_000_000, ms: 1_200 },
  5: { depth: 30, nodes: 20_000_000, ms: 2_500 },
};

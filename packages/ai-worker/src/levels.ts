/** Difficulty as the app and saved games know it. */
export type Level = 1 | 2 | 3 | 4 | 5;

/** The engine's name for each level. How each one plays is defined in `ai-core`. */
export const LEVELS: Readonly<Record<Level, string>> = {
  1: 'beginner',
  2: 'casual',
  3: 'advanced',
  4: 'expert',
  5: 'master',
};

/** The longest each level thinks about one action in any game, in milliseconds. */
const CEILING_MS: Readonly<Record<Level, number>> = { 1: 400, 2: 400, 3: 1_200, 4: 3_000, 5: 8_000 };

export interface Budget {
  /** Milliseconds the next action may cost altogether. */
  readonly spend: number;
  /** What the engine multiplies its thinking time by. 1 leaves the level as it is. */
  readonly scale: number;
}

/**
 * How long the computer may think about one action with `left` milliseconds on its
 * clock. It never spends more than a twelfth of them, so its time cannot run out in
 * a turn of many actions either.
 */
export function budgetOf(level: Level, left: number, increment: number): Budget {
  const spend = Math.min(left / 40 + increment / 2, left / 12);
  return { spend, scale: Math.min(1, spend / CEILING_MS[level]) };
}

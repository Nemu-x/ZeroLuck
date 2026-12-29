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

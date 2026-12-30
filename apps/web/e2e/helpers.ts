import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import {
  decodeBaghChalMove,
  decodeGomokuMove,
  decodeMorrisMove,
  Engine,
  gameVariants,
  initEngine,
} from '@zeroluck/engine';
import { POINT_NAMES as BAGH_CHAL } from '../src/games/bagh-chal/points';
import { POINT_NAMES as GOMOKU } from '../src/games/gomoku/points';
import { POINT_NAMES as MORRIS } from '../src/games/morris/points';

/** Which points to press for a move. Written apart from the app, which is what is being tested. */
const PRESSES = {
  morris(code: number) {
    const move = decodeMorrisMove(code);
    const path = move.type === 'slide' ? [move.from, move.to] : [move.type === 'capture' ? move.at : move.to];
    return path.map((p) => MORRIS[p] as string);
  },
  'twelve-mens-morris': (code: number): string[] => PRESSES.morris(code),
  'bagh-chal'(code: number) {
    const move = decodeBaghChalMove(code);
    return (move.type === 'place' ? [move.to] : [move.from, move.to]).map((p) => BAGH_CHAL[p] as string);
  },
  gomoku: (code: number) => [GOMOKU[decodeGomokuMove(code).to] as string],
} as const;
export type GameId = keyof typeof PRESSES;
export const GAME_IDS = Object.keys(PRESSES) as readonly GameId[];

export async function newEngine(moves: readonly number[] = [], game: GameId = 'morris'): Promise<Engine> {
  const wasm = new URL('../../../packages/engine/pkg/wasm_engine_bg.wasm', import.meta.url);
  await initEngine({ module_or_path: await readFile(wasm) });
  const engine = new Engine(game, gameVariants(game)[0] as string);
  for (const code of moves) if (!engine.apply(code)) throw new Error(`illegal move ${code}`);
  return engine;
}

export const point = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name},`) });

/** Plays an engine move by pressing the board. */
export async function press(page: Page, code: number, game: GameId = 'morris'): Promise<void> {
  for (const name of PRESSES[game](code)) await point(page, name).click();
}

/** The moves of the open game as the app saved them. */
export const savedMoves = (page: Page): Promise<number[]> =>
  page.evaluate(
    () =>
      new Promise<number[]>((resolve, reject) => {
        const open = indexedDB.open('zeroluck');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const id = location.hash.split('/').at(-1) as string;
          const get = open.result.transaction('games').objectStore('games').get(id);
          get.onsuccess = () => {
            open.result.close();
            resolve(get.result?.moves ?? []);
          };
        };
      }),
  );

/** Starts a game from the setup page. */
export async function start(page: Page, options: readonly RegExp[], game: GameId = 'morris'): Promise<void> {
  await page.goto(`/#/${game}`);
  for (const name of options) await page.getByRole('radio', { name }).press('Space');
  await page.getByRole('button', { name: /^(Start game|Начать партию)$/ }).click();
  await expect(page).toHaveURL(new RegExp(`#/${game}/game/`));
}

/** A whole game the engine plays against itself, as a list of moves. */
export async function selfPlay(
  depth: readonly [number, number],
  game: GameId = 'morris',
): Promise<{ moves: number[]; outcome: string }> {
  const engine = await newEngine([], game);
  const moves: number[] = [];
  while (engine.outcome === 'ongoing') {
    const best = engine.search(depth[engine.player as 0 | 1], 30_000, 5_000).best as number;
    engine.apply(best);
    moves.push(best);
  }
  return { moves, outcome: engine.outcome };
}

export const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

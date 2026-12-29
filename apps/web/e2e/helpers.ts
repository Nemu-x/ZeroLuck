import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { decodeMorrisMove, Engine, initEngine } from '@zeroluck/engine';
import { POINT_NAMES } from '../src/morris/geometry';

export async function newEngine(moves: readonly number[] = []): Promise<Engine> {
  const wasm = new URL('../../../packages/engine/pkg/wasm_engine_bg.wasm', import.meta.url);
  await initEngine({ module_or_path: await readFile(wasm) });
  const engine = new Engine('morris', 'standard');
  for (const code of moves) if (!engine.apply(code)) throw new Error(`illegal move ${code}`);
  return engine;
}

export const point = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name},`) });

/** Plays an engine move by pressing the board. */
export async function press(page: Page, code: number): Promise<void> {
  const move = decodeMorrisMove(code);
  const path = move.type === 'slide' ? [move.from, move.to] : [move.type === 'capture' ? move.at : move.to];
  for (const p of path) await point(page, POINT_NAMES[p] as string).click();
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
export async function start(page: Page, options: readonly RegExp[]): Promise<void> {
  await page.goto('/#/morris');
  for (const name of options) await page.getByRole('radio', { name }).check({ force: true });
  await page.getByRole('button', { name: /^(Start game|Начать партию)$/ }).click();
  await expect(page).toHaveURL(/#\/morris\/game\//);
}

/** A whole game the engine plays against itself, as a list of moves. */
export async function selfPlay(depth: readonly [number, number]): Promise<{ moves: number[]; outcome: string }> {
  const engine = await newEngine();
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

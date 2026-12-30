import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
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

export const HEX_SWAP = 256;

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
  fanorona(code: number) {
    const name = (p: number) => `${String.fromCharCode(97 + (p % 9))}${Math.floor(p / 9) + 1}`;
    return code >> 12 === 3 ? [] : [name((code >> 6) & 63), name(code & 63)];
  },
  hnefatafl(code: number) {
    const [from, k] = [Math.floor(code / 20), code % 20];
    const [rank, file] = [Math.floor(from / 11), from % 11];
    const others = (own: number) => Array.from({ length: 11 }, (_, i) => i).filter((i) => i !== own);
    const name = (f: number, r: number) => `${String.fromCharCode(97 + f)}${r + 1}`;
    const to = k < 10 ? name(others(file)[k] as number, rank) : name(file, others(rank)[k - 10] as number);
    return [name(file, rank), to];
  },
  raumschach(code: number) {
    const name = (p: number) =>
      `${'ABCDE'[Math.floor(p / 25)]}${'abcde'[p % 5]}${(Math.floor(p / 5) % 5) + 1}`;
    return [name(code & 127), name((code >> 7) & 127)];
  },
  hex: (code: number) => (code === HEX_SWAP ? [] : [`${String.fromCharCode(97 + (code & 15))}${(code >> 4) + 1}`]),
} as const;
export type GameId = keyof typeof PRESSES;
export const GAME_IDS = Object.keys(PRESSES) as readonly GameId[];

/** The buttons of moves that need no press on the board. */
const BUTTONS: Readonly<Record<string, RegExp>> = {
  fanorona: /^(End turn|Закончить ход)$/,
  hex: /^(Swap: take the stone|Забрать камень)$/,
};
/** What a pawn becomes, by the number in the move. */
const BECOMES = [/^(Knight|Конь)$/, /^(Bishop|Слон)$/, /^(Unicorn|Единорог)$/, /^(Rook|Ладья)$/, /^(Queen|Ферзь)$/];
/** Games whose setup page suggests another variant than the first, which the tests play. */
export const VARIANTS: Readonly<Record<string, RegExp>> = { hex: /^7 × 7/ };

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
  const names = PRESSES[game](code);
  for (const name of names) await point(page, name).click();
  if (game === 'fanorona' && names.length > 0) {
    // A step that would take men on both sides waits for a press on one of the groups.
    const group = page.getByRole('button', { name: code >> 12 === 1 ? /by approach|сближением/ : /by withdrawal|отходом/ });
    if ((await group.count()) > 0) await group.first().click();
  }
  if (game === 'raumschach' && code >> 14) {
    await page.getByRole('button', { name: BECOMES[(code >> 14) - 2] as RegExp }).click();
  }
  if (names.length === 0) await page.getByRole('button', { name: BUTTONS[game] as RegExp }).click();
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
  const variant = VARIANTS[game];
  for (const name of variant ? [variant, ...options] : options) await page.getByRole('radio', { name }).press('Space');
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

/** Firefox without a graphics card may have no WebGL, and the site then shows the flat board. Others must have it. */
export async function needs3D(page: Page, browserName: string) {
  if (browserName !== 'firefox') return;
  const webgl = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
  test.skip(!webgl, 'this Firefox has no WebGL');
}

/** Not `innerWidth`: on phones it grows with a page that is too wide. */
export const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

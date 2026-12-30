import { readFile } from 'node:fs/promises';
import { initEngine } from '@zeroluck/engine';
import type { GameRecord } from '@zeroluck/storage';
import { GAMES, loadGame } from '../games';
import type { Game } from '../play/definition';

export async function startEngine(): Promise<void> {
  const wasm = new URL('../../../../packages/engine/pkg/wasm_engine_bg.wasm', import.meta.url);
  await initEngine({ module_or_path: await readFile(wasm) });
}

/** Every game of the site by id. */
export const allGames = async (): Promise<Map<string, Game>> =>
  new Map(await Promise.all(GAMES.map(async ({ id }) => [id, await loadGame(id)] as const)));

export const record = (game: Game, over: Partial<GameRecord> = {}): GameRecord => ({
  v: 1,
  id: 'g',
  game: game.id,
  rules: game.ruleset,
  variant: game.variants[0],
  seats: [{ kind: 'human' }, { kind: 'human' }],
  moves: [],
  result: null,
  startedAt: 0,
  updatedAt: 0,
  ...over,
});

/** Repeatable random numbers from 0 up to `below`. */
export function dice(seed: number): (below: number) => number {
  let x = seed;
  return (below) => {
    x = (Math.imul(x, 1_103_515_245) + 12_345) & 0x7fff_ffff;
    return Math.floor((x / 0x8000_0000) * below);
  };
}

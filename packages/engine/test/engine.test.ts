import { readFile } from 'node:fs/promises';
import { beforeAll, expect, test } from 'vitest';
import { LEVELS } from '../../ai-worker/src/levels';
import { aiLevels, Engine, initEngine } from '../src/index';

beforeAll(async () => {
  const wasm = await readFile(new URL('../pkg/wasm_engine_bg.wasm', import.meta.url));
  await initEngine({ module_or_path: wasm });
});

test('rejects an illegal move without changing the state', () => {
  const game = new Engine('morris', 'standard');
  const before = game.stateHash();
  expect(game.apply(9999)).toBe(false);
  expect(game.stateHash()).toBe(before);
});

test('plays a whole AI game with legal moves and restores it from bytes', () => {
  const game = new Engine('morris', 'standard');
  while (game.outcome === 'ongoing') {
    const { best } = game.search(3, 20_000, 1_000);
    expect(best).toBeDefined();
    expect(game.apply(best as number)).toBe(true);
    const copy = Engine.fromBytes('morris', game.serialize());
    expect(copy.stateHash()).toBe(game.stateHash());
    copy.free();
  }
  expect(game.legalMoves()).toHaveLength(0);
});

test('reports bad input as an error', () => {
  expect(() => new Engine('chess', 'standard')).toThrow();
  expect(() => Engine.fromBytes('morris', new Uint8Array(5))).toThrow();
});

test('the app and the engine agree on the levels, and each one moves', () => {
  expect(Object.values(LEVELS)).toEqual(aiLevels());
  for (const level of aiLevels()) {
    const game = new Engine('morris', 'standard');
    const { best } = game.searchLevel(level, 0.05);
    expect(game.apply(best as number)).toBe(true);
  }
  expect(() => new Engine('morris', 'standard').searchLevel('perfect')).toThrow();
});

import { readFile } from 'node:fs/promises';
import { beforeAll, expect, test } from 'vitest';
import { decodeMorrisMove, Engine, initEngine, MORRIS_MILLS, parseMorrisView } from '../src/index';

beforeAll(async () => {
  const wasm = await readFile(new URL('../pkg/wasm_engine_bg.wasm', import.meta.url));
  await initEngine({ module_or_path: wasm });
});

test('decoded moves and mills agree with the engine', () => {
  const game = new Engine('morris', 'standard');
  let mills = 0;
  while (game.outcome === 'ongoing') {
    const mover = game.player + 1;
    // Uneven sides, so that mills do close.
    const code = game.search(game.player === 0 ? 4 : 1, 5_000, 1_000).best as number;
    const move = decodeMorrisMove(code);
    game.apply(code);
    const view = parseMorrisView(game.view());
    if (move.type === 'capture') {
      expect(view.points[move.at]).toBe(0);
      continue;
    }
    expect(view.points[move.to]).toBe(mover);
    if (move.type === 'slide') expect(view.points[move.from]).toBe(0);
    const closed = MORRIS_MILLS.some(
      (m) => m.includes(move.to) && m.every((p) => view.points[p] === mover),
    );
    expect(view.capturing).toBe(closed);
    if (closed) mills++;
  }
  expect(mills).toBeGreaterThan(0);
});

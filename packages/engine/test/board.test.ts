import { readFile } from 'node:fs/promises';
import { beforeAll, expect, test } from 'vitest';
import {
  decodeBaghChalMove,
  decodeGomokuMove,
  decodeMorrisMove,
  Engine,
  initEngine,
  MORRIS_DIAGONALS,
  MORRIS_MILLS,
  parseBaghChalView,
  parseGomokuView,
  parseMorrisView,
} from '../src/index';

beforeAll(async () => {
  const wasm = await readFile(new URL('../pkg/wasm_engine_bg.wasm', import.meta.url));
  await initEngine({ module_or_path: wasm });
});

test.each([
  ['morris', MORRIS_MILLS],
  ['twelve-mens-morris', [...MORRIS_MILLS, ...MORRIS_DIAGONALS]],
] as const)('decoded moves and mills agree with the engine: %s', (id, lines) => {
  const game = new Engine(id, 'standard');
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
    const closed = lines.some(
      (m) => m.includes(move.to) && m.every((p) => view.points[p] === mover),
    );
    expect(view.capturing).toBe(closed);
    if (closed) mills++;
  }
  expect(mills).toBeGreaterThan(0);
});

test('Bagh-Chal views follow the decoded moves', () => {
  const game = new Engine('bagh-chal', 'standard');
  const at = (name: string) => 'abcde'.indexOf(name[0] ?? '') + 5 * (Number(name[1]) - 1);
  let before = parseBaghChalView(game.view());
  expect(before).toMatchObject({ reserve: 20, captured: 0, trapped: [] });
  for (const corner of ['a1', 'e1', 'a5', 'e5']) expect(before.points[at(corner)]).toBe(2);
  const seen = new Set<string>();
  while (game.outcome === 'ongoing') {
    const mover = game.player + 1;
    const code = game.search(game.player === 0 ? 1 : 4, 5_000, 1_000).best as number;
    const move = decodeBaghChalMove(code);
    const notation = game.notation(code) ?? '';
    game.apply(code);
    const view = parseBaghChalView(game.view());
    expect(at(notation.slice(-2))).toBe(move.to);
    expect(view.points[move.to]).toBe(mover);
    if (move.type !== 'place') expect([before.points[move.from], view.points[move.from]]).toEqual([mover, 0]);
    if (move.type === 'jump') expect([before.points[move.over], view.points[move.over]]).toEqual([1, 0]);
    expect(view.reserve).toBe(before.reserve - (move.type === 'place' ? 1 : 0));
    expect(view.captured).toBe(before.captured + (move.type === 'jump' ? 1 : 0));
    for (const p of view.trapped) expect(view.points[p]).toBe(2);
    seen.add(move.type);
    before = view;
  }
  expect([...seen].sort()).toEqual(['jump', 'place', 'step']);
});

test('Gomoku views follow the decoded moves and show the winning line', () => {
  const game = new Engine('gomoku', 'freestyle');
  for (const [i, code] of [112, 0, 113, 1, 114, 2, 115, 3, 116].entries()) {
    expect(decodeGomokuMove(code)).toEqual({ type: 'place', to: code });
    expect(game.apply(code)).toBe(true);
    expect(parseGomokuView(game.view()).cells[code]).toBe(1 + (i % 2));
  }
  expect(game.outcome).toBe('win:0:five');
  expect(parseGomokuView(game.view()).winning).toEqual([112, 113, 114, 115, 116]);
});

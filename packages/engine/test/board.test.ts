import { readFile } from 'node:fs/promises';
import { beforeAll, expect, test } from 'vitest';
import {
  decodeBaghChalMove,
  decodeFanoronaMove,
  decodeGomokuMove,
  decodeHexMove,
  decodeMorrisMove,
  Engine,
  initEngine,
  mirrorHexCell,
  MORRIS_DIAGONALS,
  MORRIS_MILLS,
  parseBaghChalView,
  parseFanoronaView,
  parseGomokuView,
  parseHexView,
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

test.each([7, 9, 11, 13])('Hex views follow the decoded moves on size %i', (size) => {
  const game = new Engine('hex', `${size}x${size}`);
  let before = parseHexView(game.view());
  expect(before).toMatchObject({ size, canSwap: false, winning: [] });
  for (let ply = 0; game.outcome === 'ongoing'; ply++) {
    // Legal moves are spread over the board, so that both kinds of coordinates are told apart.
    const codes = [...game.legalMoves()];
    const code = codes[(ply * 7919 + 3) % codes.length] as number;
    const move = decodeHexMove(code, before);
    expect(move.type).toBe('place');
    expect(game.notation(code)).toBe(`${String.fromCharCode(97 + (move.to % size))}${Math.floor(move.to / size) + 1}`);
    const owner = game.player + 1;
    game.apply(code);
    before = parseHexView(game.view());
    expect(before.cells[move.to]).toBe(owner);
    expect(before.canSwap).toBe(ply === 0);
  }
  const side = Number(game.outcome.split(':')[1]);
  expect(before.winning.length).toBeGreaterThanOrEqual(size);
  for (const cell of before.winning) expect(before.cells[cell]).toBe(side + 1);
});

test('a Hex swap turns the stone over and moves it to the mirror cell', () => {
  const game = new Engine('hex', '9x9');
  game.apply((1 << 4) | 3);
  const before = parseHexView(game.view());
  const swap = [...game.legalMoves()].find((code) => game.notation(code) === 'swap') as number;
  expect(decodeHexMove(swap, before)).toEqual({ type: 'swap', from: 12, to: 28 });
  expect(mirrorHexCell(28, 9)).toBe(12);
  game.apply(swap);
  const after = parseHexView(game.view());
  expect([after.cells[12], after.cells[28], after.canSwap]).toEqual([0, 2, false]);
});

test('Fanorona views follow the decoded moves, and the men they take are the right ones', () => {
  const seen = new Set<string>();
  let choices = 0;
  for (let round = 0; round < 6; round++) {
    const game = new Engine('fanorona', 'standard');
    let before = parseFanoronaView(game.view());
    for (let ply = 0; game.outcome === 'ongoing' && ply < 300; ply++) {
      const codes = [...game.legalMoves()];
      const code = codes[(ply * 7919 + round) % codes.length] as number;
      const mover = game.player;
      const move = decodeFanoronaMove(code, before);
      game.apply(code);
      const after = parseFanoronaView(game.view());
      const points = [...before.points];
      if (move.type !== 'end') {
        points[move.from] = 0;
        points[move.to] = mover + 1;
        if (move.type === 'capture') {
          expect(move.captured.length).toBeGreaterThan(0);
          for (const p of move.captured) points[p] = 0;
          const both = codes.filter((c) => c % 4096 === code % 4096).length === 2;
          if (both) choices++;
        }
      }
      expect(after.points).toEqual(points);
      const goesOn = game.outcome === 'ongoing' && game.player === mover;
      expect(after.moving).toBe(goesOn && move.type !== 'end' ? move.to : null);
      if (goesOn && move.type !== 'end') {
        expect([...after.visited].sort()).toEqual([...new Set([...before.visited, move.from, move.to])].sort());
      } else expect(after.visited).toEqual([]);
      seen.add(move.type === 'capture' ? move.by : move.type);
      before = after;
    }
  }
  expect([...seen].sort()).toEqual(['approach', 'end', 'step', 'withdrawal']);
  expect(choices).toBeGreaterThan(0);
});

import { Engine, type Side } from '@zeroluck/engine';
import type { GameRecord } from '@zeroluck/storage';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import morris from '../games/morris';
import { record, startEngine } from '../test/engine';
import { GameController, type GameDeps, type Thinker } from './controller';
import type { Game } from './definition';
import { buttonsOf, EMPTY_HAND, freshHand, putBack, selectedOf, tap, targetsOf } from './hand';
import { lastTurn, type Ply, type Position, rebuild, turnsOf } from './timeline';

beforeAll(startEngine);

/** Moves of an imagined game with chains of captures, written as the points to press. */
const game = {
  presses: (move: string) => move.split(' ').filter(Boolean).map(Number),
  refusal: (_: Position, picked: readonly number[]) => (picked.length > 0 ? 'far' : 'nothing'),
} as unknown as Game;
const position = (moves: readonly string[], midTurn = false): Position => ({
  view: null,
  player: 0,
  options: moves.map((move, code) => ({ code, move })),
  result: null,
  lastMove: null,
  midTurn,
});
const holding = (...picked: number[]) => ({ ...EMPTY_HAND, picked });

describe('hand', () => {
  test('a move with a third press waits for it only where two moves look the same', () => {
    // From 1 to 2 captures either forwards (press 3) or backwards (press 0).
    const here = position(['1 2 3', '1 2 0', '1 5']);
    expect(targetsOf(game, here, holding(1))).toEqual(new Set([2, 5]));
    expect(tap(game, here, holding(1), 2)).toEqual({ type: 'hold', hand: holding(1, 2) });
    expect(targetsOf(game, here, holding(1, 2))).toEqual(new Set([3, 0]));
    expect(tap(game, here, holding(1, 2), 0)).toEqual({ type: 'play', code: 1 });
    expect(tap(game, here, holding(1, 2), 2)).toEqual({ type: 'hold', hand: holding(1) });
    expect(tap(game, here, holding(1, 2), 9)).toMatchObject({ type: 'refuse', hand: { picked: [1, 2], notice: 'far' } });
  });

  test('in the middle of a turn the piece that goes on is already in the hand', () => {
    const here = position(['4 5', '4 6', ''], true);
    const hand = freshHand(game, here);
    expect(hand.picked).toEqual([4]);
    expect(selectedOf(hand)).toBe(4);
    expect(targetsOf(game, here, hand)).toEqual(new Set([5, 6]));
    expect(tap(game, here, hand, 6)).toEqual({ type: 'play', code: 1 });
    // It cannot be put down, because nothing else may move.
    expect(tap(game, here, hand, 4)).toEqual({ type: 'hold', hand });
    expect(buttonsOf(game, here)).toMatchObject([{ code: 2, label: 'turn.end' }]);
    expect(freshHand(game, position(['4 5', '3 6'], true)).picked).toEqual([]);
    expect(freshHand(game, position(['4 5']))).toEqual(EMPTY_HAND);
  });

  test('everything in the hand can be put back at once', () => {
    const here = position(['1 2 3', '1 2 0']);
    expect(putBack(game, here, holding(1, 2))).toEqual(EMPTY_HAND);
    expect(putBack(game, here, { ...EMPTY_HAND, aimed: { point: 1, code: 0 } })).toEqual(EMPTY_HAND);
    expect(putBack(game, here, { ...EMPTY_HAND, notice: 'far' })).toEqual(EMPTY_HAND);
    expect(putBack(game, here, EMPTY_HAND)).toBe(EMPTY_HAND);
    // The piece that has to go on stays.
    const going = position(['4 5 6', '4 5 7', ''], true);
    expect(putBack(game, going, holding(4, 5)).picked).toEqual([4]);
  });

  test('a list of points is one press on any of them', () => {
    const lists = { ...game, presses: (move: string) => (move === 'on' ? [1, 2, [3, 4]] : [1, 2, [0]]) } as unknown as Game;
    const here = position(['on', 'back']);
    expect(targetsOf(lists, here, holding(1, 2))).toEqual(new Set([3, 4, 0]));
    for (const point of [3, 4]) expect(tap(lists, here, holding(1, 2), point)).toEqual({ type: 'play', code: 0 });
    expect(tap(lists, here, holding(1, 2), 0)).toEqual({ type: 'play', code: 1 });
  });

  test('a move on the board can have a button as well', () => {
    const named = { ...game, button: (move: string) => (move === '7' ? 'turn.takeOver' : undefined) } as unknown as Game;
    const here = position(['7', '8']);
    expect(buttonsOf(named, here)).toMatchObject([{ code: 0, label: 'turn.takeOver' }]);
    expect(tap(named, here, EMPTY_HAND, 7)).toEqual({ type: 'play', code: 0 });
    expect(buttonsOf(game, here)).toEqual([]);
  });

  test('a finger aims first and confirms with a second press', () => {
    const here = position(['7', '8']);
    const first = tap(game, here, EMPTY_HAND, 7, true);
    expect(first).toEqual({ type: 'hold', hand: { ...EMPTY_HAND, aimed: { point: 7, code: 0 } } });
    if (first.type !== 'hold') return;
    expect(selectedOf(first.hand)).toBe(7);
    expect(tap(game, here, first.hand, 8, true)).toMatchObject({ hand: { aimed: { point: 8, code: 1 } } });
    expect(tap(game, here, first.hand, 7, true)).toEqual({ type: 'play', code: 0 });
    expect(tap(game, here, EMPTY_HAND, 7)).toEqual({ type: 'play', code: 0 });
  });
});

test('actions of one turn are read together', () => {
  const ply = (player: Side, notation: string): Ply => ({ code: 0, move: null, player, notation });
  const plies = [ply(0, 'a1-a2'), ply(1, 'c3xc4'), ply(1, 'c4xd4'), ply(1, 'end'), ply(0, 'b1')];
  const joined = { ...game, turnText: (parts: readonly string[]) => parts.filter((p) => p !== 'end').join(' ') };
  expect(turnsOf(joined, plies)).toEqual([
    { player: 0, text: 'a1-a2', end: 1 },
    { player: 1, text: 'c3xc4 c4xd4', end: 4 },
    { player: 0, text: 'b1', end: 5 },
  ]);
  expect(turnsOf(game, plies)[1]?.text).toBe('c3xc4c4xd4end');
  expect(lastTurn(plies.slice(0, 4)).map((p) => p.notation)).toEqual(['c3xc4', 'c4xd4', 'end']);
  expect(lastTurn([])).toEqual([]);
});

test('illegal moves, dishonest results and other rules are refused', () => {
  const moves = [0, 8, 1, 9, 2, (2 << 10) | 8];
  const check = (over: Partial<GameRecord>) => rebuild(morris, record(morris, { moves, ...over })) !== null;
  expect(check({})).toBe(true);
  expect(check({ moves: [0, 0] })).toBe(false);
  expect(check({ result: { winner: 0, reason: 'pieces' } })).toBe(false);
  expect(check({ result: { winner: 0, reason: 'resign' } })).toBe(true);
  expect(check({ rules: '2.0' })).toBe(false);
  expect(check({ game: 'gomoku' })).toBe(false);
  expect(check({ variant: 'freestyle' })).toBe(false);
});

describe('controller', () => {
  const computer: GameRecord['seats'] = [{ kind: 'human' }, { kind: 'computer', level: 1 }];

  /** Answers when told to, and records what it was asked. */
  function manual() {
    const asked: { resolve: (code: number) => void; reject: (e: Error) => void }[] = [];
    const thinker: Thinker = {
      think: () => new Promise((resolve, reject) => asked.push({ resolve, reject })),
      cancel: vi.fn(),
      dispose: vi.fn(),
    };
    return { asked, thinker };
  }
  function open(over: Partial<GameRecord>, thinker: Thinker, extra: Partial<GameDeps> = {}) {
    const save = vi.fn<GameDeps['save']>();
    const game = GameController.open(morris, record(morris, over), { thinker, save, ...extra });
    if (!game) throw new Error('bad record');
    game.start();
    return { game, save };
  }
  const settle = () => new Promise((done) => setTimeout(done, 5));

  test('the computer answers and every move is saved', async () => {
    const { asked, thinker } = manual();
    const { game, save } = open({ seats: computer }, thinker);
    game.press(0);
    expect(game.getState()).toMatchObject({ thinking: true, canAct: false });
    game.press(1);
    expect(game.getState().plies).toHaveLength(1);
    asked[0]?.resolve(5);
    await settle();
    expect(game.getState()).toMatchObject({ thinking: false, canAct: true });
    expect(save.mock.lastCall?.[0].moves).toEqual([0, 5]);
  });

  test('a piece in the hand goes back without a move', () => {
    const moves = [0, 8, 1, 9, 2, (2 << 10) | 8];
    const { game, save } = open({ moves }, manual().thinker);
    game.press(23, true);
    expect(game.getState().hand.aimed).not.toBeNull();
    game.drop();
    expect(game.getState().hand).toEqual(EMPTY_HAND);
    const before = game.getState();
    game.drop();
    expect(game.getState()).toBe(before);
    expect(save).not.toHaveBeenCalled();
  });

  test('a suggestion is taken in the hand, and doing something else puts it away', async () => {
    const { asked, thinker } = manual();
    const { game, save } = open({ seats: computer }, thinker);
    game.suggest();
    expect(game.getState()).toMatchObject({ advising: true, advice: null, canAct: true });
    game.suggest();
    expect(asked).toHaveLength(1);
    asked[0]?.resolve(9);
    await settle();
    expect(game.getState()).toMatchObject({ advising: false, advice: 9, thinking: false });
    expect(save.mock.lastCall?.[0]).toMatchObject({ helped: true, moves: [] });
    game.drop();
    expect(game.getState().advice).toBeNull();
    // A move of one's own makes the question pointless.
    game.suggest();
    game.press(3);
    asked[1]?.resolve(9);
    await settle();
    expect(game.getState()).toMatchObject({ advising: false, advice: null, thinking: true });
    expect(game.getState().plies.map((p) => p.code)).toEqual([3]);
    // Not while the computer thinks.
    game.suggest();
    expect(asked).toHaveLength(3);
  });

  test('an answer that arrives after the game changed is dropped', async () => {
    const { asked, thinker } = manual();
    const { game } = open({ seats: computer }, thinker);
    game.press(0);
    game.resign();
    asked[0]?.resolve(5);
    await settle();
    expect(game.getState().plies).toHaveLength(1);
    expect(game.getState().record.result).toEqual({ winner: 1, reason: 'resign' });
  });

  test('leaving stops the worker and returning asks again', async () => {
    const { asked, thinker } = manual();
    const { game } = open({ seats: computer }, thinker);
    game.press(0);
    game.stop();
    expect(thinker.dispose).toHaveBeenCalled();
    game.start();
    asked[0]?.resolve(5);
    await settle();
    expect(game.getState().plies).toHaveLength(1);
    asked[1]?.resolve(6);
    await settle();
    expect(game.getState().plies).toHaveLength(2);
  });

  test.each(['crash', 'illegal move'])('recovers from a %s', async (kind) => {
    const { asked, thinker } = manual();
    const { game } = open({ seats: computer }, thinker);
    game.press(0);
    if (kind === 'crash') asked[0]?.reject(new Error('gone'));
    else asked[0]?.resolve(0);
    await settle();
    expect(game.getState()).toMatchObject({ computerFailed: true, thinking: false });
    game.start();
    asked[1]?.resolve(5);
    await settle();
    expect(game.getState()).toMatchObject({ computerFailed: false, canAct: true });
  });

  test('two computers finish a legal game that can be rebuilt', async () => {
    const thinker: Thinker = {
      think: async (id, state) => Engine.fromBytes(id, state).search(3, 20_000, 1_000).best as number,
      cancel: () => undefined,
      dispose: () => undefined,
    };
    const seat = { kind: 'computer', level: 1 } as const;
    const { game } = open({ seats: [seat, seat] }, thinker);
    await vi.waitFor(() => expect(game.getState().record.result).not.toBeNull(), 20_000);
    expect(rebuild(morris, game.getState().record)).not.toBeNull();
  }, 25_000);

  test('in a shared game the side to move resigns', () => {
    const { game } = open({}, manual().thinker);
    game.press(0);
    game.resign();
    expect(game.getState().record.result).toEqual({ winner: 0, reason: 'resign' });
    game.press(1);
    expect(game.getState().plies).toHaveLength(1);
  });
});

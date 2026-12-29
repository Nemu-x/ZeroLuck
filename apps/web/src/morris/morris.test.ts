import { readFile } from 'node:fs/promises';
import { Engine, initEngine } from '@zeroluck/engine';
import type { GameRecord } from '@zeroluck/storage';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { GameController, type GameDeps, type Thinker } from './controller';
import { neighbour, POINT_NAMES, readingOrder } from './geometry';
import { phaseOf, tap, targetsOf } from './input';
import { answer, LESSONS, openLesson, openPosition } from './lessons';
import { rebuild, Timeline, turnsOf } from './timeline';

beforeAll(async () => {
  const wasm = new URL('../../../../packages/engine/pkg/wasm_engine_bg.wasm', import.meta.url);
  await initEngine({ module_or_path: await readFile(wasm) });
});

const record = (over: Partial<GameRecord> = {}): GameRecord => ({
  v: 1,
  id: 'g',
  game: 'morris',
  rules: '1.0',
  variant: 'standard',
  seats: [{ kind: 'human' }, { kind: 'human' }],
  moves: [],
  result: null,
  startedAt: 0,
  updatedAt: 0,
  ...over,
});

describe('geometry', () => {
  test('names match the engine', () => {
    const engine = new Engine('morris', 'standard');
    expect(POINT_NAMES).toEqual(POINT_NAMES.map((_, p) => engine.notation(p)));
  });

  test.each([false, true])('arrow keys reach every point (flipped: %s)', (flipped) => {
    const start = readingOrder(flipped)[0] as number;
    const seen = new Set([start]);
    for (const p of seen) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = neighbour(p, dx, dy, flipped);
        if (next !== null) seen.add(next);
      }
    }
    expect(seen.size).toBe(24);
  });
});

describe('input', () => {
  test('selects, moves, explains refusals', () => {
    const { current } = openPosition([[0, 1, 3, 15], [9, 13, 20, 22]], [0, 0]);
    expect(phaseOf(current, true)).toBe('move');
    expect(targetsOf(current, null)).toEqual(new Set([0, 1, 3, 15]));
    expect(targetsOf(current, 3)).toEqual(new Set([2, 4, 11]));
    expect(tap(current, null, 3)).toEqual({ type: 'select', point: 3 });
    expect(tap(current, 3, 3)).toEqual({ type: 'select', point: null });
    expect(tap(current, 3, 0)).toEqual({ type: 'select', point: 0 });
    expect(tap(current, 3, 2).type).toBe('play');
    expect(tap(current, 3, 23)).toEqual({ type: 'refuse', why: 'unreachable' });
    expect(tap(current, null, 9)).toEqual({ type: 'refuse', why: 'not-yours' });
  });

  test('a mill protects its pieces', () => {
    const lesson = LESSONS.find((l) => l.id === 'capture');
    if (!lesson) throw new Error('missing lesson');
    const { current } = openLesson(lesson);
    expect(phaseOf(current, true)).toBe('capture');
    expect(targetsOf(current, null)).toEqual(new Set([15]));
    expect(tap(current, null, 10)).toEqual({ type: 'refuse', why: 'protected' });
  });
});

describe('timeline', () => {
  // a7 b6 d7 d6 g7 closes the top row, then takes b6.
  const moves = [0, 8, 1, 9, 2, (2 << 10) | 8];

  test('rebuilds positions and joins a capture to its turn', () => {
    const timeline = Timeline.replay('standard', moves);
    expect(timeline?.positions).toHaveLength(7);
    expect(timeline?.positions[5]?.closedMill).toEqual([0, 1, 2]);
    expect(turnsOf(timeline?.plies ?? []).map((t) => t.text)).toEqual(['a7', 'b6', 'd7', 'd6', 'g7xb6']);
  });

  test('refuses illegal moves and dishonest results', () => {
    expect(rebuild(record({ moves }))).not.toBeNull();
    expect(rebuild(record({ moves: [0, 0] }))).toBeNull();
    expect(rebuild(record({ moves, result: { winner: 0, reason: 'pieces' } }))).toBeNull();
    expect(rebuild(record({ moves, result: { winner: 0, reason: 'resign' } }))).not.toBeNull();
  });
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
    const game = GameController.open(record(over), { thinker, save, ...extra });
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
    expect(rebuild(game.getState().record)).not.toBeNull();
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

describe('lessons', () => {
  test.each(LESSONS)('$id can be completed on the real engine', (lesson) => {
    const timeline = openLesson(lesson);
    expect(lesson.done(timeline)).toBe(false);
    for (let guard = 0; !lesson.done(timeline) && guard < 10; guard++) {
      const { options, player } = timeline.current;
      expect(player).toBe(0);
      const good = options.find(({ code, move }) => {
        if (move.type === 'capture') return true;
        const probe = openLesson(lesson, timeline.plies.slice(lesson.intro?.length ?? 0).map((p) => p.code));
        probe.play(code);
        return lesson.accepts(probe.current);
      });
      expect(good).toBeDefined();
      timeline.play(good?.code as number);
      answer(lesson, timeline);
    }
    expect(lesson.done(timeline)).toBe(true);
  });

  test('the double mill works whichever pieces are taken', () => {
    const lesson = LESSONS.find((l) => l.id === 'double');
    if (!lesson) throw new Error('missing lesson');
    for (const victim of [4, 6, 12, 20, 22]) {
      const timeline = openLesson(lesson);
      timeline.play((1 << 10) | (1 << 5) | 9);
      expect(timeline.play((2 << 10) | victim)).toBe(true);
      answer(lesson, timeline);
      expect(timeline.play((1 << 10) | (9 << 5) | 1)).toBe(true);
      expect(timeline.current.view.capturing).toBe(true);
    }
  });
});

import { Engine } from '@zeroluck/engine';
import { GameClock, type TimeControl } from '@zeroluck/clock';
import { type GameRecord, parseRecord, versioned } from '@zeroluck/storage';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { GAMES } from '../games';
import { allGames, record, startEngine } from '../test/engine';
import { formatTime } from '../ui/clock';
import { choiceOf, controlOf } from '../ui/TimePicker';
import { GameController, type Thinker } from './controller';
import type { Game } from './definition';
import { openingOf } from './opening';
import { rebuild, Timeline } from './timeline';

let games: Map<string, Game>;
let morris: Game;
beforeAll(async () => {
  await startEngine();
  games = await allGames();
  morris = games.get('morris') as Game;
});
beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const human = { kind: 'human' } as const;
const computer = (level: 1 | 2 | 3 | 4 | 5) => ({ kind: 'computer', level }) as const;
const blitz: TimeControl = { initial: 180, increment: 2 };

/** Takes as long as a slow device would: all the time the level has, scaled as asked. */
function slow(ceiling = 8_000) {
  const asked: { level: number; scale: number | undefined }[] = [];
  let timer: ReturnType<typeof setTimeout>;
  const stop = vi.fn(() => clearTimeout(timer));
  const thinker: Thinker = {
    think: (game, state, level, scale) =>
      new Promise((resolve) => {
        asked.push({ level, scale });
        const best = Engine.fromBytes(game, state).legalMoves()[0] as number;
        timer = setTimeout(() => resolve(best), ceiling * (scale ?? 1) + 20);
      }),
    cancel: stop,
    dispose: stop,
  };
  return { thinker, asked, stop };
}

function open(over: Partial<GameRecord>, control: TimeControl | null = blitz, thinker = slow().thinker, pace = 0) {
  const saves: GameRecord[] = [];
  const events: string[] = [];
  const from = versioned({ ...record(morris, over), ...(control && { clock: new GameClock(control).save(0) }) });
  const reopen = (saved: GameRecord) => {
    // Through the parser, as everything that was stored.
    const game = GameController.open(morris, parseRecord(JSON.parse(JSON.stringify(saved))) as GameRecord, {
      thinker,
      save: (next) => saves.push(next),
      onEvent: (event) => events.push(event),
      pace,
    });
    if (!game) throw new Error('the saved game does not open');
    game.start();
    return game;
  };
  return { game: reopen(from), saves, events, reopen, last: () => saves.at(-1) as GameRecord };
}
const left = (game: GameController) => {
  const { clock } = game.getState();
  if (!clock) throw new Error('no clock');
  return clock;
};

describe('two people at one device', () => {
  test('the first turn is free, then time runs out and ends the game', async () => {
    const { game, last, events } = open({});
    await wait(500_000);
    expect(game.getState().record.result).toBeNull();
    game.press(0);
    expect(left(game).running).toBe(1);
    await wait(179_000);
    expect(game.getState().record.result).toBeNull();
    await wait(1_100);
    expect(last().result).toEqual({ winner: 0, reason: 'time' });
    expect(last().clock).toMatchObject({ left: [180_000, 0], lefts: [180_000] });
    expect(events.at(-1)).toBe('won');
    expect(rebuild(morris, last())).not.toBeNull();
    game.press(1);
    expect(game.getState().plies).toHaveLength(1);
  });

  test('capturing after a mill belongs to the same turn', async () => {
    const { game, last } = open({});
    // a7 d7 g7 in a row, then one of the others is taken.
    for (const point of [0, 8, 1, 9, 2]) {
      await wait(1_000);
      game.press(point);
    }
    expect(game.getState().positions.at(-1)?.midTurn).toBe(true);
    await wait(3_000);
    game.press(8);
    expect(last().clock?.lefts).toEqual([180_000, 181_000, 181_000, 182_000, 180_000, 179_000]);
  });

  test('closing or reloading the page stops the clocks', async () => {
    const { game, last, reopen } = open({});
    game.press(0);
    await wait(30_000);
    game.stop();
    await wait(1e9);
    expect(game.getState().record.result).toBeNull();
    const later = reopen(last());
    expect(left(later).left).toEqual([180_000, 150_000]);
    await wait(10_000);
    expect(left(later).running).toBe(1);
    later.press(1);
    expect(last().clock?.lefts).toEqual([180_000, 142_000]);
  });

  test('a page that crashes loses a few seconds of the count at most', async () => {
    const { game, last } = open({});
    game.press(0);
    await wait(64_000);
    expect(last().clock?.left[1]).toBeGreaterThan(115_000);
    expect(last().clock?.left[1]).toBeLessThan(126_000);
  });

  test('stands still while hidden or paused', async () => {
    const { game } = open({});
    game.press(0);
    await wait(10_000);
    game.setHidden(true);
    await wait(500_000);
    game.setHidden(false);
    await wait(10_000);
    game.pause();
    expect(game.getState()).toMatchObject({ paused: true, canAct: false });
    game.press(1);
    await wait(500_000);
    // Hiding and showing the page does not end a pause.
    game.setHidden(true);
    game.setHidden(false);
    await wait(500_000);
    game.resume();
    await wait(10_000);
    game.press(1);
    expect(left(game).lefts).toEqual([180_000, 152_000]);
  });

  test('a late timer changes nothing: the clock is right and no late move counts', () => {
    let now = 0;
    const saves: GameRecord[] = [];
    const from = versioned({ ...record(morris), clock: new GameClock(blitz).save(0) });
    const deps = { thinker: slow().thinker, save: (r: GameRecord) => saves.push(r), ticks: () => now };
    const game = GameController.open(morris, from, deps) as GameController;
    game.start();
    game.press(0);
    now = 200_000;
    game.press(1);
    expect(saves.at(-1)).toMatchObject({ moves: [0], result: { winner: 0, reason: 'time' } });
  });

  test('a game that is thrown away is not saved again', async () => {
    const { game, saves } = open({});
    game.press(0);
    await wait(500);
    const before = saves.length;
    game.discard();
    game.stop();
    game.keep();
    expect(saves).toHaveLength(before);
  });

  test('without a time control nothing is measured and the record stays as it was', async () => {
    const { game, last } = open({}, null);
    game.press(0);
    await wait(1e7);
    game.setHidden(true);
    expect(game.getState()).toMatchObject({ clock: null, canAct: true });
    expect(last().v).toBe(1);
    expect('clock' in last()).toBe(false);
  });
});

describe('against the computer', () => {
  test.each([1, 2, 3, 4, 5] as const)('level %i does not lose on time at 3+2 on the slowest device', async (level) => {
    const ceiling = [400, 400, 1_200, 3_000, 8_000][level - 1];
    const { thinker, asked } = slow(ceiling);
    const { game } = open({ seats: [human, computer(level)] }, blitz, thinker, 650);
    for (let turn = 0; turn < 150 && !game.getState().record.result; turn++) {
      const { options } = game.getState().positions.at(-1) as Timeline['current'];
      game.act(options[0]?.code as number);
      for (let i = 0; i < 100 && !game.getState().canAct && !game.getState().record.result; i++) await wait(200);
      expect(left(game).left[1]).toBeGreaterThan(1_000);
    }
    expect(game.getState().record.result?.reason).not.toBe('time');
    expect(asked.length).toBeGreaterThan(10);
    if (level <= 3) expect(asked.every(({ scale }) => scale === 1)).toBe(true);
  });

  test('its thinking counts, and the pause before a quick answer too', async () => {
    const { game } = open({ seats: [human, computer(1)] }, blitz, slow(100).thinker, 650);
    game.press(0);
    await wait(700);
    expect(game.getState().canAct).toBe(true);
    expect(left(game).left[1]).toBeCloseTo(181_350, -2);
  });

  test('without a clock it thinks as long as its level does', async () => {
    const { thinker, asked } = slow(10);
    const { game } = open({ seats: [human, computer(5)] }, null, thinker);
    game.press(0);
    await wait(100);
    expect(asked).toEqual([{ level: 5, scale: 1 }]);
  });

  test('while paused it does not think', async () => {
    const { thinker, asked, stop } = slow();
    const { game } = open({ seats: [human, computer(5)] }, blitz, thinker);
    game.press(0);
    game.pause();
    expect(stop).toHaveBeenCalled();
    await wait(100_000);
    expect(game.getState().plies).toHaveLength(1);
    game.resume();
    await wait(9_000);
    expect(asked).toHaveLength(2);
    expect(game.getState().plies).toHaveLength(2);
    expect(left(game).left[1]).toBeGreaterThan(170_000);
  });
});

describe('the computer against itself', () => {
  const seats = [computer(1), computer(2)] as const;

  test('plays by itself, at the speed asked for', async () => {
    const { game } = open({ seats }, null, slow(10).thinker, 2_000);
    await wait(10_100);
    expect(game.getState().plies).toHaveLength(5);
    expect(game.getState().canAct).toBe(false);
    game.setPace(100);
    await wait(2_000 + 1_050);
    expect(game.getState().plies.length).toBeGreaterThan(13);
    game.press(20);
    game.resign();
    expect(game.getState().record.result).toBeNull();
  });

  test('pauses, goes one step, and goes on', async () => {
    const { game } = open({ seats }, null, slow(10).thinker, 2_000);
    await wait(4_100);
    game.pause();
    await wait(10_000);
    expect(game.getState()).toMatchObject({ paused: true, thinking: false });
    expect(game.getState().plies).toHaveLength(2);
    game.step();
    await wait(300);
    expect(game.getState().plies).toHaveLength(3);
    await wait(10_000);
    expect(game.getState().plies).toHaveLength(3);
    game.resume();
    await wait(2_100);
    expect(game.getState().plies).toHaveLength(4);
    // A step while it plays lets it finish the move at hand.
    game.step();
    await wait(10_000);
    expect(game.getState()).toMatchObject({ paused: true });
    expect(game.getState().plies).toHaveLength(5);
  });

  test('rests while nobody can see it, and lets the worker go when left or over', async () => {
    const { thinker, stop } = slow(10);
    const { game } = open({ seats }, null, thinker, 1_000);
    await wait(1_100);
    game.setHidden(true);
    expect(stop).toHaveBeenCalledTimes(1);
    await wait(60_000);
    expect(game.getState().plies).toHaveLength(1);
    game.setHidden(false);
    await wait(1_100);
    expect(game.getState().plies).toHaveLength(2);
    game.stop();
    expect(stop).toHaveBeenCalledTimes(2);
  });

  test('a number always gives the same first moves, and numbers differ', () => {
    for (const game of games.values()) {
      const openings = Array.from({ length: 40 }, (_, i) => openingOf(game, game.variants[0], i + 1));
      expect(openings[6]).toEqual(openingOf(game, game.variants[0], 7));
      expect(openings.every(({ opening, moves }) => opening.plies === moves.length && moves.length === 4)).toBe(true);
      // Fanorona has only 337 ways to begin, so a few numbers share one.
      expect(new Set(openings.map(({ moves }) => moves.join())).size).toBeGreaterThan(30);
      for (const { moves } of openings) expect(Timeline.replay(game, game.variants[0], moves)?.current.result).toBeNull();
    }
  });

  test('a watched game is a record like any other', () => {
    const { opening, moves } = openingOf(morris, 'standard', 12);
    const saved = parseRecord(versioned({ ...record(morris, { seats, moves }), opening }));
    expect(saved?.opening).toEqual({ seed: 12, plies: 4 });
    expect(rebuild(morris, saved as GameRecord)?.plies).toHaveLength(4);
  });
});

test.each(GAMES.map((card) => card.id))('%s: a computer short of time answers quickly', (id) => {
  vi.useRealTimers();
  const game = games.get(id) as Game;
  const { moves } = openingOf(game, game.variants[0], 3);
  const state = Timeline.replay(game, game.variants[0], moves)?.serialize() as Uint8Array;
  const start = performance.now();
  Engine.fromBytes(id, state).searchLevel('master', 0.02);
  expect(performance.now() - start).toBeLessThan(1_500);
});

test('a loss on time has to fit the clock', () => {
  const base = versioned({
    ...record(morris, { moves: [0], result: { winner: 0, reason: 'time' } }),
    clock: { control: blitz, lefts: [180_000], left: [180_000, 0] },
  });
  expect(rebuild(morris, base)).not.toBeNull();
  const clock = { control: blitz, lefts: [180_000], left: [180_000, 1] } as const;
  expect(rebuild(morris, { ...base, clock })).toBeNull();
  expect(rebuild(morris, { ...base, result: { winner: 1, reason: 'time' } })).toBeNull();
  expect(rebuild(morris, record(morris, { moves: [0], result: { winner: 0, reason: 'time' } }))).toBeNull();
});

test('times are shown so that 0:00 means the end', () => {
  expect([0, 1, 1_000, 59_001, 60_000, 599_999, 3_600_000, 10_799_001].map(formatTime)).toEqual([
    '0:00',
    '0:01',
    '0:01',
    '1:00',
    '1:00',
    '10:00',
    '1:00:00',
    '3:00:00',
  ]);
});

test('the chosen time comes back as it was, also a custom one', () => {
  for (const control of [null, blitz, { initial: 1800, increment: 0 }, { initial: 420, increment: 7 }]) {
    expect(controlOf(choiceOf(control))).toEqual(control);
  }
  expect(choiceOf(null).kind).toBe('none');
  expect(choiceOf({ initial: 420, increment: 7 }).kind).toBe('custom');
  expect(controlOf({ kind: 'custom', minutes: null, seconds: 5 })).toBeNull();
});

describe('taking back', () => {
  const past = (game: GameController) => game.getState().plies.map((ply) => ply.code);

  test('at one device undoes the latest turn, or the part of it already played', async () => {
    const { game, last } = open({}, null);
    expect(game.getState().canTakeBack).toBe(false);
    // a7, then the two others of its mill with replies elsewhere: a capture is due.
    for (const point of [0, 8, 1, 9, 2]) game.press(point);
    expect(game.getState().positions.at(-1)?.midTurn).toBe(true);
    game.takeBack();
    expect(past(game)).toHaveLength(4);
    expect(game.getState().positions.at(-1)).toMatchObject({ player: 0, midTurn: false });
    game.press(2);
    game.press(8);
    expect(past(game)).toHaveLength(6);
    game.takeBack();
    expect(past(game)).toHaveLength(4);
    game.takeBack();
    expect(past(game)).toHaveLength(3);
    expect(last().moves).toHaveLength(3);
    expect(last().v).toBe(1);
    expect(rebuild(morris, last())).not.toBeNull();
  });

  test('against the computer goes back to the previous turn of the person and is remembered', async () => {
    const { game, last, reopen } = open({ seats: [human, computer(1)] }, null, slow(10).thinker);
    game.press(5);
    await wait(100);
    game.press(12);
    // The computer is thinking.
    expect(game.getState().thinking).toBe(true);
    game.takeBack();
    expect(game.getState()).toMatchObject({ thinking: false, canAct: true });
    expect(past(game)).toHaveLength(2);
    await wait(1_000);
    expect(past(game)).toHaveLength(2);
    game.takeBack();
    expect(past(game)).toEqual([]);
    expect(game.getState().canTakeBack).toBe(false);
    expect(last()).toMatchObject({ v: 3, takenBack: true, moves: [] });
    expect(reopen(last()).getState().record.takenBack).toBe(true);
    game.press(5);
    await wait(100);
    expect(past(game)).toHaveLength(2);
  });

  test('a person who moves second cannot take back the first move of the computer', async () => {
    const { game } = open({ seats: [computer(1), human] }, null, slow(10).thinker);
    await wait(100);
    expect(past(game)).toHaveLength(1);
    expect(game.getState().canTakeBack).toBe(false);
    game.takeBack();
    expect(past(game)).toHaveLength(1);
  });

  test('puts the clocks back to that moment', async () => {
    const { game, last } = open({});
    game.press(0);
    await wait(10_000);
    game.press(1);
    await wait(30_000);
    game.press(2);
    await wait(5_000);
    game.takeBack();
    expect(left(game).left).toEqual([180_000, 172_000]);
    expect(left(game).running).toBe(0);
    expect(last().clock?.lefts).toEqual([180_000, 172_000]);
    await wait(4_000);
    game.press(3);
    expect(left(game).left).toEqual([178_000, 172_000]);
    game.takeBack();
    game.takeBack();
    game.takeBack();
    // Before the first turn no time passes.
    expect(left(game)).toMatchObject({ left: [180_000, 180_000], running: null });
  });

  test('is not possible while paused, when watching or after the end', async () => {
    const { game } = open({});
    game.press(0);
    game.pause();
    expect(game.getState().canTakeBack).toBe(false);
    game.resume();
    expect(game.getState().canTakeBack).toBe(true);
    game.resign();
    game.takeBack();
    expect(past(game)).toHaveLength(1);
    const { game: watched } = open({ seats: [computer(1), computer(2)] }, null, slow(10).thinker);
    await wait(100);
    expect(watched.getState().canTakeBack).toBe(false);
  });
});

test('saving battery shortens the thinking time, with a clock and without', async () => {
  for (const control of [null, blitz]) {
    const { thinker, asked } = slow(10);
    const from = versioned({
      ...record(morris, { seats: [computer(5), human] }),
      ...(control && { clock: new GameClock(control).save(0) }),
    });
    const game = GameController.open(morris, from, { thinker, save: () => undefined, thrift: () => 0.4 });
    game?.start();
    expect(asked[0]?.scale).toBeCloseTo(0.4);
    game?.stop();
  }
});

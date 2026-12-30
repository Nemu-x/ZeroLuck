import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CLOCK_TOLERANCE_MS, MatchSession } from '../src/index';
import { InMemoryTransport } from '../src/memory';
import { deterministic, playing, race, realAgain, run, seat } from './helpers';
import type { Table } from './helpers';

beforeEach(deterministic);
afterEach(realAgain);

const blitz = { initial: 180, increment: 2 };
const timed = (faults = { latency: 50 }) => playing({ clock: blitz, variant: 'long' }, {}, faults);
type Who = 'host' | 'guest';

/** What both sides think the two players have left right now, in seconds. */
const seconds = (table: Table, who: Who) =>
  (table[who].export().clock?.left ?? []).map((ms) => Math.round(ms / 100) / 10);
const clockOf = (table: Table, who: Who) => {
  const { clock } = table[who].getState();
  if (!clock) throw new Error('no clock');
  return clock;
};

/** Everything both must agree on, whatever happened to the messages. */
function expectAgreement(table: Table) {
  const [a, b] = [table.host.getState(), table.guest.getState()];
  expect([b.status, b.round, b.moves, b.outcome]).toEqual([a.status, a.round, a.moves, a.outcome]);
  expect(b.clock?.lefts).toEqual(a.clock?.lefts);
}

/** The first turn is free, so the guest's clock runs after it. */
async function opened(faults = { latency: 50 }): Promise<Table> {
  const table = await timed(faults);
  await run(30_000);
  expect(table.host.play(1)).toBe(true);
  await run(100);
  return table;
}

async function reload(table: Table, who: Who, json: string, id: string) {
  (who === 'host' ? table.hostLine : table.guestLine).drop();
  const transport = new InMemoryTransport(table.hub, id);
  table[who] = MatchSession.restore({ transport, game: race }, JSON.parse(json));
  if (who === 'host') table.hostLine = transport;
  else table.guestLine = transport;
}

describe('in step', () => {
  test('the guest takes over the clock of the host, and without one there is none', async () => {
    const table = await timed();
    expect(clockOf(table, 'guest')).toMatchObject({ control: blitz, left: [180_000, 180_000], running: null });
    const plain = await playing();
    expect([plain.host.getState().clock, plain.guest.getState().clock]).toEqual([null, null]);
  });

  test('the first turn is free, then each side spends its own time', async () => {
    const table = await opened();
    expect(seconds(table, 'host')[0]).toBe(180);
    await run(10_000);
    table.guest.play(1);
    await run(100);
    // Ten seconds and a little, plus the increment. The way there and back is not charged.
    expect(clockOf(table, 'host').lefts).toEqual([180_000, 171_950]);
    expectAgreement(table);
    expect(clockOf(table, 'host').running).toBe(0);
  });

  test('a turn of several actions earns the increment once', async () => {
    const table = await opened();
    for (const code of [3, 3, 1]) {
      await run(1_000);
      table.guest.play(code);
      await run(50);
    }
    expect(clockOf(table, 'host').lefts.slice(1)).toEqual([178_950, 177_900, 178_850]);
    expectAgreement(table);
  });

  test('an undo brings back the clocks of that moment, a rematch new ones', async () => {
    const table = await opened();
    await run(10_000);
    table.guest.play(1);
    await run(60_000);
    table.guest.requestUndo();
    await run(100);
    table.host.answer(true);
    await run(200);
    expectAgreement(table);
    expect(table.host.getState().moves).toEqual([1]);
    expect(seconds(table, 'host')[0]).toBe(180);
    expect(seconds(table, 'host')[1]).toBeGreaterThan(179);
    table.guest.resign();
    await run(200);
    table.host.offerRematch();
    await run(100);
    table.guest.answer(true);
    await run(200);
    expect(clockOf(table, 'guest')).toMatchObject({ left: [180_000, 180_000], running: null, lefts: [] });
  });
});

describe('time runs out', () => {
  test('and both agree on it', async () => {
    const table = await opened();
    await run(181_000);
    for (const who of ['host', 'guest'] as const) {
      expect(table[who].getState().outcome).toBe('win:0:time');
      expect(clockOf(table, who)).toMatchObject({ left: [180_000, 0], running: null });
    }
    expectAgreement(table);
    expect(table.hub.sent.filter((s) => s.message.t === 'error')).toEqual([]);
  });

  test('in a page whose timers stand still, as soon as a message comes', async () => {
    const table = await seat({ clock: blitz, variant: 'long' }, {}, { latency: 5 });
    await run(200);
    // The browser put the guest's page to the back: its timer never fires again.
    const box = JSON.stringify(table.guest.export());
    await reload(table, 'guest', box, 'G2');
    const timers = vi.spyOn(globalThis, 'setInterval').mockReturnValueOnce(0 as never);
    await table.guest.start();
    expect(timers).toHaveBeenCalledOnce();
    await run(1_500);
    expect(table.guest.getState().status).toBe('playing');
    table.host.play(1);
    await run(190_000);
    expect(table.guest.getState().outcome).toBe('win:0:time');
    expectAgreement(table);
  });

  test('a move at the last moment counts, however late it arrives', async () => {
    const table = await opened({ latency: 50 });
    table.hub.faults = { latency: 3_000 };
    await run(179_000);
    expect(table.guest.play(1)).toBe(true);
    // Here the guest has nothing left, but only the guest's own clock can say so.
    await run(2_500);
    expect(seconds(table, 'host')[1]).toBe(0);
    expect(table.host.getState().outcome).toBe('ongoing');
    await run(7_000);
    expectAgreement(table);
    expect(clockOf(table, 'host').lefts.at(-1)).toBeGreaterThan(2_000);
    expect(clockOf(table, 'host').doubtful).toBe(false);
  });

  test('no move is possible after it, not even before the page has noticed', async () => {
    const table = await opened();
    const left = clockOf(table, 'guest').left[1] - (performance.now() - clockOf(table, 'guest').at);
    const later = performance.now() + left + 1;
    const now = vi.spyOn(performance, 'now').mockReturnValue(later);
    expect(table.guest.play(1)).toBe(false);
    now.mockRestore();
    expect(table.guest.getState().moves).toEqual([1]);
  });

  test('a resignation that crosses it counts', async () => {
    const table = await opened();
    table.hub.faults = { latency: 2_000 };
    await run(179_800);
    while (!table.guest.getState().resigning) await run(50);
    expect(table.host.resign()).toBe(true);
    await run(10_000);
    expect(table.host.getState().outcome).toBe('win:1:resignation');
    expectAgreement(table);
  });

  test('a draw accepted too late does not', async () => {
    const table = await opened();
    table.hub.faults = { latency: 2_000 };
    await run(174_000);
    expect(table.guest.offerDraw()).toBe(true);
    await run(5_000);
    expect(table.host.answer(true)).toBe(true);
    await run(15_000);
    expect(table.host.getState().outcome).toBe('win:0:time');
    expectAgreement(table);
  });

  test('is remembered when the line breaks at that moment', async () => {
    const table = await opened();
    table.hub.tamper = (m) => (m.t === 'flag' ? null : m);
    await run(180_500);
    expect(table.guest.getState().resigning).toBe(true);
    const box = JSON.stringify(table.guest.export());
    table.hub.tamper = null;
    await reload(table, 'guest', box, 'G2');
    await table.guest.start();
    await run(1_500);
    expect(table.guest.getState().outcome).toBe('win:0:time');
    expectAgreement(table);
  });
});

describe('without a connection', () => {
  test('both clocks stand still until the players are back', async () => {
    const table = await opened();
    await run(10_000);
    table.guestLine.drop();
    const before = [seconds(table, 'host'), seconds(table, 'guest')];
    await run(3_600_000);
    expect([seconds(table, 'host'), seconds(table, 'guest')]).toEqual(before);
    expect(clockOf(table, 'host').running).toBeNull();
    await table.guestLine.connect();
    await run(200);
    expect(clockOf(table, 'host').running).toBe(1);
    expect(seconds(table, 'host')[1]).toBeCloseTo(seconds(table, 'guest')[1] as number, 0);
    await run(60_000);
    expect(seconds(table, 'guest')[1]).toBeLessThan(111);
  });

  test('a reload costs what was saved last and no more', async () => {
    const table = await opened();
    let box = '';
    table.guest.subscribe(() => (box = JSON.stringify(table.guest.export())));
    await run(20_000);
    await reload(table, 'guest', box, 'G2');
    await run(60_000);
    await table.guest.start();
    await run(1_500);
    // Something is saved at least with every ping.
    expect(seconds(table, 'guest')[1]).toBeGreaterThan(157);
    expect(seconds(table, 'guest')[1]).toBeLessThan(166);
    expect(seconds(table, 'host')[1]).toBeCloseTo(seconds(table, 'guest')[1] as number, 0);
    expectAgreement(table);
  });

  test('a silent line costs at most the time it takes to be noticed', async () => {
    const table = await opened();
    table.hub.faults = { loss: 1 };
    await run(170_000);
    expect(table.guest.getState().status).toBe('reconnecting');
    expect(seconds(table, 'guest')[1]).toBeGreaterThan(154);
    table.hub.faults = { latency: 5 };
    await run(3_000);
    expectAgreement(table);
    expect(table.guest.getState().status).toBe('playing');
  });

  test('a page that was asleep is not charged for the night', async () => {
    const table = await opened();
    const now = performance.now() + 8 * 3_600_000;
    const asleep = vi.spyOn(performance, 'now').mockReturnValue(now);
    // It wakes up with a press on the board, before any of its timers ran.
    expect(table.guest.play(1)).toBe(false);
    asleep.mockRestore();
    expect(table.guest.getState().outcome).toBe('ongoing');
    expect(seconds(table, 'guest')[1]).toBeGreaterThan(155);
  });

  test('the time of a move lost with the connection arrives later', async () => {
    const table = await opened();
    await run(10_000);
    table.hub.tamper = (m) => (m.t === 'move' ? null : m);
    table.guest.play(3);
    table.guest.play(1);
    table.guestLine.drop();
    table.hub.tamper = null;
    await run(5_000);
    await table.guestLine.connect();
    await run(200);
    expectAgreement(table);
    expect(clockOf(table, 'host').lefts).toEqual([180_000, 169_950, 171_950]);
    expect(clockOf(table, 'host').running).toBe(0);
  });
});

describe('a clock that cannot be right', () => {
  test.each([
    ['more than passed here', 178_000, 178_000, true],
    ['more than anybody can have', 4_000_000, 182_000, true],
    ['a little more, as on a slow line', 144_000 + CLOCK_TOLERANCE_MS - 1_000, 148_000, false],
  ])('%s is shown as told, and the match goes on', async (_, claim, shown, doubtful) => {
    const table = await opened();
    await run(38_000);
    table.hub.tamper = (m, from) => (from === 'G' && m.t === 'move' ? { ...m, left: claim } : m);
    table.guest.play(1);
    table.hub.tamper = null;
    await run(100);
    expect(clockOf(table, 'host')).toMatchObject({ doubtful });
    expect(clockOf(table, 'host').left[1]).toBe(shown);
    expect(table.host.play(2)).toBe(true);
    await run(100);
    table.guest.play(1);
    await run(100);
    expect(clockOf(table, 'host').doubtful).toBe(false);
    expect(table.guest.getState().moves).toEqual(table.host.getState().moves);
    expect(table.host.getState().status).toBe('playing');
  });

  test('a player who never admits it is shown as overdue, and nothing is decided', async () => {
    const table = await opened();
    table.hub.tamper = (m) => (m.t === 'flag' ? null : m);
    await run(182_000);
    expect(clockOf(table, 'host').overdue).toBe(false);
    await run(5_000);
    expect(clockOf(table, 'host').overdue).toBe(true);
    expect(table.host.getState()).toMatchObject({ outcome: 'ongoing', status: 'playing' });
    table.hub.tamper = null;
    await run(1_500);
    expect(table.host.getState().outcome).toBe('win:0:time');
    expect(clockOf(table, 'host').overdue).toBe(false);
  });

  test('nobody can say that the time of the other is up', async () => {
    const table = await opened();
    table.hub.forge('H', 'G', { t: 'flag', round: 0, ply: 1 });
    await run(1_500);
    expect(table.guest.getState()).toMatchObject({ outcome: 'ongoing', status: 'playing' });
  });

  test('a move must tell the time exactly if there is a clock', async () => {
    const table = await opened();
    table.hub.tamper = (m, from) => (from === 'G' && m.t === 'move' ? { ...m, left: null } : m);
    table.guest.play(1);
    await run(20);
    table.hub.tamper = null;
    await run(40);
    expect(table.host.getState().moves).toEqual([1]);
    await run(1_000);
    expectAgreement(table);
    expect(table.host.getState().status).toBe('playing');
  });
});

describe('versions', () => {
  /** A match as version 1 of the protocol saved it. */
  const old = (table: Table, who: Who) => {
    const { clock, timedOut, flagging, peerTimedOut, ...rest } = table[who].export();
    expect([clock, timedOut, flagging, peerTimedOut]).toEqual([null, false, false, false]);
    return JSON.stringify({ ...rest, format: 1 });
  };

  test('a match saved by the previous version goes on without a clock', async () => {
    const table = await playing();
    table.host.play(1);
    await run(50);
    const saved = { host: old(table, 'host'), guest: old(table, 'guest') };
    for (const who of ['host', 'guest'] as const) await reload(table, who, saved[who], `${who}-2`);
    await table.host.start();
    await table.guest.start();
    await run(200);
    expectAgreement(table);
    expect(table.guest.play(2)).toBe(true);
    await run(50);
    expectAgreement(table);
    expect(table.host.getState()).toMatchObject({ moves: [1, 2], clock: null, status: 'playing' });
  });

  test('a player still on the previous version is told apart, and the match waits', async () => {
    const table = await playing();
    table.host.play(1);
    await run(50);
    table.guestLine.drop();
    table.hub.tamper = (m, from) => (from === 'G' ? { ...m, v: 1 } : m);
    await table.guestLine.connect();
    await run(2_000);
    expect(table.host.getState()).toMatchObject({
      status: 'reconnecting',
      reason: { code: 'protocol-version' },
      moves: [1],
    });
    // The other page is loaded again and now runs this version too.
    table.guestLine.drop();
    table.hub.tamper = null;
    await table.guestLine.connect();
    await run(2_000);
    expectAgreement(table);
    expect(table.host.getState()).toMatchObject({ status: 'playing', reason: null });
  });

  test('damaged clocks in a saved match are refused', async () => {
    const table = await opened();
    const saved = table.guest.export();
    const transport = new InMemoryTransport(table.hub, 'X');
    const { clock } = saved;
    if (!clock) throw new Error('no clock');
    for (const bad of [
      { ...clock, lefts: [] },
      { ...clock, left: [1] },
      { ...clock, control: { initial: 1, increment: 0 } },
    ]) {
      expect(() => MatchSession.restore({ transport, game: race }, { ...saved, clock: bad })).toThrow();
    }
  });
});

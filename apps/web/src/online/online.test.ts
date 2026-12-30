import { createTranslate } from '@zeroluck/localization';
import { InMemoryHub } from '@zeroluck/network/memory';
import { type GameRecord, parseRecord, type TimeControl } from '@zeroluck/storage';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import type { Game } from '../play/definition';
import { waysOf } from '../play/hand';
import { rebuild } from '../play/timeline';
import { GAMES } from '../games';
import { closeAll, Device, settled } from '../test/device';
import { allGames, dice, record, startEngine } from '../test/engine';
import { problemOf } from './problems';

let games: Map<string, Game>;
let morris: Game;
beforeAll(async () => {
  await startEngine();
  games = await allGames();
  morris = games.get('morris') as Game;
});
afterEach(closeAll);

async function pair(game = morris, clock: TimeControl | null = null): Promise<[Device, Device]> {
  const hub = new InMemoryHub();
  const host = new Device(game, hub, 'H', { variant: game.variants[0], side: 0, clock });
  const guest = new Device(game, hub, 'G');
  await host.enter();
  await guest.enter();
  await settled(host, guest);
  return [host, guest];
}

test('only the player to move can act, and both see the move', async () => {
  const [host, guest] = await pair();
  expect(host.table.record.seats).toEqual([{ kind: 'human' }, { kind: 'remote' }]);
  expect(guest.table.record.seats).toEqual([{ kind: 'remote' }, { kind: 'human' }]);
  expect([host.table.canAct, guest.table.canAct]).toEqual([true, false]);
  guest.game.press(5);
  expect(guest.table.plies).toHaveLength(0);
  host.game.press(0);
  await settled(host, guest);
  expect(guest.table.plies.map((p) => p.notation)).toEqual(['a7']);
  expect(guest.events).toEqual(['place']);
  guest.game.press(0);
  expect(guest.table.hand.notice).toBe('occupied');
});

test('a reload in the middle goes on with the same record', async () => {
  const [host, guest] = await pair();
  host.game.press(0);
  await settled(host, guest);
  const { id } = guest.table.record;
  guest.crash();
  await vi.waitFor(() => expect(host.match.status).toBe('reconnecting'));
  expect(host.table.canAct).toBe(false);
  await guest.enter();
  await settled(host, guest);
  expect(guest.table.record.id).toBe(id);
  guest.game.press(5);
  await settled(host, guest);
  expect(host.table.plies).toHaveLength(2);
});

test('an undo rewinds the board on both sides without a sound', async () => {
  const [host, guest] = await pair();
  host.game.press(0);
  await settled(host, guest);
  expect(host.game.requestUndo()).toBe(true);
  await vi.waitFor(() => expect(guest.match.offer?.kind).toBe('undo'));
  guest.game.answer(true);
  await vi.waitFor(() => expect(guest.table.plies).toHaveLength(0));
  await settled(host, guest);
  expect(host.table.positions).toHaveLength(1);
  expect(host.table.canAct).toBe(true);
  expect(guest.events).toEqual(['place']);
  expect(guest.room?.game?.moves).toEqual([]);
});

test('each finished round is archived once and a rematch swaps sides', async () => {
  const [host, guest] = await pair();
  host.game.press(0);
  await settled(host, guest);
  guest.game.resign();
  await vi.waitFor(() => expect([host.archived.length, guest.archived.length]).toEqual([1, 1]));
  expect(host.archived[0]).toMatchObject({ moves: [0], result: { winner: 0, reason: 'resign' } });
  expect(host.events.at(-1)).toBe('won');
  expect(guest.events.at(-1)).toBe('lost');
  for (const { archived } of [host, guest]) expect(rebuild(morris, archived[0] as GameRecord)).not.toBeNull();

  guest.crash();
  await guest.enter();
  await settled(host, guest);
  expect(guest.archived).toHaveLength(1);

  host.game.rematch();
  await vi.waitFor(() => expect(guest.match.offer?.kind).toBe('rematch'));
  guest.game.rematch();
  await vi.waitFor(() => expect([host.match.round, guest.match.round]).toEqual([1, 1]));
  expect(host.table.record.seats[1]).toEqual({ kind: 'human' });
  expect(host.table.record.id).not.toBe(host.archived[0]?.id);
  expect(host.table.record.result).toBeNull();
  expect(guest.table.canAct).toBe(true);
});

test('an online game with clocks keeps them in both records, over a reload and a rematch', async () => {
  const control = { initial: 300, increment: 3 };
  const [host, guest] = await pair(morris, control);
  expect(guest.table.clock).toMatchObject({ control, left: [300_000, 300_000], running: null });
  host.game.press(0);
  await settled(host, guest);
  expect(guest.table.clock?.running).toBe(1);
  guest.crash();
  await guest.enter();
  await settled(host, guest);
  guest.game.press(5);
  await settled(host, guest);
  expect(host.table.clock?.lefts[1]).toBeGreaterThan(295_000);
  guest.game.resign();
  await vi.waitFor(() => expect([host.archived.length, guest.archived.length]).toEqual([1, 1]));
  const [mine, theirs] = [host.archived[0] as GameRecord, guest.archived[0] as GameRecord];
  expect(mine).toMatchObject({ v: 2, clock: { control } });
  expect(theirs.clock?.lefts).toEqual(mine.clock?.lefts);
  for (const saved of [mine, theirs]) {
    expect(parseRecord(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(rebuild(morris, saved)).not.toBeNull();
  }
  host.game.rematch();
  await vi.waitFor(() => expect(guest.match.offer?.kind).toBe('rematch'));
  guest.game.rematch();
  await vi.waitFor(() => expect([host.match.round, guest.match.round]).toEqual([1, 1]));
  expect(host.table.record.clock).toEqual({ control, lefts: [], left: [300_000, 300_000] });
});

test('an agreed draw is archived as one', async () => {
  const [host, guest] = await pair();
  host.game.offerDraw();
  await vi.waitFor(() => expect(guest.match.offer?.kind).toBe('draw'));
  guest.game.answer(true);
  await vi.waitFor(() => expect(host.archived[0]?.result).toEqual({ winner: null, reason: 'agreement' }));
  expect(rebuild(morris, host.archived[0] as GameRecord)).not.toBeNull();
});

test('records and archives never hold a secret', async () => {
  const [host, guest] = await pair();
  host.game.resign();
  await vi.waitFor(() => expect(guest.archived).toHaveLength(1));
  const { playerSecret, seed } = guest.room?.session as { playerSecret: string; seed: string };
  expect(playerSecret).toMatch(/.{40}/);
  const text = JSON.stringify(guest.archived);
  for (const secret of [playerSecret, seed, 'secret']) expect(text).not.toContain(secret);
});

test('a third player is refused and keeps nothing', async () => {
  const [host] = await pair();
  const third = new Device(morris, host.hub, 'T');
  await third.enter();
  await vi.waitFor(() => expect(third.match.reason?.code).toBe('seat-taken'), 5_000);
  expect(third.room).toBeNull();
  expect(problemOf(createTranslate('en'), third.match)).toMatchObject({ name: 'full', final: true });
  expect(host.match.status).toBe('playing');
});

test('a dead signaling service can be tried again', async () => {
  const host = new Device(morris, new InMemoryHub(), 'H', { variant: 'standard', side: 0 });
  await host.enter();
  host.line.setStatus('failed', 'signaling-unavailable');
  expect(problemOf(createTranslate('en'), host.match)).toMatchObject({ name: 'signaling', final: false });
  await Promise.all([host.game.retry(), host.game.retry()]);
  expect(host.match.status).toBe('waiting');
  expect(problemOf(createTranslate('en'), host.match)).toBeNull();
});

test('online records are only kept when they are over', () => {
  const played = record(morris, { seats: [{ kind: 'human' }, { kind: 'remote' }], moves: [0] });
  const draw = { winner: null, reason: 'agreement' } as const;
  expect(rebuild(morris, played)).toBeNull();
  expect(rebuild(morris, { ...played, result: draw })).not.toBeNull();
  expect(rebuild(morris, { ...played, result: { ...draw, reason: 'pieces' } })).toBeNull();
  expect(rebuild(morris, { ...played, seats: [{ kind: 'human' }, { kind: 'human' }], result: draw })).toBeNull();
});

describe.each(GAMES.map((card) => card.id))('%s', (id) => {
  test('is played online to its end, with a reload on the way', async () => {
    const game = games.get(id) as Game;
    const [host, guest] = await pair(game);
    const roll = dice(5);
    for (let ply = 0; host.table.record.result === null && ply < 60; ply++) {
      if (ply === 7) {
        guest.crash();
        await guest.enter();
        await settled(host, guest);
      }
      const mover = host.table.canAct ? host : guest;
      const current = mover.table.positions.at(-1) as (typeof mover.table.positions)[number];
      const { code, move } = current.options[roll(current.options.length)] as (typeof current.options)[number];
      const path = (waysOf(game.presses(move, current))[0] ?? []).slice(mover.table.hand.picked.length);
      if (path.length === 0) mover.game.act(code);
      for (const point of path) mover.game.press(point);
      await settled(host, guest);
      expect(mover.table.plies.at(-1)?.code).toBe(code);
    }
    if (!host.table.record.result) guest.game.resign();
    await vi.waitFor(() => expect([host.archived.length, guest.archived.length]).toEqual([1, 1]));
    const saved = host.archived[0] as GameRecord;
    expect(saved).toMatchObject({ game: id, rules: game.ruleset });
    expect(rebuild(game, saved)).not.toBeNull();
  }, 20_000);
});

test('players with different rules or games are told so before anything starts', async () => {
  const newer: Game = { ...morris, ruleset: '2.0' };
  for (const [other, code] of [
    [newer, 'ruleset-version'],
    [games.get('gomoku') as Game, 'game-mismatch'],
  ] as const) {
    const hub = new InMemoryHub();
    const host = new Device(other, hub, 'H', { variant: other.variants[0], side: 0 });
    const guest = new Device(morris, hub, 'G');
    await host.enter();
    await guest.enter();
    await vi.waitFor(() => expect(guest.match.status).toBe('version-mismatch'), 5_000);
    expect(guest.match.reason?.code).toBe(code);
    expect(problemOf(createTranslate('en'), guest.match)).toMatchObject({
      name: 'version',
      title: 'Your versions differ',
      final: true,
    });
    expect(guest.game.getState().table).toBeNull();
  }
});

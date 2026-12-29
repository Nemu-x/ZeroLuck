import { readFile } from 'node:fs/promises';
import { initEngine } from '@zeroluck/engine';
import { createTranslate } from '@zeroluck/localization';
import type { MatchState } from '@zeroluck/network';
import { InMemoryHub, InMemoryTransport } from '@zeroluck/network/memory';
import type { GameRecord, Room } from '@zeroluck/storage';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { rebuild } from '../morris/timeline';
import { OnlineGame } from './game';
import { problemOf } from './problems';

beforeAll(async () => {
  const wasm = new URL('../../../../packages/engine/pkg/wasm_engine_bg.wasm', import.meta.url);
  await initEngine({ module_or_path: await readFile(wasm) });
});

const open = new Set<OnlineGame>();
afterEach(async () => {
  await Promise.all([...open].map((game) => game.stop()));
  open.clear();
});

let ids = 0;
/** One device: what it saved, what it archived and what it heard. */
class Device {
  room: Room | null;
  readonly archived: GameRecord[] = [];
  readonly events: string[] = [];
  game!: OnlineGame;
  line!: InMemoryTransport;

  constructor(
    readonly hub: InMemoryHub,
    readonly name: string,
    readonly hosting: Room['hosting'] = null,
  ) {
    this.room = null;
  }

  async enter(): Promise<void> {
    const blank: Room = {
      v: 1,
      roomId: 'r',
      secret: 's',
      hosting: this.hosting,
      session: null,
      game: null,
      round: 0,
      archived: false,
      updatedAt: 0,
    };
    this.line = new InMemoryTransport(this.hub, `${this.name}${++ids}`);
    // Through JSON, as the browser would keep it.
    const room = JSON.parse(JSON.stringify(this.room ?? blank)) as Room;
    this.game = OnlineGame.open(room, this.line, {
      rooms: { save: (saved) => (this.room = saved), remove: () => (this.room = null) },
      archive: async (record) => void this.archived.push(record),
      newId: () => `id${++ids}`,
      onEvent: (event) => this.events.push(event),
    });
    open.add(this.game);
    await this.game.start();
  }

  /** The page is gone without a goodbye. */
  crash(): void {
    this.line.drop();
    open.delete(this.game);
    void this.game.stop();
  }

  get match(): MatchState {
    return this.game.getState().match;
  }
  get table() {
    const { table } = this.game.getState();
    if (!table) throw new Error('not paired');
    return table;
  }
}

const settled = (...devices: Device[]) =>
  vi.waitFor(() => {
    for (const { match } of devices) expect(match.status).toBe('playing');
    expect(new Set(devices.map((d) => d.match.moves.join())).size).toBe(1);
  }, 5_000);

async function pair(): Promise<[Device, Device]> {
  const hub = new InMemoryHub();
  const host = new Device(hub, 'H', { variant: 'standard', side: 0 });
  const guest = new Device(hub, 'G');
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
  expect(guest.table.notice).toBe('occupied');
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
  for (const { archived } of [host, guest]) expect(rebuild(archived[0] as GameRecord)).not.toBeNull();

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

test('an agreed draw is archived as one', async () => {
  const [host, guest] = await pair();
  host.game.offerDraw();
  await vi.waitFor(() => expect(guest.match.offer?.kind).toBe('draw'));
  guest.game.answer(true);
  await vi.waitFor(() => expect(host.archived[0]?.result).toEqual({ winner: null, reason: 'agreement' }));
  expect(rebuild(host.archived[0] as GameRecord)).not.toBeNull();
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
  const third = new Device(host.hub, 'T');
  await third.enter();
  await vi.waitFor(() => expect(third.match.reason?.code).toBe('seat-taken'), 5_000);
  expect(third.room).toBeNull();
  expect(problemOf(createTranslate('en'), third.match)).toMatchObject({ name: 'full', final: true });
  expect(host.match.status).toBe('playing');
});

test('a dead signaling service can be tried again', async () => {
  const host = new Device(new InMemoryHub(), 'H', { variant: 'standard', side: 0 });
  await host.enter();
  host.line.setStatus('failed', 'signaling-unavailable');
  expect(problemOf(createTranslate('en'), host.match)).toMatchObject({ name: 'signaling', final: false });
  await Promise.all([host.game.retry(), host.game.retry()]);
  expect(host.match.status).toBe('waiting');
  expect(problemOf(createTranslate('en'), host.match)).toBeNull();
});

test('online records are only kept when they are over', () => {
  const record: GameRecord = {
    v: 1,
    id: 'x',
    game: 'morris',
    rules: '1.0',
    variant: 'standard',
    seats: [{ kind: 'human' }, { kind: 'remote' }],
    moves: [0],
    result: null,
    startedAt: 0,
    updatedAt: 0,
  };
  const draw = { winner: null, reason: 'agreement' } as const;
  expect(rebuild(record)).toBeNull();
  expect(rebuild({ ...record, result: draw })).not.toBeNull();
  expect(rebuild({ ...record, result: { ...draw, reason: 'pieces' } })).toBeNull();
  expect(rebuild({ ...record, seats: [{ kind: 'human' }, { kind: 'human' }], result: draw })).toBeNull();
});

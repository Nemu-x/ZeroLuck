import { readFile } from 'node:fs/promises';
import { aiLevels, Engine } from '@zeroluck/engine';
import { InMemoryHub } from '@zeroluck/network/memory';
import { computeStats, type GameRecord, parseRecord, type Room, RoomStore, sum, type Tally } from '@zeroluck/storage';
import { afterEach, beforeAll, expect, test } from 'vitest';
import morris from '../games/morris';
import { loadGame } from '../games';
import { rebuild, turnsOf } from '../play/timeline';
import { closeAll, Device, settled } from './device';
import { startEngine } from './engine';

/** Written by version 0.1, when Nine Men's Morris was the only game. Never regenerate this file. */
interface Saved {
  readonly export: { readonly games: readonly GameRecord[] };
  readonly expected: Record<string, { hash: string; outcome: string; turns: string[] }>;
  readonly stats: { levels: Tally[]; online: Tally; shared: number };
  readonly rooms: readonly Record<string, string>[];
  readonly levels: string[];
  readonly ai: readonly { moves: number[]; view: number[]; beginner: number; casual: number; deep: number }[];
}
let saved: Saved;
beforeAll(async () => {
  await startEngine();
  saved = JSON.parse(await readFile(new URL('../../fixtures/v0.1.json', import.meta.url), 'utf8')) as Saved;
});
afterEach(closeAll);

test('saved games open with the same moves, notation and result', () => {
  expect(saved.export.games).toHaveLength(7);
  for (const row of saved.export.games) {
    const record = parseRecord(row);
    expect(record).toEqual(row);
    const online = row.seats.some((seat) => seat.kind === 'remote');
    const timeline = rebuild(morris, row);
    expect(timeline, row.id).not.toBeNull();
    const { hash, outcome, turns } = saved.expected[row.id] as Saved['expected'][string];
    const engine = new Engine('morris', row.variant);
    for (const code of row.moves) engine.apply(code);
    expect([engine.stateHash(), engine.outcome]).toEqual([hash, outcome]);
    expect(turnsOf(morris, timeline?.plies ?? []).map((turn) => turn.text)).toEqual(turns);
    expect(online || row.result || timeline?.current.result === null).toBeTruthy();
  }
});

test('statistics count the same', () => {
  const { levels, online, shared } = computeStats(saved.export.games);
  expect({ levels: levels.map(sum), online: sum(online), shared }).toEqual(saved.stats);
});

/** The part of `localStorage` a room store uses. */
class Disk implements Storage {
  readonly #items: Map<string, string>;
  constructor(items: Record<string, string>) {
    this.#items = new Map(Object.entries(items));
  }
  get length() {
    return this.#items.size;
  }
  key = (i: number) => [...this.#items.keys()][i] ?? null;
  getItem = (key: string) => this.#items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.#items.set(key, value);
  removeItem = (key: string) => void this.#items.delete(key);
  clear = () => this.#items.clear();
}

test('a running online match goes on after the update', async () => {
  const [host, guest] = saved.rooms.map((items) => {
    const times = Object.values(items).map((text) => (JSON.parse(text) as Room).updatedAt);
    return new RoomStore(new Disk(items), Math.max(...times));
  });
  const id = 'A'.repeat(22);
  const rooms = [host?.get(id), guest?.get(id)];
  const hub = new InMemoryHub();
  const devices = rooms.map((room, i) => {
    if (!room) throw new Error('the match is gone');
    expect(room.gameId).toBe('morris');
    const device = new Device(morris, hub, `D${i}`);
    device.room = room;
    return device;
  }) as [Device, Device];
  for (const device of devices) await device.enter();
  await settled(...devices);
  const [a, b] = devices;
  const before = a.table.plies.length;
  expect(before).toBeGreaterThan(20);
  expect(a.table.record.id).toBe(rooms[0]?.game?.id);
  const mover = a.table.canAct ? a : b;
  mover.game.act(mover.table.positions.at(-1)?.options[0]?.code as number);
  await settled(a, b);
  expect(b.table.plies).toHaveLength(before + 1);

  // An invitation nobody has answered yet is still open as well.
  const waiting = host?.get('C'.repeat(22));
  expect(waiting).toMatchObject({ gameId: 'morris', game: null, hosting: { variant: 'no-flying' } });
  const third = new Device(morris, new InMemoryHub(), 'W');
  third.room = waiting ?? null;
  await third.enter();
  expect(third.match).toMatchObject({ role: 'host', status: 'waiting', variant: 'no-flying' });
});

test('the computer sees and plays the same', () => {
  expect(aiLevels()).toEqual(saved.levels);
  for (const { moves, view, beginner, casual, deep } of saved.ai) {
    const engine = new Engine('morris', 'standard');
    for (const code of moves) engine.apply(code);
    expect([...engine.view()]).toEqual(view);
    const fresh = () => Engine.fromBytes('morris', engine.serialize());
    expect(fresh().searchLevel('beginner', 4).best).toBe(beginner);
    expect(fresh().searchLevel('casual', 4).best).toBe(casual);
    expect(fresh().search(6, 100_000, 60_000).best).toBe(deep);
  }
}, 60_000);

/** Written by the first version with clocks. Never regenerate this file either. */
interface Timed {
  readonly export: { readonly games: readonly GameRecord[] };
  readonly expected: Record<string, { hash: string; outcome: string }>;
  readonly stats: Saved['stats'];
  readonly rooms: readonly Room[];
}
const timed = async () =>
  JSON.parse(await readFile(new URL('../../fixtures/v0.1-clocks.json', import.meta.url), 'utf8')) as Timed;

test('games saved with a clock or an opening open unchanged and count the same', async () => {
  const { export: file, expected, stats } = await timed();
  expect(file.games.map((game) => game.id)).toHaveLength(5);
  for (const row of file.games) {
    expect(parseRecord(row)).toEqual(row);
    expect(rebuild(await loadGame(row.game), row), row.id).not.toBeNull();
    const engine = new Engine(row.game, row.variant);
    for (const code of row.moves) engine.apply(code);
    expect({ hash: engine.stateHash(), outcome: engine.outcome }).toEqual(expected[row.id]);
  }
  const { levels, online, shared } = computeStats(file.games);
  expect({ levels: levels.map(sum), online: sum(online), shared }).toEqual(stats);
});

test('a running online match with clocks goes on with the time that was left', async () => {
  const { rooms } = await timed();
  const hub = new InMemoryHub();
  const devices = rooms.map((room, i) => {
    const device = new Device(morris, hub, `T${i}`);
    device.room = room;
    return device;
  }) as [Device, Device];
  for (const device of devices) await device.enter();
  await settled(...devices);
  for (const [i, { table }] of devices.entries()) {
    const before = rooms[i]?.game?.clock;
    expect(table.clock?.lefts).toEqual(before?.lefts);
    expect(table.clock?.control).toEqual({ initial: 900, increment: 10 });
    expect(table.clock?.running).not.toBeNull();
    for (const side of [0, 1] as const) expect(table.clock?.left[side]).toBeLessThanOrEqual(before?.left[side] ?? 0);
  }
});

/** Written by the first version with analyses and moves taken back. Never regenerate it. */
test('games saved with an analysis or a move taken back open unchanged', async () => {
  const text = await readFile(new URL('../../fixtures/v0.1-analysis.json', import.meta.url), 'utf8');
  const { games } = (JSON.parse(text) as { export: { games: GameRecord[] } }).export;
  expect(games.map((game) => game.v)).toEqual([1, 3, 2]);
  for (const row of games) {
    expect(parseRecord(row)).toEqual(row);
    expect(rebuild(await loadGame(row.game), row), row.id).not.toBeNull();
  }
  // Two games against the computer, of which one does not count.
  const { levels, shared } = computeStats(games);
  expect(sum(levels.flat())).toEqual({ won: 0, lost: 1, drawn: 0 });
  expect(shared).toBe(1);
});

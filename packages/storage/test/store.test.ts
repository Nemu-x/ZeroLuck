import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { expect, test, vi } from 'vitest';
import { computeStats, gamesIn, type GameRecord, GameStore, ImportError, parseRecord, sum } from '../src/index';

const game = (id: string, over: Partial<GameRecord> = {}): GameRecord => ({
  v: 1,
  id,
  game: 'morris',
  rules: '1.0',
  variant: 'standard',
  seats: [{ kind: 'human' }, { kind: 'computer', level: 2 }],
  moves: [0, 1],
  result: null,
  startedAt: 1,
  updatedAt: 1,
  ...over,
});

let count = 0;
const fresh = () => `test-${++count}`;

test('saves survive a new session, newest first', async () => {
  const name = fresh();
  const store = new GameStore(name);
  await store.save(game('a'));
  await store.save(game('b', { updatedAt: 5 }));
  const later = new GameStore(name);
  expect(await later.load('a')).toEqual(game('a'));
  expect((await later.library()).games.map((g) => g.id)).toEqual(['b', 'a']);
});

test('damaged rows are counted, skipped and removable', async () => {
  const name = fresh();
  const store = new GameStore(name);
  await store.save(game('good'));
  const raw = await new Dexie(name).open();
  await raw.table('games').bulkPut([{ id: 'x', moves: 'nope' }, { ...game('y'), v: 99 }]);
  raw.close();
  expect(await store.library()).toMatchObject({ damaged: 2, games: [{ id: 'good' }] });
  expect(await store.load('x')).toBeNull();
  await store.removeDamaged();
  expect(await store.library()).toMatchObject({ damaged: 0, games: [{ id: 'good' }] });
});

test('export and import round-trip, keep newer copies and reject bad games', async () => {
  const from = new GameStore(fresh());
  await from.save(game('a', { updatedAt: 10 }));
  await from.save(game('b'));
  await from.save(game('illegal', { moves: [0, 0] }));
  const text = await from.export();

  const to = new GameStore(fresh());
  await to.save(game('a', { updatedAt: 20 }));
  const report = await to.import(text, (r) => r.id !== 'illegal');
  expect(report).toEqual({ added: 1, unchanged: 1, rejected: 1 });
  expect((await to.load('a'))?.updatedAt).toBe(20);
  expect(await to.load('illegal')).toBeNull();
});

test('import refuses foreign files', async () => {
  const store = new GameStore(fresh());
  const bad = ['', '{}', 'null', '[]', '{"format":"zeroluck-games","version":2,"games":[]}'];
  for (const text of bad) {
    await expect(store.import(text, () => true)).rejects.toBeInstanceOf(ImportError);
  }
});

test('works from memory when the database cannot be opened', async () => {
  const store = new GameStore(fresh());
  vi.spyOn(Dexie.prototype, 'open').mockImplementation(() => {
    throw new Error('denied');
  });
  await store.save(game('a'));
  expect(await store.load('a')).toEqual(game('a'));
  expect(await store.library()).toMatchObject({ persistent: false, games: [{ id: 'a' }] });
  vi.restoreAllMocks();
});

test('watch reports changes until stopped', async () => {
  const store = new GameStore(fresh());
  const seen = vi.fn();
  const stop = store.watch(seen);
  await store.save(game('a'));
  await vi.waitFor(() => expect(seen.mock.lastCall?.[0].games).toHaveLength(1));
  await store.clear();
  await vi.waitFor(() => expect(seen.mock.lastCall?.[0].games).toHaveLength(0));
  stop();
});

test('rejects malformed records', () => {
  expect(parseRecord(game('ok'))).toEqual(game('ok'));
  const online = game('online', { seats: [{ kind: 'remote' }, { kind: 'human' }] });
  expect(parseRecord(online)).toEqual(online);
  const other = game('other', { game: 'some-later-game', rules: '2.1', variant: 'any' });
  expect(parseRecord(other)).toEqual(other);
  const bad = [
    { id: '../x' },
    { moves: [-1] },
    { moves: [1.5] },
    { seats: [{ kind: 'human' }] },
    { seats: [{ kind: 'human' }, { kind: 'computer', level: 9 }] },
    { result: { winner: 2, reason: 'pieces' } },
    { result: { winner: 0, reason: '<b>' } },
    { seats: [{ kind: 'remote' }, { kind: 'remote' }] },
    { seats: [{ kind: 'computer', level: 1 }, { kind: 'remote' }] },
    { updatedAt: Number.NaN },
    { variant: 'House rules' },
    { game: 7 },
    { game: '../x' },
    { rules: '' },
  ];
  for (const over of bad) expect(parseRecord({ ...game('x'), ...over })).toBeNull();
});

test('statistics count each level from the human side', () => {
  const asSecond: GameRecord['seats'] = [{ kind: 'computer', level: 5 }, { kind: 'human' }];
  const stats = computeStats([
    game('unfinished'),
    game('won', { result: { winner: 0, reason: 'pieces' } }),
    game('lost', { result: { winner: 0, reason: 'blocked' }, seats: asSecond }),
    game('drawn', { result: { winner: null, reason: 'quiet' }, seats: asSecond }),
    game('online', { result: { winner: 0, reason: 'resign' }, seats: [{ kind: 'remote' }, { kind: 'human' }] }),
    game('two', { result: { winner: 1, reason: 'resign' }, seats: [{ kind: 'human' }, { kind: 'human' }] }),
  ]);
  const none = { won: 0, lost: 0, drawn: 0 };
  expect(stats.levels[1]).toEqual([{ won: 1, lost: 0, drawn: 0 }, none]);
  expect(stats.levels[4]).toEqual([none, { won: 0, lost: 1, drawn: 1 }]);
  expect(stats.online).toEqual([none, { won: 0, lost: 1, drawn: 0 }]);
  expect(stats.shared).toBe(1);
  expect(gamesIn(sum(stats.levels.flat()))).toBe(3);
});

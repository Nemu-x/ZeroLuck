import { expect, test, vi } from 'vitest';
import { type GameRecord, type Room, RoomStore } from '../src/index';

class FakeDisk {
  readonly map = new Map<string, string>();
  full = false;
  get length() {
    return this.map.size;
  }
  key = (i: number) => [...this.map.keys()][i] ?? null;
  getItem = (key: string) => this.map.get(key) ?? null;
  removeItem = (key: string) => void this.map.delete(key);
  setItem(key: string, value: string) {
    if (this.full) throw new Error('quota');
    this.map.set(key, value);
  }
  clear = () => this.map.clear();
}
const DAY = 86_400_000;

const game: GameRecord = {
  v: 1,
  id: 'g',
  game: 'morris',
  rules: '1.0',
  variant: 'standard',
  seats: [{ kind: 'human' }, { kind: 'remote' }],
  moves: [0],
  result: null,
  startedAt: 1,
  updatedAt: 1,
};
const room = (roomId: string, over: Partial<Room> = {}): Room => ({
  v: 1,
  roomId,
  secret: 's',
  gameId: 'morris',
  hosting: null,
  session: { seed: 'x' },
  game,
  round: 0,
  archived: false,
  updatedAt: 0,
  ...over,
});

test('rooms come back after a reload, newest first', () => {
  const disk = new FakeDisk();
  const rooms = new RoomStore(disk, 0);
  rooms.save(room('a'));
  rooms.save(room('b', { updatedAt: 5 }));
  const later = new RoomStore(disk, 0);
  expect(later.get('a')).toEqual(room('a'));
  expect(later.list().map((r) => r.roomId)).toEqual(['b', 'a']);
  expect(later.list()).toBe(later.list());
});

test('forgets old, finished and unreadable rooms but nothing else', () => {
  const disk = new FakeDisk();
  const rooms = new RoomStore(disk, 0);
  const over = { ...game, result: { winner: 0, reason: 'resign' } } as const;
  rooms.save(room('running'));
  rooms.save(room('finished', { game: over }));
  rooms.save(room('unanswered', { game: null }));
  disk.setItem('zeroluck.room.broken', '{');
  disk.setItem('zeroluck.settings', '{}');
  expect(new RoomStore(disk, 2 * DAY).list().map((r) => r.roomId)).toEqual(['running']);
  expect([...disk.map.keys()]).toEqual(['zeroluck.room.running', 'zeroluck.settings']);
  expect(new RoomStore(disk, 31 * DAY).list()).toEqual([]);
});

test.each(['no storage', 'full storage'])('works from memory with %s', (kind) => {
  const disk = new FakeDisk();
  disk.full = true;
  const rooms = new RoomStore(kind === 'no storage' ? null : disk, 0);
  rooms.save(room('a'));
  expect(rooms.get('a')).toEqual(room('a'));
  expect(rooms.list()).toHaveLength(1);
  rooms.clear();
  expect(rooms.list()).toEqual([]);
});

test('tells subscribers about changes', () => {
  const rooms = new RoomStore(new FakeDisk(), 0);
  const seen = vi.fn();
  const stop = rooms.subscribe(seen);
  rooms.save(room('a'));
  rooms.remove('a');
  stop();
  rooms.save(room('b'));
  expect(seen).toHaveBeenCalledTimes(2);
});

test('a room saved before there were several games holds Morris', () => {
  const disk = new FakeDisk();
  disk.setItem('zeroluck.room.a', JSON.stringify({ ...room('a', { game: null }), gameId: undefined }));
  expect(new RoomStore(disk, 0).get('a')?.gameId).toBe('morris');
});

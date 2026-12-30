import type { TimeControl } from '@zeroluck/clock';
import { type GameRecord, parseRecord } from './record';

/**
 * An online match this device takes part in. It holds the key of the room and the
 * secret that proves who the player is, so it stays out of exports and records.
 */
export interface Room {
  readonly v: 1;
  readonly roomId: string;
  readonly secret: string;
  /** The game played here. Rooms saved before there was a choice hold Morris. */
  readonly gameId: string;
  /** What the host offered. Null for a guest. */
  readonly hosting: {
    readonly variant: GameRecord['variant'];
    readonly side: 0 | 1 | 'random';
    /** Absent without a clock. */
    readonly clock?: TimeControl | null;
  } | null;
  /** The exported match session, opaque here. Null before the first connection. */
  readonly session: unknown;
  /** The current round, once both players are there. */
  readonly game: GameRecord | null;
  readonly round: number;
  /** The finished round is in the game history. */
  readonly archived: boolean;
  readonly updatedAt: number;
}

const PREFIX = 'zeroluck.room.';
const DAY = 24 * 60 * 60 * 1000;

function parseRoom(text: string | null): Room | null {
  try {
    const room = JSON.parse(text ?? 'null') as Room | null;
    if (room?.v !== 1 || typeof room.roomId !== 'string' || typeof room.secret !== 'string') return null;
    if (!Number.isFinite(room.updatedAt) || !Number.isInteger(room.round)) return null;
    const game = room.game && parseRecord(room.game);
    if (room.game && !game) return null;
    const gameId = typeof room.gameId === 'string' ? room.gameId : (game?.game ?? 'morris');
    return { ...room, gameId, game };
  } catch {
    return null;
  }
}

/**
 * Uses `localStorage` because a match must be saved before its next message leaves,
 * and only a synchronous write can promise that.
 */
export class RoomStore {
  readonly #disk: Storage | null;
  /** Rooms the browser refused to store. They last until the page closes. */
  readonly #memory = new Map<string, Room>();
  readonly #listeners = new Set<() => void>();
  #list: readonly Room[] | null = null;

  constructor(disk: Storage | null, now = Date.now()) {
    this.#disk = disk;
    for (const key of this.#keys()) if (!parseRoom(disk?.getItem(key) ?? null)) disk?.removeItem(key);
    for (const { roomId, game, updatedAt } of this.list()) {
      if (now - updatedAt > (game && !game.result ? 30 : 1) * DAY) this.remove(roomId);
    }
  }

  get(roomId: string): Room | null {
    return this.#memory.get(roomId) ?? parseRoom(this.#disk?.getItem(PREFIX + roomId) ?? null);
  }

  save(room: Room): void {
    try {
      if (!this.#disk) throw new Error('no storage');
      this.#disk.setItem(PREFIX + room.roomId, JSON.stringify(room));
      this.#memory.delete(room.roomId);
    } catch {
      this.#memory.set(room.roomId, room);
    }
    this.#changed();
  }

  remove(roomId: string): void {
    this.#memory.delete(roomId);
    this.#disk?.removeItem(PREFIX + roomId);
    this.#changed();
  }

  clear(): void {
    this.#memory.clear();
    for (const key of this.#keys()) this.#disk?.removeItem(key);
    this.#changed();
  }

  /** Newest first. The same array until something changes. */
  readonly list = (): readonly Room[] => {
    this.#list ??= [
      ...this.#memory.values(),
      ...this.#keys()
        .filter((key) => !this.#memory.has(key.slice(PREFIX.length)))
        .flatMap((key) => parseRoom(this.#disk?.getItem(key) ?? null) ?? []),
    ].sort((a, b) => b.updatedAt - a.updatedAt);
    return this.#list;
  };

  readonly subscribe = (listener: () => void): (() => void) => {
    const fromOtherTab = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(PREFIX)) this.#changed();
    };
    // Nobody was listening, so another tab may have changed something unnoticed.
    if (this.#listeners.size === 0) this.#list = null;
    this.#listeners.add(listener);
    globalThis.addEventListener?.('storage', fromOtherTab);
    return () => {
      this.#listeners.delete(listener);
      globalThis.removeEventListener?.('storage', fromOtherTab);
    };
  };

  #keys(): string[] {
    const disk = this.#disk;
    if (!disk) return [];
    return Array.from({ length: disk.length }, (_, i) => disk.key(i) ?? '').filter((k) => k.startsWith(PREFIX));
  }

  #changed(): void {
    this.#list = null;
    for (const listener of this.#listeners) listener();
  }
}

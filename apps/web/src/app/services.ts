import { loadEngine } from '@zeroluck/engine';
import { createInvite, type Invite } from '@zeroluck/network/invite';
import type { TimeControl } from '@zeroluck/clock';
import { GameClock } from '@zeroluck/clock';
import {
  type GameRecord,
  GameStore,
  type Library,
  type Room,
  RoomStore,
  type Seat,
  versioned,
} from '@zeroluck/storage';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Game } from '../play/definition';
import { openingOf } from '../play/opening';

function disk(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export const store = new GameStore();
export const rooms = new RoomStore(disk());
export const useRooms = (): readonly Room[] => useSyncExternalStore(rooms.subscribe, rooms.list);

let engine: Promise<unknown> | undefined;
/** Loads the rules engine once. Suspend on it with `use`. */
export const engineReady = (): Promise<unknown> => (engine ??= loadEngine());

/** Null until the saved games have been read. */
export function useLibrary(): Library | null {
  const [library, setLibrary] = useState<Library | null>(null);
  useEffect(() => store.watch(setLibrary), []);
  return library;
}

export interface GameSetup extends Pick<GameRecord, 'variant' | 'seats'> {
  /** Null without a clock. */
  readonly control?: TimeControl | null;
  /** For two computers: the number their first moves follow from. */
  readonly seed?: number;
}

export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

export async function createGame(game: Game, { variant, seats, control, seed }: GameSetup): Promise<string> {
  const now = Date.now();
  const id = newId();
  const { moves = [], ...opened } = seed === undefined ? {} : openingOf(game, variant, seed);
  await store.save(
    versioned({
      id,
      game: game.id,
      rules: game.ruleset,
      variant,
      seats,
      moves,
      result: null,
      startedAt: now,
      updatedAt: now,
      ...opened,
      ...(control ? { clock: new GameClock(control).save(0) } : {}),
    }),
  );
  return id;
}

/** Prepares a room to invite a friend to. Nothing connects until its page opens. */
export function createRoom(game: Game, hosting: NonNullable<Room['hosting']>): Invite {
  const invite = createInvite();
  rooms.save({
    v: 1,
    ...invite,
    gameId: game.id,
    hosting,
    session: null,
    game: null,
    round: 0,
    archived: false,
    updatedAt: Date.now(),
  });
  return invite;
}

export const computerIn = (seats: GameRecord['seats']): Extract<Seat, { kind: 'computer' }> | null =>
  seats.find((s) => s.kind === 'computer') ?? null;

/** Two computers play and nobody else. */
export const isWatched = (seats: GameRecord['seats']): boolean => seats.every((s) => s.kind === 'computer');

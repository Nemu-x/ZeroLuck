import { initEngine } from '@zeroluck/engine';
import { createInvite, type Invite } from '@zeroluck/network/invite';
import {
  type GameRecord,
  GameStore,
  type Library,
  type Room,
  RoomStore,
  type Seat,
} from '@zeroluck/storage';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Game } from '../play/definition';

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
export const engineReady = (): Promise<unknown> => (engine ??= initEngine());

/** Null until the saved games have been read. */
export function useLibrary(): Library | null {
  const [library, setLibrary] = useState<Library | null>(null);
  useEffect(() => store.watch(setLibrary), []);
  return library;
}

export type GameSetup = Pick<GameRecord, 'variant' | 'seats'>;

export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

export async function createGame(game: Game, { variant, seats }: GameSetup): Promise<string> {
  const now = Date.now();
  const id = newId();
  await store.save({
    v: 1,
    id,
    game: game.id,
    rules: game.ruleset,
    variant,
    seats,
    moves: [],
    result: null,
    startedAt: now,
    updatedAt: now,
  });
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

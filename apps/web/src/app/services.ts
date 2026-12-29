import { initEngine } from '@zeroluck/engine';
import { type GameRecord, GameStore, type Library, type Seat } from '@zeroluck/storage';
import { useEffect, useState } from 'react';

export const store = new GameStore();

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

const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

export async function createGame({ variant, seats }: GameSetup): Promise<string> {
  const now = Date.now();
  const id = newId();
  await store.save({
    v: 1,
    id,
    game: 'morris',
    rules: '1.0',
    variant,
    seats,
    moves: [],
    result: null,
    startedAt: now,
    updatedAt: now,
  });
  return id;
}

export const computerIn = (seats: GameRecord['seats']): Extract<Seat, { kind: 'computer' }> | null =>
  seats.find((s) => s.kind === 'computer') ?? null;

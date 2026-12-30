import { Dexie, liveQuery, type EntityTable } from 'dexie';
import { type Analysis, type GameRecord, parseRecord } from './record';

const EXPORT_FORMAT = 'zeroluck-games';
const EXPORT_VERSION = 1;

export interface Library {
  /** Newest first. */
  readonly games: readonly GameRecord[];
  /** Rows that could not be read. */
  readonly damaged: number;
  /** False when the browser refuses storage and games live only in memory. */
  readonly persistent: boolean;
}

export interface ImportReport {
  readonly added: number;
  readonly unchanged: number;
  readonly rejected: number;
}

export class ImportError extends Error {}

type Database = Dexie & { games: EntityTable<GameRecord, 'id'> };

function open(name: string): Database {
  const db = new Dexie(name) as Database;
  // Add a new version() with an upgrade instead of editing a published one.
  db.version(1).stores({ games: 'id, updatedAt' });
  return db;
}

export class GameStore {
  readonly #db: Database;
  /** Holds what this tab wrote, so a game survives even without a database. */
  readonly #memory = new Map<string, GameRecord>();
  readonly #listeners = new Set<() => void>();
  #persistent = true;

  constructor(name = 'zeroluck') {
    this.#db = open(name);
  }

  async save(record: GameRecord): Promise<void> {
    this.#memory.set(record.id, record);
    await this.#attempt(() => this.#db.games.put(record));
    this.#changed();
  }

  /** Keeps what the engine thinks of a finished game with it, if it is still there. */
  async annotate(id: string, analysis: Analysis): Promise<void> {
    const record = await this.load(id);
    if (record?.result && record.moves.length + 1 === analysis.shares.length) await this.save({ ...record, analysis });
  }

  async load(id: string): Promise<GameRecord | null> {
    const own = this.#memory.get(id);
    if (own) return own;
    return parseRecord(await this.#attempt(() => this.#db.games.get(id)));
  }

  async library(): Promise<Library> {
    const rows: unknown[] = (await this.#attempt(() => this.#db.games.toArray())) ?? [];
    const games = new Map<string, GameRecord>();
    let damaged = 0;
    for (const row of rows) {
      const record = parseRecord(row);
      if (record) games.set(record.id, record);
      else damaged++;
    }
    if (!this.#persistent) for (const [id, record] of this.#memory) games.set(id, record);
    return {
      games: [...games.values()].sort((a, b) => b.updatedAt - a.updatedAt),
      damaged,
      persistent: this.#persistent,
    };
  }

  /** Calls back now and after every change, including changes from other tabs. */
  watch(callback: (library: Library) => void): () => void {
    let active = true;
    const refresh = () => {
      void this.library().then((library) => {
        if (active) callback(library);
      });
    };
    this.#listeners.add(refresh);
    const live = liveQuery(() => this.#db.games.toCollection().primaryKeys()).subscribe({
      next: refresh,
      error: refresh,
    });
    return () => {
      active = false;
      this.#listeners.delete(refresh);
      live.unsubscribe();
    };
  }

  async remove(id: string): Promise<void> {
    this.#memory.delete(id);
    await this.#attempt(() => this.#db.games.delete(id));
    this.#changed();
  }

  async removeDamaged(): Promise<void> {
    await this.#attempt(() => this.#db.games.filter((row) => !parseRecord(row)).delete());
    this.#changed();
  }

  async clear(): Promise<void> {
    this.#memory.clear();
    await this.#attempt(() => this.#db.games.clear());
    this.#changed();
  }

  async export(): Promise<string> {
    const { games } = await this.library();
    return JSON.stringify({ format: EXPORT_FORMAT, version: EXPORT_VERSION, games });
  }

  /**
   * Adds games from an export. `verify` must replay the record through the
   * engine; nothing it rejects is stored. A newer local copy always wins.
   */
  async import(text: string, verify: (record: GameRecord) => boolean | Promise<boolean>): Promise<ImportReport> {
    let file: { format?: unknown; version?: unknown; games?: unknown } | null;
    try {
      file = JSON.parse(text);
    } catch {
      throw new ImportError('not JSON');
    }
    if (file?.format !== EXPORT_FORMAT || !Array.isArray(file.games)) {
      throw new ImportError('not a ZeroLuck export');
    }
    if (file.version !== EXPORT_VERSION) throw new ImportError('unsupported version');

    let [added, unchanged, rejected] = [0, 0, 0];
    for (const row of file.games) {
      const record = parseRecord(row);
      if (!record || !(await verify(record))) {
        rejected++;
        continue;
      }
      const existing = await this.load(record.id);
      if (existing && existing.updatedAt >= record.updatedAt) {
        unchanged++;
        continue;
      }
      await this.save(record);
      added++;
    }
    return { added, unchanged, rejected };
  }

  async #attempt<T>(run: () => PromiseLike<T>): Promise<T | undefined> {
    try {
      const value = await run();
      this.#persistent = true;
      return value;
    } catch {
      this.#persistent = false;
      return undefined;
    }
  }

  #changed(): void {
    for (const listener of this.#listeners) listener();
  }
}

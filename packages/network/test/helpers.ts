import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { vi } from 'vitest';
import { MatchSession, PROTOCOL_VERSION } from '../src/index';
import type { GameAdapter, GameDefinition, HostOptions, SessionOptions } from '../src/index';
import { InMemoryHub, InMemoryTransport } from '../src/memory';
import type { Faults } from '../src/memory';

/**
 * Race to 10. Codes 1 and 2 add that much and pass the turn. Code 3 adds one and
 * keeps the turn, like a mill in Morris. Whoever reaches 10 wins.
 */
export class RaceGame implements GameAdapter {
  sum = 0;
  player = 0;
  log = '';
  constructor(readonly target = 10) {}
  get outcome(): string {
    return this.sum >= this.target ? `win:${this.#last}:reached` : 'ongoing';
  }
  get #last(): number {
    return this.log.endsWith('3') ? this.player : 1 - this.player;
  }
  apply(code: number): boolean {
    if (code < 1 || code > 3 || this.outcome !== 'ongoing') return false;
    this.sum += code === 3 ? 1 : code;
    this.log += code;
    if (code !== 3) this.player = 1 - this.player;
    return true;
  }
  stateHash(): string {
    return createHash('sha256').update(`${this.target}:${this.log}`).digest('hex').slice(0, 16);
  }
  serialize(): Uint8Array {
    return new TextEncoder().encode(this.log);
  }
}

export const race: GameDefinition<RaceGame> = {
  gameId: 'race',
  rulesetVersion: '1.0',
  create(variant) {
    if (variant === 'ten') return new RaceGame(10);
    if (variant === 'long') return new RaceGame(200);
    throw new Error('unknown variant');
  },
};

/** Fake time, and hashing that finishes in microtasks, so that every run is identical. */
export function deterministic(): void {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
  const real = globalThis.crypto;
  const bytes = (b: BufferSource) => Buffer.from(b as Uint8Array);
  const mac = (key: unknown, data: BufferSource) =>
    createHmac('sha256', key as Buffer).update(bytes(data)).digest();
  vi.stubGlobal('crypto', {
    getRandomValues: real.getRandomValues.bind(real),
    subtle: {
      digest: async (_: string, data: BufferSource) =>
        createHash('sha256').update(bytes(data)).digest(),
      importKey: async (_: string, raw: BufferSource) => bytes(raw),
      sign: async (_: string, key: unknown, data: BufferSource) => mac(key, data),
      verify: async (_: string, key: unknown, sig: BufferSource, data: BufferSource) => {
        const expected = mac(key, data);
        return expected.length === bytes(sig).length && timingSafeEqual(expected, bytes(sig));
      },
    },
  });
}

export function realAgain(): void {
  vi.useRealTimers();
  vi.unstubAllGlobals();
}

export const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;

/** A room whose traffic a test can watch, change, swallow and forge. */
export class LabHub extends InMemoryHub {
  readonly sent: { from: string; to: string; message: Json }[] = [];
  tamper: ((message: Json, from: string, to: string) => Json | null) | null = null;

  override route(data: string, from: string, to: string): void {
    const original = JSON.parse(data) as Json;
    const message = this.tamper ? this.tamper(original, from, to) : original;
    if (!message) return;
    this.sent.push({ from, to, message });
    super.route(JSON.stringify(message), from, to);
  }

  /** Sends as `from`, continuing its numbering on the current link. */
  forge(from: string, to: string, body: Json): void {
    const last = this.sent.findLast((s) => s.from === from && s.to === to && s.message.link);
    const seqs = this.sent
      .filter((s) => s.from === from && s.message.link === last?.message.link && s.message.t !== 'ack')
      .map((s) => Number(s.message.seq ?? 0));
    super.route(
      JSON.stringify({ v: PROTOCOL_VERSION, link: last?.message.link, seq: Math.max(0, ...seqs) + 1, ...body }),
      from,
      to,
    );
  }

  raw(from: string, to: string, data: string): void {
    super.route(data, from, to);
  }

  types(from: string): string[] {
    return this.sent.filter((s) => s.from === from).map((s) => s.message.t as string);
  }
}

export interface Table {
  hub: LabHub;
  host: MatchSession<RaceGame>;
  guest: MatchSession<RaceGame>;
  hostLine: InMemoryTransport;
  guestLine: InMemoryTransport;
}

type HostExtra = Partial<Omit<HostOptions<RaceGame>, 'transport'>>;
type GuestExtra = Partial<Omit<SessionOptions<RaceGame>, 'transport'>>;

/** A host (side 0 by default) and a guest, both started. Nothing has been delivered yet. */
export async function seat(
  host: HostExtra = {},
  guest: GuestExtra = {},
  faults: Faults = { latency: 5 },
  seed = 1,
): Promise<Table> {
  const hub = new LabHub(faults, seed);
  const hostLine = new InMemoryTransport(hub, 'H');
  const guestLine = new InMemoryTransport(hub, 'G');
  const table: Table = {
    hub,
    hostLine,
    guestLine,
    host: MatchSession.host({ transport: hostLine, game: race, variant: 'ten', side: 0, ...host }),
    guest: MatchSession.join({ transport: guestLine, game: race, ...guest }),
  };
  await table.host.start();
  await table.guest.start();
  return table;
}

export async function playing(...args: Parameters<typeof seat>): Promise<Table> {
  const table = await seat(...args);
  await run(200);
  return table;
}

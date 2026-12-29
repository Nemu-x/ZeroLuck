import { Listeners } from './transport';
import type { PeerChange, Transport, TransportErrorCode, TransportStatus } from './transport';

export interface Faults {
  /** Chance from 0 to 1 that a message is lost. */
  loss?: number;
  /** Chance from 0 to 1 that a message arrives twice. */
  duplication?: number;
  /** Milliseconds every message takes. */
  latency?: number;
  /** Extra random milliseconds. Anything above zero lets messages overtake each other. */
  jitter?: number;
}

/** An in-process room for tests and demos. Faults repeat exactly for a given seed. */
export class InMemoryHub {
  faults: Faults;
  readonly members = new Map<string, InMemoryTransport>();
  #seed: number;

  constructor(faults: Faults = {}, seed = 1) {
    this.faults = faults;
    this.#seed = seed;
  }

  /** Not a source of secrets: a tiny generator that makes test faults repeatable. */
  #next(): number {
    this.#seed = (Math.imul(this.#seed, 1664525) + 1013904223) >>> 0;
    return this.#seed / 2 ** 32;
  }

  route(data: string, from: string, to: string): void {
    const { loss = 0, duplication = 0, latency = 0, jitter = 0 } = this.faults;
    const copies = this.#next() < duplication ? 2 : 1;
    for (let i = 0; i < copies; i++) {
      if (this.#next() < loss) continue;
      const target = this.members.get(to);
      setTimeout(
        () => {
          if (target && this.members.get(to) === target) target.receive(data, from);
        },
        latency + this.#next() * jitter,
      );
    }
  }
}

export class InMemoryTransport implements Transport {
  readonly selfId: string;
  status: TransportStatus = 'idle';
  readonly #hub: InMemoryHub;
  readonly #messages = new Listeners<[unknown, string]>();
  readonly #statuses = new Listeners<[TransportStatus, TransportErrorCode?]>();
  readonly #peers = new Listeners<[PeerChange]>();
  readonly onMessage = this.#messages.add;
  readonly onStatusChange = this.#statuses.add;
  readonly onPeerChange = this.#peers.add;

  constructor(hub: InMemoryHub, selfId: string) {
    this.#hub = hub;
    this.selfId = selfId;
  }

  async connect(): Promise<void> {
    if (this.#hub.members.has(this.selfId)) throw new Error('peer id already in use');
    const others = [...this.#hub.members.values()];
    this.#hub.members.set(this.selfId, this);
    this.setStatus('online');
    for (const other of others) {
      other.#peers.emit({ peerId: this.selfId, joined: true });
      this.#peers.emit({ peerId: other.selfId, joined: true });
    }
  }

  send(data: string, peerId: string): void {
    if (this.#hub.members.get(this.selfId) === this) this.#hub.route(data, this.selfId, peerId);
  }

  /** Lets messages that are already under way arrive, like a data channel does. */
  async disconnect(): Promise<void> {
    const { latency = 0, jitter = 0 } = this.#hub.faults;
    await new Promise((done) => setTimeout(done, latency + jitter));
    this.drop();
    this.setStatus('closed');
  }

  /** Breaks the connection the way a network failure would, telling both sides. */
  drop(): void {
    if (this.#hub.members.get(this.selfId) !== this) return;
    this.#hub.members.delete(this.selfId);
    for (const other of this.#hub.members.values()) {
      other.#peers.emit({ peerId: this.selfId, joined: false });
      this.#peers.emit({ peerId: other.selfId, joined: false });
    }
  }

  receive(data: unknown, from: string): void {
    this.#messages.emit(data, from);
  }

  /** Lets a test report a signaling or connection failure. */
  setStatus(status: TransportStatus, error?: TransportErrorCode): void {
    this.status = status;
    this.#statuses.emit(status, error);
  }
}

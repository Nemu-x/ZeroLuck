import type { Browser, BrowserContextOptions, Page } from '@playwright/test';
import { ORIGIN, visitor } from './origin';

/**
 * Stands in for the app's `transport` chunk. The rest of the site is the production
 * build as it ships, which knows nothing about this.
 */
const TRANSPORT = `
export const createTransport = (invite) => {
  const all = { message: new Set(), status: new Set(), peer: new Set() };
  const on = (kind) => (listener) => (all[kind].add(listener), () => all[kind].delete(listener));
  const emit = (kind, ...args) => { for (const listener of [...all[kind]]) listener(...args); };
  const line = {
    selfId: '', status: 'idle',
    onMessage: on('message'), onStatusChange: on('status'), onPeerChange: on('peer'),
    async connect() {
      set('connecting');
      const id = await window.lab('join', invite);
      if (!id) return set('failed', 'signaling-unavailable');
      line.selfId = id;
      window.labReceive = (to, kind, args) => {
        if (to === line.selfId) kind === 'error' ? emit('status', line.status, ...args) : emit(kind, ...args);
      };
      set('online');
      await window.lab('ready', id);
    },
    send(data, to) { void window.lab('send', { from: line.selfId, to, data }); },
    async disconnect() {
      await window.lab('leave', line.selfId);
      line.selfId = '';
      set('closed');
    },
  };
  const set = (status, error) => { line.status = status; emit('status', status, error); };
  return line;
};`;

interface Member {
  readonly page: Page;
  readonly roomId: string;
  readonly secret: string;
  ready: boolean;
}

/** A network inside the test: rooms, peers and failures on demand. */
export class Lab {
  readonly #members = new Map<string, Member>();
  readonly #offline = new Set<Page>();
  #ids = 0;
  /** How many pages fetched the transport. */
  loads = 0;

  constructor(readonly browser: Browser) {}

  /** A person with an own browser. */
  async visitor(options: BrowserContextOptions = {}, settings: object = {}): Promise<Page> {
    const context = await this.browser.newContext({
      baseURL: ORIGIN,
      permissions: ['clipboard-read', 'clipboard-write'],
      storageState: visitor({ board: 'flat', ...settings }),
      ...options,
    });
    await context.route('**/assets/transport-*.js', (route) => {
      this.loads++;
      return route.fulfill({ contentType: 'text/javascript', body: TRANSPORT });
    });
    await context.exposeBinding('lab', ({ page }, op: string, arg: string | object) => this.#serve(page, op, arg));
    return context.newPage();
  }

  /** Cuts a page off, as if its network were gone. */
  cut(page: Page): void {
    this.#offline.add(page);
    for (const [id, member] of this.#members) {
      if (member.page !== page) continue;
      for (const other of this.#neighbours(id)) this.#emit(id, 'peer', { peerId: other, joined: false });
      this.#leave(id);
    }
  }

  restore(page: Page): void {
    this.#offline.delete(page);
  }

  #serve(page: Page, op: string, arg: string | object): string | null {
    switch (op) {
      case 'join': {
        if (this.#offline.has(page)) return null;
        // A reloaded page is a new peer, and the old one is gone.
        for (const [id, member] of this.#members) if (member.page === page) this.#leave(id);
        const id = `peer-${++this.#ids}`;
        const { roomId, secret } = arg as { roomId: string; secret: string };
        this.#members.set(id, { page, roomId, secret, ready: false });
        return id;
      }
      case 'ready':
        this.#introduce(String(arg));
        return null;
      case 'send': {
        const { from, to, data } = arg as { from: string; to: string; data: string };
        if (this.#members.has(from)) this.#emit(to, 'message', data, from);
        return null;
      }
      default:
        this.#leave(String(arg));
        return null;
    }
  }

  #introduce(id: string): void {
    const me = this.#members.get(id);
    if (!me) return;
    me.ready = true;
    for (const [otherId, other] of this.#members) {
      if (otherId === id || !other.ready || other.roomId !== me.roomId) continue;
      for (const [to, peerId] of [[otherId, id], [id, otherId]] as const) {
        if (other.secret === me.secret) this.#emit(to, 'peer', { peerId, joined: true });
        else this.#emit(to, 'error', 'wrong-secret');
      }
    }
  }

  #neighbours(id: string): string[] {
    const me = this.#members.get(id);
    return [...this.#members]
      .filter(([other, m]) => other !== id && m.roomId === me?.roomId && m.secret === me.secret)
      .map(([other]) => other);
  }

  #leave(id: string): void {
    const others = this.#neighbours(id);
    this.#members.delete(id);
    for (const other of others) this.#emit(other, 'peer', { peerId: id, joined: false });
  }

  #emit(to: string, kind: string, ...args: unknown[]): void {
    this.#members
      .get(to)
      ?.page.evaluate(
        (event) => {
          const { labReceive } = window as unknown as { labReceive?: (...event: unknown[]) => void };
          labReceive?.(...event);
        },
        [to, kind, args],
      )
      // The page may just be reloading.
      .catch(() => undefined);
  }
}

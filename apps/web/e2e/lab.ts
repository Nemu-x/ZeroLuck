import { type Browser, type BrowserContextOptions, expect, type Page } from '@playwright/test';
import { type GameId, newEngine, press, VARIANTS } from './helpers';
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
      // Others have no such permission, so only Chromium can check what was copied.
      permissions: this.browser.browserType().name() === 'chromium' ? ['clipboard-read', 'clipboard-write'] : [],
      storageState: visitor({ board: 'flat', ...settings }),
      ...options,
    });
    // The WebKit of Playwright has no WebRTC. The network is made up anyway, so the name is enough.
    await context.addInitScript(() => {
      if (!('RTCPeerConnection' in globalThis)) Object.assign(globalThis, { RTCPeerConnection: () => undefined });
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

export const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

/** Creates a room as the side that begins and returns the link the page shows. */
export async function invite(page: Page, game: GameId = 'morris'): Promise<string> {
  await page.goto(`/#/${game}`);
  const variant = VARIANTS[game];
  for (const name of [/^(Friend online|Друг по сети)/, /(moves first|ходят первыми)$/, ...(variant ? [variant] : [])]) {
    await page.getByRole('radio', { name }).press('Space');
  }
  await button(page, /^(Create a link|Создать ссылку)$/).click();
  return page.getByRole('textbox').inputValue();
}

export async function join(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await button(page, /^(Join the game|Вступить в игру)$/).click();
}

/** Waits until both pages are at the table and connected. Until then a board takes no presses. */
export async function linked(...pages: readonly Page[]): Promise<void> {
  for (const page of pages) {
    await expect(page.locator('.seat-bottom .seat')).toBeVisible();
    await expect(heading(page, /^(Reconnecting|Восстанавливаем связь|Your opponent left|Соперник вышел)$/)).toHaveCount(0);
  }
}

export const myTurn = (page: Page) => expect(page.locator('.seat-bottom .seat.active')).toBeVisible();

export async function pair(browser: Browser, game: GameId = 'morris'): Promise<{ lab: Lab; host: Page; guest: Page; link: string }> {
  const lab = new Lab(browser);
  const [host, guest] = [await lab.visitor(), await lab.visitor()];
  const link = await invite(host, game);
  await join(guest, link);
  await Promise.all([expect(guest.locator('.board')).toBeVisible(), myTurn(host)]);
  return { lab, host, guest, link };
}

/** Plays a line of moves, each on the page of the player whose turn it is. */
export async function playOn(
  host: Page,
  guest: Page,
  before: readonly number[],
  moves: readonly number[],
  game: GameId = 'morris',
): Promise<void> {
  const engine = await newEngine(before, game);
  await linked(host, guest);
  for (const code of moves) {
    const page = engine.player === 0 ? host : guest;
    await myTurn(page);
    await press(page, code, game);
    engine.apply(code);
  }
}

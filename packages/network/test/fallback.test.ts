import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FallbackTransport } from '../src/fallback';
import { createInvite, MatchSession } from '../src/index';
import type { Invite, TransportErrorCode, TransportStatus } from '../src/index';
import { InMemoryHub, InMemoryTransport } from '../src/memory';
import type { Socket } from '../src/nostr';
import { RelayTransport } from '../src/relay';
import { race } from './helpers';

/** Public relays that pass events on to whoever has asked for the topic, the sender included. */
class Relays {
  readonly frames: string[] = [];
  readonly down = new Set<string>();
  readonly #sockets = new Set<{ url: string; topic: string; socket: Socket }>();

  readonly open = (url: string): Socket => {
    const entry = { url, topic: '', socket: null as unknown as Socket };
    const deliver = (frame: string) =>
      setTimeout(() => {
        if (socket.readyState === 1) socket.onmessage?.({ data: frame } as MessageEvent);
      }, 100);
    const socket = {
      readyState: 0 as number,
      onopen: null,
      onclose: null,
      onmessage: null,
      send: (frame: string) => {
        this.frames.push(frame);
        const [type, event, filter] = JSON.parse(frame);
        if (type === 'REQ') entry.topic = filter['#x'][0];
        else {
          for (const other of this.#sockets) {
            if (other.url === url && other.topic === event.tags[0][1]) {
              (other as typeof entry & { deliver: typeof deliver }).deliver(JSON.stringify(['EVENT', 'zl', event]));
            }
          }
        }
      },
      close: () => {
        if (socket.readyState === 3) return;
        socket.readyState = 3;
        this.#sockets.delete(entry);
        setTimeout(() => socket.onclose?.({} as CloseEvent));
      },
    } as { -readonly [K in keyof Socket]: Socket[K] };
    entry.socket = socket;
    Object.assign(entry, { deliver });
    this.#sockets.add(entry);
    setTimeout(() => {
      if (this.down.has(url)) return socket.close();
      socket.readyState = 1;
      socket.onopen?.({} as Event);
    }, 50);
    return socket;
  };

  break(url: string): void {
    this.down.add(url);
    for (const { url: at, socket } of [...this.#sockets]) if (at === url) socket.close();
  }
}

const URLS = ['wss://one', 'wss://two', 'wss://three'];
/** Time is faked, but Web Crypto works in real time. Its calls are counted, to wait for them. */
let working = 0;
const { subtle } = crypto;
const counted = new Proxy(subtle, {
  get: (_, name) => (...args: unknown[]) => {
    working++;
    const method = subtle[name as keyof SubtleCrypto] as (...a: unknown[]) => Promise<unknown>;
    return method.apply(subtle, args).finally(() => void working--);
  },
});
async function run(ms: number): Promise<void> {
  for (let t = 0; t < ms; t += 50) {
    await vi.advanceTimersByTimeAsync(50);
    for (let idle = 0; idle < 3; idle = working ? 0 : idle + 1) await new Promise((done) => setImmediate(done));
  }
}
async function until(what: () => boolean, limit = 30_000): Promise<void> {
  for (let t = 0; t < limit && !what(); t += 50) await run(50);
  expect(what(), String(what)).toBe(true);
}

let relays: Relays;
const sessions: MatchSession[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
  vi.spyOn(crypto, 'subtle', 'get').mockReturnValue(counted);
  relays = new Relays();
});
afterEach(async () => {
  const left = Promise.all(sessions.splice(0).map((s) => s.leave()));
  await run(700);
  await left;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

let ids = 0;
function line(invite: Invite, hub: InMemoryHub | null, urls = URLS) {
  // Without a common hub the direct path works, but leads to nobody.
  const direct = new InMemoryTransport(hub ?? new InMemoryHub(), `direct${++ids}`);
  const relay = new RelayTransport(invite, { urls, socket: relays.open, twin: () => direct.selfId });
  return { direct, relay, transport: new FallbackTransport(direct, relay) };
}
function pair(hub: InMemoryHub | null, urls: readonly string[][] = [URLS, URLS]) {
  const invite = createInvite();
  const [a, b] = [line(invite, hub, urls[0]), line(invite, hub, urls[1])];
  const host = MatchSession.host({ transport: a.transport, game: race, variant: 'long', side: 0 });
  const guest = MatchSession.join({ transport: b.transport, game: race });
  sessions.push(host, guest);
  void host.start();
  void guest.start();
  const both = (check: (s: ReturnType<MatchSession['getState']>) => boolean) => () =>
    [host, guest].every((s) => check(s.getState()));
  const playing = (relayed: boolean) => until(both((s) => s.status === 'playing' && s.relayed === relayed), 90_000);
  const move = async () => {
    const ply = host.getState().moves.length;
    const mover = [host, guest].find((s) => s.getState().myTurn);
    expect(mover?.play(1)).toBe(true);
    await until(both((s) => s.moves.length === ply + 1));
  };
  return { invite, a, b, host, guest, playing, move };
}

test('without a direct connection the match goes through the relays', async () => {
  const { invite, host, playing, move } = pair(null);
  await playing(true);
  for (let i = 0; i < 6; i++) await move();
  expect(host.getState().latency).toBeGreaterThan(0);
  const wire = relays.frames.join('\n');
  for (const secret of [invite.roomId, invite.secret, 'hello', 'direct', 'stateHash']) expect(wire).not.toContain(secret);
});

test('a player who comes back over the relays need not wait long', async () => {
  const { invite, guest, host, playing } = pair(null);
  await playing(true);
  const saved = guest.export();
  await Promise.all([guest.leave(), run(700)]);
  const back = MatchSession.restore({ transport: line(invite, null).transport, game: race }, saved);
  sessions.push(back);
  void back.start();
  await run(3_000);
  expect([host, back].map((s) => s.getState().status)).toEqual(['playing', 'playing']);
});

test('a direct connection is preferred, and the relays take over when it breaks', async () => {
  const { a, playing, move } = pair(new InMemoryHub());
  await playing(false);
  await move();
  await run(10_000);
  await playing(false);
  a.direct.drop();
  await playing(true);
  await move();
  await move();
  // The direct connection comes back.
  await a.direct.connect();
  await playing(false);
  await move();
});

test('a connection that only one side has lost is given up by both', async () => {
  const hub = new InMemoryHub();
  const { a, b, playing, move } = pair(hub);
  await playing(false);
  await run(6_000);
  // A stand-in hears of the loss in place of the host.
  hub.members.set(a.direct.selfId, new InMemoryTransport(hub, a.direct.selfId));
  b.direct.drop();
  hub.members.set(a.direct.selfId, a.direct);
  await playing(true);
  await move();
});

test('one relay both can reach is enough, also when another one goes down', async () => {
  const { playing, move } = pair(null, [['wss://one', 'wss://two'], ['wss://two', 'wss://three']]);
  await playing(true);
  await move();
  relays.break('wss://one');
  relays.break('wss://three');
  await move();
  await move();
});

test('a stranger with the link neither reads the match nor gets in the way', async () => {
  const { invite, host, guest, playing, move } = pair(null);
  await playing(true);
  const spy = line(invite, null);
  const heard: unknown[] = [];
  spy.relay.onMessage((data) => heard.push(data));
  void spy.transport.connect();
  await run(9_000);
  await move();
  await playing(true);
  // It is greeted as a possible returning player, and nothing more.
  expect(heard.length).toBeGreaterThan(0);
  for (const data of heard) expect(['hello', 'hello-ack', 'error']).toContain(JSON.parse(String(data)).t);
  expect([host, guest].every((s) => s.getState().reason === null)).toBe(true);
  await Promise.all([spy.transport.disconnect(), run(700)]);
});

test('says what went wrong, once nothing works', async () => {
  const seen: [TransportStatus, TransportErrorCode?][] = [];
  for (const url of URLS) relays.down.add(url);
  const { direct, transport } = line(createInvite(), null);
  transport.onStatusChange((...s) => seen.push(s));
  void transport.connect();
  await run(1_000);
  direct.setStatus('failed', 'signaling-unavailable');
  await run(16_000);
  expect(seen).toEqual([['connecting', undefined], ['online', undefined], ['connecting', undefined], ['failed', 'signaling-unavailable']]);
  // The relays are back.
  relays.down.clear();
  await run(35_000);
  expect(seen.at(-1)).toEqual(['online', undefined]);
  await Promise.all([transport.disconnect(), run(700)]);
});

test('a blocked direct connection is an error only if the peer is not on the relays', async () => {
  const invite = createInvite();
  const [a, b] = [line(invite, null), line(invite, null)];
  const errors: (TransportErrorCode | undefined)[] = [];
  a.transport.onStatusChange((_, error) => errors.push(error));
  void a.transport.connect();
  await run(500);
  a.direct.setStatus('online', 'peer-unreachable');
  await run(7_000);
  expect(errors.filter(Boolean)).toEqual(['peer-unreachable']);

  const joined: string[] = [];
  a.transport.onPeerChange((p) => p.joined && joined.push(p.peerId));
  void b.transport.connect();
  await run(500);
  expect(joined).toEqual([]);
  // The relays need not wait any longer once it is known to be blocked.
  a.direct.setStatus('online', 'peer-unreachable');
  expect(joined).toEqual([b.relay.selfId]);
  await run(7_000);
  expect(errors.filter(Boolean)).toHaveLength(1);
  await Promise.all([a.transport.disconnect(), b.transport.disconnect(), run(700)]);
});

test('forgets who says goodbye at once, and who falls silent after a while', async () => {
  const invite = createInvite();
  const [a, b, c] = [line(invite, null), line(invite, null), line(invite, null, ['wss://one'])];
  const changes: [string, boolean][] = [];
  a.transport.onPeerChange((p) => changes.push([p.peerId, p.joined]));
  for (const { transport } of [a, b, c]) void transport.connect();
  await run(8_000);
  expect(changes.map(([, joined]) => joined)).toEqual([true, true]);
  await Promise.all([b.transport.disconnect(), run(700)]);
  expect(changes).toHaveLength(3);
  relays.break('wss://one');
  await run(40_000);
  expect(changes).toHaveLength(3);
  await run(30_000);
  expect(changes.at(-1)).toEqual([c.relay.selfId, false]);
  await Promise.all([a.transport.disconnect(), c.transport.disconnect(), run(700)]);
});

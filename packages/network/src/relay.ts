import { base64url, fromBase64url } from './crypto';
import type { Invite } from './invite';
import { RelayPool, type Socket } from './nostr';
import { flag, object, oneOf, text } from './schema';
import type { Infer } from './schema';
import { Listeners } from './transport';
import type { PeerChange, Transport, TransportErrorCode, TransportStatus } from './transport';

/**
 * Public Nostr relays run by different people. All of them passed on every message
 * when they were measured (docs/multiplayer-limitations.md).
 */
export const RELAY_URLS: readonly string[] = [
  'wss://relay.snort.social',
  'wss://relay.primal.net',
  'wss://relay.nostr.net',
  'wss://nostr.sathoarder.com',
  'wss://relay.ditto.pub',
  'wss://nostr.hifish.org',
];

export interface RelayOptions {
  /** Peers meet only when this matches. */
  readonly appId?: string;
  readonly urls?: readonly string[];
  /** My id on another transport, told to the peers so that they know it is me. */
  readonly twin?: () => string;
  readonly socket?: (url: string) => Socket;
}

/** Peer ids of this transport begin with it. */
const PREFIX = 'relay-';
export const isRelayId = (peerId: string): boolean => peerId.startsWith(PREFIX);

const TICK_MS = 1_000;
const HEARTBEAT_MS = 10_000;
const IDLE_HEARTBEAT_MS = 30_000;
/** Longer than an idle heartbeat, so that one lost message does no harm. */
const EXPIRY_MS = 65_000;
/** How long a first relay may take before this counts as a failure. */
const PATIENCE_MS = 15_000;
const MAX_PEERS = 6;
const MAX_SEEN = 2_048;
const MAX_QUEUED = 256;

const point = text(/^[\w-]{87}$/);
const presence = object({
  t: oneOf('here'),
  from: point,
  twin: text(/^[\w-]{0,128}$/),
  /** Asks everybody to say that they are here too. */
  ask: flag,
  bye: flag,
});
const sealed = object({ t: oneOf('data'), from: point, to: point, body: text(/^[\w-]+$/) });
type Envelope = Infer<typeof presence> | Infer<typeof sealed>;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const AES = { name: 'AES-GCM', length: 256 } as const;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;

const expand = (salt: string, info: string) => ({
  name: 'HKDF',
  hash: 'SHA-256',
  salt: encoder.encode(salt),
  info: encoder.encode(info),
});

async function deriveKey(base: CryptoKey, salt: string, info: string): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(expand(salt, info), base, AES, false, ['encrypt', 'decrypt']);
}

async function seal(key: CryptoKey, data: string, bound: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const params = { name: 'AES-GCM', iv, additionalData: encoder.encode(bound) };
  const cipher = new Uint8Array(await crypto.subtle.encrypt(params, key, encoder.encode(data)));
  const all = new Uint8Array(iv.length + cipher.length);
  all.set(iv);
  all.set(cipher, iv.length);
  return base64url(all);
}

/** Null if it was not made with this key for this purpose. */
async function unseal(key: CryptoKey, data: string, bound: string): Promise<string | null> {
  try {
    const all = fromBase64url(data);
    const params = { name: 'AES-GCM', iv: all.subarray(0, 12), additionalData: encoder.encode(bound) };
    return decoder.decode(await crypto.subtle.decrypt(params, key, all.subarray(12)));
  } catch {
    return null;
  }
}

interface Keys {
  readonly room: CryptoKey;
  readonly own: CryptoKey;
  readonly point: string;
  readonly salt: string;
}

interface Peer {
  readonly key: Promise<CryptoKey>;
  twin: string;
  heardAt: number;
}

/**
 * Carries a match through public relays, for networks that block direct connections.
 *
 * Two layers of encryption: everything is sealed with a key from the invite, so a relay
 * learns only sizes and times. Messages for one peer are sealed again with a key that
 * only the two of them can work out (ECDH). That also proves who sent them, because
 * a peer's id is its public key. Someone else with the invite can neither read nor forge them.
 */
export class RelayTransport implements Transport {
  selfId = '';
  status: TransportStatus = 'idle';
  /** The match depends on this transport now, so show signs of life more often. */
  busy = false;
  readonly #invite: Invite;
  readonly #options: RelayOptions;
  readonly #messages = new Listeners<[unknown, string]>();
  readonly #statuses = new Listeners<[TransportStatus, TransportErrorCode?]>();
  readonly #changes = new Listeners<[PeerChange]>();
  readonly #signs = new Listeners<[string]>();
  readonly onMessage = this.#messages.add;
  readonly onStatusChange = this.#statuses.add;
  readonly onPeerChange = this.#changes.add;
  /** Every presence of a known peer, also the first one. */
  readonly onHeard = this.#signs.add;
  readonly #peers = new Map<string, Peer>();
  readonly #seen = new Set<string>();
  #pool: RelayPool | null = null;
  #keys: Keys | null = null;
  #timer: ReturnType<typeof setInterval> | null = null;
  #incoming: Promise<void> = Promise.resolve();
  #queued = 0;
  #outgoing: Promise<void> = Promise.resolve();
  #saidAt = 0;
  #run = 0;

  constructor(invite: Invite, options: RelayOptions = {}) {
    this.#invite = invite;
    this.#options = options;
  }

  async connect(): Promise<void> {
    if (this.status === 'connecting' || this.status === 'online') throw new Error('already connected');
    const run = ++this.#run;
    this.#set('connecting');
    try {
      await this.#enter(run);
    } catch (error) {
      if (run === this.#run) this.#set('failed', 'transport-error');
      throw error;
    }
  }

  async #enter(run: number): Promise<void> {
    const { roomId, secret } = this.#invite;
    const salt = `${this.#options.appId ?? 'zeroluck'}/${roomId}`;
    const base = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveKey', 'deriveBits']);
    const topic = new Uint8Array(await crypto.subtle.deriveBits(expand(salt, 'relay topic'), base, 256));
    const pair = (await crypto.subtle.generateKey(CURVE, false, ['deriveBits'])) as CryptoKeyPair;
    const own = base64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    const room = await deriveKey(base, salt, 'relay room');
    if (run !== this.#run) return;
    this.#keys = { room, own: pair.privateKey, point: own, salt: `${salt}/${secret}` };
    this.selfId = PREFIX + own;
    this.#pool = new RelayPool(
      this.#options.urls ?? RELAY_URLS,
      Array.from(topic, (b) => b.toString(16).padStart(2, '0')).join(''),
      {
        onOpen: (url) => {
          this.#set('online');
          this.#say({ ask: true }, url);
        },
        onClose: () => {
          if (this.status === 'online' && !this.#pool?.online) this.#set('connecting');
        },
        onContent: (content) => this.#enqueue(content),
      },
      this.#options.socket ?? ((url) => new WebSocket(url)),
    );
    let offlineSince = performance.now();
    this.#saidAt = offlineSince;
    this.#timer = setInterval(() => {
      const now = performance.now();
      if (this.status === 'online') offlineSince = now;
      else if (this.status === 'connecting' && now - offlineSince > PATIENCE_MS) {
        this.#set('failed', 'signaling-unavailable');
      }
      if (now - this.#saidAt >= (this.busy ? HEARTBEAT_MS : IDLE_HEARTBEAT_MS)) this.#say({});
      for (const [id, peer] of this.#peers) if (now - peer.heardAt > EXPIRY_MS) this.#forget(id);
    }, TICK_MS);
  }

  send(data: string, peerId: string): void {
    const peer = this.#peers.get(peerId);
    const keys = this.#keys;
    if (!peer || !keys) return;
    const to = peerId.slice(PREFIX.length);
    this.#post(async () => {
      const body = await seal(await peer.key, data, `${keys.point}>${to}`);
      return { t: 'data', from: keys.point, to, body };
    });
  }

  async disconnect(): Promise<void> {
    this.#run++;
    if (this.#pool) this.#say({ bye: true });
    const pool = this.#pool;
    await Promise.race([this.#outgoing, new Promise((done) => setTimeout(done, 500))]);
    if (this.#timer !== null) clearInterval(this.#timer);
    this.#timer = null;
    pool?.close();
    this.#pool = null;
    this.#keys = null;
    this.busy = false;
    this.#peers.clear();
    this.#seen.clear();
    this.#set('closed');
  }

  /** The peer's id on its other transport, or an empty string. */
  twinOf(peerId: string): string {
    return this.#peers.get(peerId)?.twin ?? '';
  }

  /** Asks who is here. Everybody answers at once. */
  ask(): void {
    this.#say({ ask: true });
  }

  #say({ ask = false, bye = false }: { ask?: boolean; bye?: boolean }, url?: string): void {
    const keys = this.#keys;
    if (!keys) return;
    if (url === undefined) this.#saidAt = performance.now();
    const twin = this.#options.twin?.() ?? '';
    this.#post(async () => ({ t: 'here', from: keys.point, twin, ask, bye }), url);
  }

  /** In order, although sealing takes a moment. */
  #post(make: () => Promise<Envelope>, url?: string): void {
    const [pool, keys] = [this.#pool, this.#keys];
    if (!pool || !keys) return;
    this.#outgoing = this.#outgoing
      .then(async () => pool.publish(await seal(keys.room, JSON.stringify(await make()), 'room'), url))
      // The session sends again whatever got lost.
      .catch(() => undefined);
  }

  #enqueue(content: string): void {
    const keys = this.#keys;
    if (!keys || this.#queued >= MAX_QUEUED) return;
    this.#queued++;
    this.#incoming = this.#incoming
      .then(() => this.#open(keys, content))
      .catch((error: unknown) => {
        // A listener threw. Report it, but keep the queue moving.
        setTimeout(() => {
          throw error;
        });
      })
      .then(() => void this.#queued--);
  }

  async #open(keys: Keys, content: string): Promise<void> {
    // Every relay delivers the same text, which begins with its random IV.
    const mark = content.slice(0, 16);
    if (this.#seen.has(mark)) return;
    const plain = await unseal(keys.room, content, 'room');
    if (plain === null || this.#keys !== keys) return;
    this.#seen.add(mark);
    if (this.#seen.size > MAX_SEEN) this.#seen.delete(this.#seen.values().next().value as string);
    let envelope: unknown;
    try {
      envelope = JSON.parse(plain);
    } catch {
      return;
    }
    if (presence(envelope)) return this.#meet(keys, envelope);
    if (!sealed(envelope) || envelope.to !== keys.point) return;
    const id = PREFIX + envelope.from;
    const peer = this.#peers.get(id);
    if (!peer) return this.ask();
    const data = await unseal(await peer.key, envelope.body, `${envelope.from}>${keys.point}`);
    if (data === null || this.#peers.get(id) !== peer) return;
    peer.heardAt = performance.now();
    this.#messages.emit(data, id);
  }

  async #meet(keys: Keys, { from, twin, ask, bye }: Infer<typeof presence>): Promise<void> {
    if (from === keys.point) return;
    const id = PREFIX + from;
    if (bye) return this.#forget(id);
    const known = this.#peers.get(id);
    if (known) {
      known.twin = twin;
      known.heardAt = performance.now();
    } else {
      const key = this.#pairKey(keys, from);
      // Not a point of the curve.
      if (!(await key.then(() => true, () => false)) || this.#keys !== keys) return;
      this.#makeRoom();
      this.#peers.set(id, { key, twin, heardAt: performance.now() });
      this.#changes.emit({ peerId: id, joined: true });
    }
    if (ask) this.#say({});
    this.#signs.emit(id);
  }

  /** Whoever has been silent for longest is most likely a page that was reloaded. */
  #makeRoom(): void {
    if (this.#peers.size < MAX_PEERS) return;
    const [oldest] = [...this.#peers].sort(([, a], [, b]) => a.heardAt - b.heardAt);
    if (oldest) this.#forget(oldest[0]);
  }

  async #pairKey(keys: Keys, from: string): Promise<CryptoKey> {
    const theirs = await crypto.subtle.importKey('raw', fromBase64url(from), CURVE, false, []);
    const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, keys.own, 256);
    const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
    return deriveKey(base, keys.salt, 'relay pair');
  }

  #forget(id: string): void {
    if (this.#peers.delete(id)) this.#changes.emit({ peerId: id, joined: false });
  }

  #set(status: TransportStatus, error?: TransportErrorCode): void {
    if (status === this.status) return;
    this.status = status;
    this.#statuses.emit(status, error);
  }
}

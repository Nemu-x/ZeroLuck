import { schnorr } from '@noble/secp256k1';

/** The part of a WebSocket that is used here, so that tests can bring their own. */
export type Socket = Pick<WebSocket, 'readyState' | 'send' | 'close'> & {
  onopen: ((event: Event) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
};

const OPEN = 1;
const RETRY_MS = 2_000;
const MAX_RETRY_MS = 30_000;
/** Relays refuse larger events anyway. */
const MAX_EVENT_LENGTH = 512 * 1024;
/** Events are not stored. This only has to be wider than the clocks of two devices are apart. */
const SINCE_SECONDS = 3_600;

const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const seconds = () => Math.floor(Date.now() / 1000);

/** Relays pass events of these kinds on and do not keep them. */
const kindOf = (topic: string) => 20_000 + (Number.parseInt(topic.slice(0, 8), 16) % 10_000);

export interface RelayPoolEvents {
  /** This relay takes messages now. */
  readonly onOpen: (url: string) => void;
  readonly onClose: () => void;
  readonly onContent: (content: string) => void;
}

/**
 * One topic on several public Nostr relays. Everything is sent to all of them, because
 * the other side may reach only some, so every message arrives more than once.
 */
export class RelayPool {
  readonly #topic: string;
  readonly #events: RelayPoolEvents;
  readonly #open: (url: string) => Socket;
  readonly #sockets = new Map<string, Socket>();
  readonly #timers = new Set<ReturnType<typeof setTimeout>>();
  /** Lasts as long as this pool, so relays cannot link two matches by it. */
  readonly #signer = schnorr.keygen();
  #closed = false;

  constructor(urls: readonly string[], topic: string, events: RelayPoolEvents, open: (url: string) => Socket) {
    this.#topic = topic;
    this.#events = events;
    this.#open = open;
    for (const url of urls) this.#connect(url, RETRY_MS);
  }

  get online(): boolean {
    return [...this.#sockets.values()].some((s) => s.readyState === OPEN);
  }

  /** Sends to all relays, or only to `url`. */
  async publish(content: string, url?: string): Promise<void> {
    const event = {
      pubkey: hex(this.#signer.publicKey),
      created_at: seconds(),
      kind: kindOf(this.#topic),
      tags: [['x', this.#topic]],
      content,
    };
    const { pubkey, created_at, kind, tags } = event;
    const canonical = encoder.encode(JSON.stringify([0, pubkey, created_at, kind, tags, content]));
    const id = new Uint8Array(await crypto.subtle.digest('SHA-256', canonical));
    const sig = await schnorr.signAsync(id, this.#signer.secretKey);
    const frame = JSON.stringify(['EVENT', { ...event, id: hex(id), sig: hex(sig) }]);
    for (const [at, socket] of this.#sockets) {
      if ((url === undefined || url === at) && socket.readyState === OPEN) socket.send(frame);
    }
  }

  close(): void {
    this.#closed = true;
    for (const timer of this.#timers) clearTimeout(timer);
    for (const socket of this.#sockets.values()) socket.close();
    this.#sockets.clear();
  }

  #connect(url: string, retry: number): void {
    let socket: Socket;
    let next = retry;
    const again = () => {
      if (this.#closed || this.#sockets.get(url) !== socket) return;
      this.#sockets.delete(url);
      this.#events.onClose();
      const timer = setTimeout(() => {
        this.#timers.delete(timer);
        this.#connect(url, Math.min(next * 2, MAX_RETRY_MS));
      }, next);
      this.#timers.add(timer);
    };
    try {
      socket = this.#open(url);
    } catch {
      return; // Not an address this browser accepts. Another try would not change that.
    }
    this.#sockets.set(url, socket);
    socket.onclose = again;
    socket.onopen = () => {
      if (this.#closed) return socket.close();
      const filter = { kinds: [kindOf(this.#topic)], '#x': [this.#topic], since: seconds() - SINCE_SECONDS };
      socket.send(JSON.stringify(['REQ', 'zl', filter]));
      this.#events.onOpen(url);
    };
    socket.onmessage = ({ data }) => {
      if (this.#closed || typeof data !== 'string' || data.length > MAX_EVENT_LENGTH) return;
      let frame: unknown;
      try {
        frame = JSON.parse(data);
      } catch {
        return;
      }
      if (!Array.isArray(frame)) return;
      // The relay ended the subscription. Knock again later, less often each time.
      if (frame[0] === 'CLOSED') return socket.close();
      const content = (frame[2] as { content?: unknown } | undefined)?.content;
      if (frame[0] !== 'EVENT' || typeof content !== 'string') return;
      next = RETRY_MS;
      this.#events.onContent(content);
    };
  }
}

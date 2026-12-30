import type { Invite } from './invite';
import { isRelayId, type RelayOptions, RelayTransport } from './relay';
import { Listeners } from './transport';
import type { PeerChange, Transport, TransportErrorCode, TransportStatus } from './transport';
import { TrysteroTransport, type TrysteroOptions } from './trystero';

/** How long a direct connection may take before the relays step in. */
const GRACE_MS = 6_000;
/** The same, once the relays have been needed in this room. */
const SHORT_GRACE_MS = 1_500;
/** After a direct connection stands, the peer may need a moment to see it too. */
const SETTLE_MS = 5_000;

interface Detour {
  /** Announced to the session. */
  shown: boolean;
  grace: ReturnType<typeof setTimeout> | null;
}

/**
 * Direct connections where the network allows them, public relays where it does not.
 *
 * Both transports run side by side, and the session sees each player once: over the
 * direct connection while there is one, else over the relays. For the session a change
 * is a player who leaves and comes back, which it handles anyway.
 */
export class FallbackTransport implements Transport {
  status: TransportStatus = 'idle';
  readonly #direct: Transport;
  readonly #relay: RelayTransport;
  readonly #messages = new Listeners<[unknown, string]>();
  readonly #statuses = new Listeners<[TransportStatus, TransportErrorCode?]>();
  readonly #changes = new Listeners<[PeerChange]>();
  readonly onMessage = this.#messages.add;
  readonly onStatusChange = this.#statuses.add;
  readonly onPeerChange = this.#changes.add;
  /** Direct peers and since when they are there. */
  readonly #joined = new Map<string, number>();
  /** Direct peers that have already changed to the relays, because their side broke first. */
  readonly #dead = new Set<string>();
  readonly #detours = new Map<string, Detour>();
  #blocked: ReturnType<typeof setTimeout> | null = null;
  #open = false;
  /** The relays have carried messages here, so a direct connection is unlikely. */
  #needed = false;

  constructor(direct: Transport, relay: RelayTransport) {
    this.#direct = direct;
    this.#relay = relay;
    direct.onStatusChange((_, error) => this.#directStatus(error));
    relay.onStatusChange(() => this.#update());
    direct.onPeerChange((change) => this.#directPeer(change));
    relay.onPeerChange((change) => this.#relayPeer(change));
    relay.onHeard((id) => this.#heard(id));
    direct.onMessage((data, id) => this.#directMessage(data, id));
    relay.onMessage((data, id) => this.#relayMessage(data, id));
  }

  get selfId(): string {
    return this.#direct.selfId;
  }

  selfIdFor(peerId: string): string {
    return isRelayId(peerId) ? this.#relay.selfId : this.#direct.selfId;
  }

  isRelayed(peerId: string): boolean {
    return isRelayId(peerId);
  }

  async connect(): Promise<void> {
    this.#open = true;
    this.#set('connecting');
    // The relays tell the peers my direct id, so that comes first.
    const direct = await this.#direct.connect().then(() => true, () => false);
    if (!this.#open) return;
    const relay = await this.#relay.connect().then(() => true, () => false);
    if (!direct && !relay) throw new Error('could not join the room');
  }

  send(data: string, peerId: string): void {
    (isRelayId(peerId) ? this.#relay : this.#direct).send(data, peerId);
  }

  async disconnect(): Promise<void> {
    this.#open = false;
    if (this.#blocked !== null) clearTimeout(this.#blocked);
    this.#blocked = null;
    for (const detour of this.#detours.values()) if (detour.grace !== null) clearTimeout(detour.grace);
    this.#detours.clear();
    this.#joined.clear();
    this.#dead.clear();
    await Promise.allSettled([this.#direct.disconnect(), this.#relay.disconnect()]);
    if (!this.#open) this.#set('closed');
  }

  // --- Status ----------------------------------------------------------------

  #directStatus(error?: TransportErrorCode): void {
    if (!this.#open) return;
    if (error === 'peer-unreachable') return this.#unreachable();
    this.#update();
    // Without a relay the update says that. Without WebRTC the relays still work.
    const covered = error === 'signaling-unavailable' || error === 'transport-error';
    if (error && !covered) this.#statuses.emit(this.status, error);
  }

  /** Not worth a word if the relays can carry the match. */
  #unreachable(): void {
    for (const [id, detour] of this.#detours) if (detour.grace !== null) this.#endGrace(id, detour);
    this.#blocked ??= setTimeout(() => {
      this.#blocked = null;
      if (this.#joined.size === 0 && !this.#anyShown()) this.#statuses.emit(this.status, 'peer-unreachable');
    }, GRACE_MS);
  }

  #update(): void {
    if (!this.#open) return;
    const both = [this.#direct.status, this.#relay.status];
    if (both.includes('online')) this.#set('online');
    else if (both.every((s) => s === 'failed')) this.#set('failed', 'signaling-unavailable');
    else this.#set('connecting');
  }

  #set(status: TransportStatus, error?: TransportErrorCode): void {
    if (status === this.status) return;
    this.status = status;
    this.#statuses.emit(status, error);
  }

  // --- Peers -----------------------------------------------------------------

  #alive(directId: string): boolean {
    return this.#joined.has(directId) && !this.#dead.has(directId);
  }

  #anyShown(): boolean {
    return [...this.#detours.values()].some((d) => d.shown);
  }

  #detoursOf(directId: string): [string, Detour][] {
    return [...this.#detours].filter(([id]) => this.#relay.twinOf(id) === directId);
  }

  #directPeer({ peerId, joined }: PeerChange): void {
    if (!this.#open) return;
    const alive = this.#alive(peerId);
    if (joined) {
      this.#needed = false;
      this.#joined.set(peerId, performance.now());
      this.#dead.delete(peerId);
      for (const [id, detour] of this.#detoursOf(peerId)) this.#hide(id, detour);
      if (!alive) this.#changes.emit({ peerId, joined: true });
      return;
    }
    this.#joined.delete(peerId);
    this.#dead.delete(peerId);
    if (!alive) return;
    this.#changes.emit({ peerId, joined: false });
    // Somebody who closed the page will not answer.
    if (this.#detoursOf(peerId).length > 0) this.#relay.ask();
  }

  #relayPeer({ peerId, joined }: PeerChange): void {
    if (!this.#open) return;
    if (joined) {
      const detour: Detour = { shown: false, grace: null };
      detour.grace = setTimeout(() => this.#endGrace(peerId, detour), this.#needed ? SHORT_GRACE_MS : GRACE_MS);
      this.#detours.set(peerId, detour);
      return;
    }
    const detour = this.#detours.get(peerId);
    if (!detour) return;
    this.#hide(peerId, detour);
    this.#detours.delete(peerId);
  }

  #endGrace(id: string, detour: Detour): void {
    if (detour.grace !== null) clearTimeout(detour.grace);
    detour.grace = null;
    this.#heard(id);
  }

  #heard(id: string): void {
    const detour = this.#detours.get(id);
    if (!detour || detour.grace !== null || this.#alive(this.#relay.twinOf(id))) return;
    this.#show(id, detour);
  }

  #show(id: string, detour: Detour): void {
    if (detour.grace !== null) clearTimeout(detour.grace);
    detour.grace = null;
    if (detour.shown) return;
    detour.shown = true;
    this.#relay.busy = true;
    this.#changes.emit({ peerId: id, joined: true });
  }

  #hide(id: string, detour: Detour): void {
    if (detour.grace !== null) clearTimeout(detour.grace);
    detour.grace = null;
    if (!detour.shown) return;
    detour.shown = false;
    this.#relay.busy = this.#anyShown();
    this.#changes.emit({ peerId: id, joined: false });
  }

  // --- Messages --------------------------------------------------------------

  #directMessage(data: unknown, id: string): void {
    if (!this.#open) return;
    // The peer is back on a connection that never broke on this side.
    if (this.#dead.has(id)) this.#directPeer({ peerId: id, joined: true });
    this.#messages.emit(data, id);
  }

  #relayMessage(data: unknown, id: string): void {
    const detour = this.#detours.get(id);
    if (!this.#open || !detour) return;
    const twin = this.#relay.twinOf(id);
    if (this.#alive(twin)) {
      // On its way before the direct connection stood, or the peer has lost that already.
      if (performance.now() - (this.#joined.get(twin) ?? 0) < SETTLE_MS) return;
      this.#dead.add(twin);
      this.#changes.emit({ peerId: twin, joined: false });
    }
    this.#needed = true;
    this.#show(id, detour);
    this.#messages.emit(data, id);
  }
}

/** What the app uses: WebRTC, and public Nostr relays where a network blocks that. */
export function createFallbackTransport(
  invite: Invite,
  options: TrysteroOptions & Pick<RelayOptions, 'urls'> = {},
): FallbackTransport {
  const direct = new TrysteroTransport(invite, options);
  const { appId, urls } = options;
  const relay = new RelayTransport(invite, {
    ...(appId === undefined ? {} : { appId }),
    ...(urls === undefined ? {} : { urls }),
    twin: () => direct.selfId,
  });
  return new FallbackTransport(direct, relay);
}

import { joinRoom } from 'trystero';
import type { JoinRoomConfig, MessageAction, Room, RoomError, TurnServerConfig } from 'trystero';
import type { Invite } from './invite';
import { Listeners } from './transport';
import type { PeerChange, Transport, TransportErrorCode, TransportStatus } from './transport';

export type { TurnServerConfig };

export interface TrysteroOptions {
  /** Peers meet only when this matches. Change it for a fork with other rules. */
  readonly appId?: string;
  /** TURN servers supplied by the user. None are built in. */
  readonly turnServers?: readonly TurnServerConfig[];
  /** Use only TURN, so that the peer never sees this address. Needs `turnServers`. */
  readonly relayOnly?: boolean;
  /** Signaling relays to use instead of the built-in public list. */
  readonly signalingUrls?: readonly string[];
  /** Another Trystero strategy, for example `joinRoom` from `@trystero-p2p/mqtt`. */
  readonly joinRoom?: (config: JoinRoomConfig, roomId: string) => Room;
}

const MAX_RECEIVE_BYTES = 1024 * 1024;

const ERRORS: Partial<Record<RoomError['code'], TransportErrorCode>> = {
  'relay-failed': 'signaling-unavailable',
  'peer-connect-failed': 'peer-unreachable',
  'decrypt-failed': 'wrong-secret',
};

export class TrysteroTransport implements Transport {
  selfId = '';
  status: TransportStatus = 'idle';
  readonly #invite: Invite;
  readonly #options: TrysteroOptions;
  readonly #messages = new Listeners<[unknown, string]>();
  readonly #statuses = new Listeners<[TransportStatus, TransportErrorCode?]>();
  readonly #peers = new Listeners<[PeerChange]>();
  readonly onMessage = this.#messages.add;
  readonly onStatusChange = this.#statuses.add;
  readonly onPeerChange = this.#peers.add;
  #room: Room | null = null;
  #action: MessageAction<string> | null = null;
  #lastSend: Promise<void> = Promise.resolve();

  constructor(invite: Invite, options: TrysteroOptions = {}) {
    const urls = (options.turnServers ?? []).flatMap((server) => server.urls);
    if (urls.some((url) => !/^turns?:/.test(url))) throw new Error('not a TURN server address');
    if (options.relayOnly && urls.length === 0) throw new Error('relayOnly needs a TURN server');
    this.#invite = invite;
    this.#options = options;
  }

  async connect(): Promise<void> {
    if (this.#room) throw new Error('already connected');
    this.#set('connecting');
    const { appId, turnServers, relayOnly, signalingUrls } = this.#options;
    if (!this.#options.joinRoom && !('RTCPeerConnection' in globalThis)) {
      this.#set('failed', 'transport-error');
      throw new Error('this browser has no WebRTC');
    }
    try {
      const room = (this.#options.joinRoom ?? joinRoom)(
        {
          appId: appId ?? 'zeroluck',
          password: this.#invite.secret,
          // A stored identity would let strangers link the matches of one player.
          identity: 'none',
          maxReceiveBytes: MAX_RECEIVE_BYTES,
          ...(turnServers?.length ? { turnConfig: [...turnServers] } : {}),
          ...(relayOnly ? { rtcConfig: { iceServers: [], iceTransportPolicy: 'relay' } } : {}),
          relayConfig: {
            warnOnRelayFailure: false,
            ...(signalingUrls?.length ? { urls: [...signalingUrls] } : {}),
          },
        },
        this.#invite.roomId,
      );
      this.#room = room;
      room.onError((error) => {
        if (this.#room !== room) return;
        const code = ERRORS[error.code] ?? 'transport-error';
        const fatal = error.code === 'relay-failed' || error.code === 'identity-failed';
        this.#set(fatal ? 'failed' : this.status, code);
      });
      const action = room.makeAction<string>('zl');
      this.#action = action;
      this.selfId = (await room.getSelf()).peerId;
      if (this.#room !== room) return;
      this.#set('online');
      action.onMessage((data, { peerId }) => this.#messages.emit(data, peerId));
      room.onPeerLeave(({ peerId }) => this.#peers.emit({ peerId, joined: false }));
      room.onPeerJoin(
        ({ peerId }) => {
          if (this.status === 'failed') this.#set('online');
          this.#peers.emit({ peerId, joined: true });
        },
        { replay: true },
      );
    } catch (cause) {
      const room = this.#room;
      this.#room = null;
      this.#action = null;
      this.#set('failed', 'transport-error');
      await room?.leave().catch(() => undefined);
      throw new Error('could not join the room', { cause });
    }
  }

  send(data: string, peerId: string): void {
    // A peer that just left rejects the send. The session notices the loss by itself.
    this.#lastSend = (this.#action?.send(data, { target: peerId }) ?? Promise.resolve()).catch(
      () => undefined,
    );
  }

  async disconnect(): Promise<void> {
    const room = this.#room;
    this.#room = null;
    this.#action = null;
    if (room) {
      await Promise.race([this.#lastSend, new Promise((done) => setTimeout(done, 500))]);
      await room.leave();
    }
    this.#set('closed');
  }

  #set(status: TransportStatus, error?: TransportErrorCode): void {
    this.status = status;
    this.#statuses.emit(status, error);
  }
}

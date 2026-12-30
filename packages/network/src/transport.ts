export type Unsubscribe = () => void;

export type TransportStatus = 'idle' | 'connecting' | 'online' | 'failed' | 'closed';

export type TransportErrorCode =
  /** No signaling relay could be reached. */
  | 'signaling-unavailable'
  /** Peers found each other but a direct connection was blocked. TURN may help. */
  | 'peer-unreachable'
  /** Someone in the room uses another invite secret. */
  | 'wrong-secret'
  | 'transport-error';

export interface PeerChange {
  readonly peerId: string;
  readonly joined: boolean;
}

/**
 * Carries text between the peers of one room. It may lose, repeat or reorder
 * messages: the session copes. `peerId` must be authenticated by the transport,
 * because reconnect proofs are bound to it.
 */
export interface Transport {
  /** Valid once `connect` has resolved. */
  readonly selfId: string;
  readonly status: TransportStatus;
  /** My id as this peer knows it, where that differs between peers. */
  selfIdFor?(peerId: string): string;
  /** Messages for this peer go through servers of other people. */
  isRelayed?(peerId: string): boolean;
  connect(): Promise<void>;
  send(data: string, peerId: string): void;
  disconnect(): Promise<void>;
  onMessage(listener: (data: unknown, peerId: string) => void): Unsubscribe;
  /** `error` may come without a status change, when one peer could not be reached. */
  onStatusChange(
    listener: (status: TransportStatus, error?: TransportErrorCode) => void,
  ): Unsubscribe;
  /** Peers already present are reported after `connect`. */
  onPeerChange(listener: (change: PeerChange) => void): Unsubscribe;
}

export class Listeners<A extends unknown[]> {
  readonly #all = new Set<(...args: A) => void>();

  readonly add = (listener: (...args: A) => void): Unsubscribe => {
    const entry = (...args: A) => listener(...args);
    this.#all.add(entry);
    return () => void this.#all.delete(entry);
  };

  emit(...args: A): void {
    for (const listener of [...this.#all]) listener(...args);
  }
}

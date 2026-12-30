import { randomToken } from './crypto';

export interface Invite {
  /** Public name of the room. Signaling relays only ever see a hash of it. */
  readonly roomId: string;
  /** Whoever knows this can enter the room. Never send it to a server or log it. */
  readonly secret: string;
}

export function createInvite(): Invite {
  return { roomId: randomToken(16), secret: randomToken(32) };
}

/**
 * The invite follows `#`, which browsers never send in an HTTP request. `route` is
 * the hash route of the app that opens it, such as `/morris/room`.
 */
export function inviteUrl(page: string, invite: Invite, route = ''): string {
  const url = new URL(page);
  url.hash = `${route}/${invite.roomId}/${invite.secret}`;
  return url.href;
}

/** Accepts a whole link or just `location.hash`. Returns null if it is not an invite. */
export function parseInvite(link: string): Invite | null {
  const hash = link.lastIndexOf('#');
  if (hash < 0) return null;
  const [roomId = '', secret = ''] = link.slice(hash + 1).split('/').slice(-2);
  return /^[\w-]{22}$/.test(roomId) && /^[\w-]{43}$/.test(secret) ? { roomId, secret } : null;
}

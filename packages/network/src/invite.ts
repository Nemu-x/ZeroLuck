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

/** Both values go behind `#`, which browsers never send in an HTTP request. */
export function inviteUrl(page: string, invite: Invite): string {
  const url = new URL(page);
  url.hash = `room=${invite.roomId}&key=${invite.secret}`;
  return url.href;
}

/** Accepts a whole link or just `location.hash`. Returns null if it is not an invite. */
export function parseInvite(link: string): Invite | null {
  const params = new URLSearchParams(link.slice(link.indexOf('#') + 1));
  const roomId = params.get('room') ?? '';
  const secret = params.get('key') ?? '';
  return /^[\w-]{22}$/.test(roomId) && /^[\w-]{43}$/.test(secret) ? { roomId, secret } : null;
}

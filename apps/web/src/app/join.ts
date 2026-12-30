import { updateOnStart } from '../pwa/app';
import { inviteIn, navigate, parseRoute } from './router';
import { rooms } from './services';

/** Goes to the room that a link or a message leads to. False if there is no invite in it. */
export function openInvite(text: string): boolean {
  const link = inviteIn(text);
  if (!link) return false;
  if (link === location.hash) return true;
  navigate(link);
  const route = parseRoute(link);
  const begun = route.name === 'room' && route.invite && rooms.get(route.invite.roomId)?.session;
  // An app that has been open for days may be older than the friend's. Two players need the same version.
  if (!begun) void updateOnStart();
  return true;
}

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, isPlaying } from './app/App';
import { openInvite } from './app/join';
import { href, navigate, parseRoute } from './app/router';
import { rooms } from './app/services';
import './main.css';
import { startOffline, updateOnStart } from './pwa/app';
import { listenForInstall } from './pwa/install';
import { listenForLaunches } from './pwa/launch';

listenForInstall();
listenForLaunches((link) => {
  const { hash } = new URL(link);
  // An invite, or the shortcut in the menu of the icon.
  if (!openInvite(hash) && parseRoute(hash).name === 'games') navigate(href.games);
});

async function begin(): Promise<void> {
  const root = document.getElementById('root');
  if (!root) throw new Error('missing #root');
  const route = parseRoute(location.hash);
  // Two players need the same version, so a match that has not begun takes the new one too.
  const begun = route.name !== 'room' || !route.invite || Boolean(rooms.get(route.invite.roomId)?.session);
  if (!isPlaying(route) || !begun) await updateOnStart();
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  startOffline();
}
void begin();

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, isPlaying } from './app/App';
import { parseRoute } from './app/router';
import { rooms } from './app/services';
import './main.css';
import { startOffline, updateOnStart } from './pwa/app';
import { listenForInstall } from './pwa/install';

listenForInstall();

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

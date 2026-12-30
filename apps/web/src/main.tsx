import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, isPlaying } from './app/App';
import { parseRoute } from './app/router';
import './main.css';
import { startOffline, updateOnStart } from './pwa/app';
import { listenForInstall } from './pwa/install';

listenForInstall();

async function begin(): Promise<void> {
  const root = document.getElementById('root');
  if (!root) throw new Error('missing #root');
  if (!isPlaying(parseRoute(location.hash))) await updateOnStart();
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  startOffline();
}
void begin();

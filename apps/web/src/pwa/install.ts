import { useSyncExternalStore } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
function set(next: InstallPrompt | null): void {
  offer = next;
  for (const listener of listeners) listener();
}

/** Keeps the browser's offer for the settings page, instead of a banner over the game. */
export function listenForInstall(): void {
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    set(event as InstallPrompt);
  });
  addEventListener('appinstalled', () => set(null));
}

export function install(): void {
  void offer?.prompt();
  // An offer works only once. The browser sends another if it was declined.
  set(null);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Whether the page runs in a window of its own, as an app. */
export const isApp = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** How this browser installs the site: by a button, by hand on iPhone and iPad, or not at all. */
export function useInstall(): 'button' | 'ios' | null {
  const available = useSyncExternalStore(subscribe, () => offer !== null);
  if (available) return 'button';
  // Only Safari on iOS and iPadOS has this property. It is true in the installed app.
  return (navigator as { standalone?: boolean }).standalone === false ? 'ios' : null;
}

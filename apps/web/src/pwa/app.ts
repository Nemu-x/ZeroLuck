import { useSyncExternalStore } from 'react';
import type { Answer, Ask } from './messages';

/** False in development and in a build without offline mode. */
declare const __SERVICE_WORKER__: boolean;

export interface AppFiles {
  /** Null when the browser or the build has no offline mode, or it is not ready yet. */
  readonly missing: number | null;
  readonly downloading: boolean;
  readonly failed: boolean;
  /** A new version is on this device and waits. */
  readonly update: boolean;
  /** The update could not start, because another window is open. */
  readonly busy: boolean;
  /** The reader does not want to be told again. */
  readonly later: boolean;
}

let state: AppFiles = {
  missing: null,
  downloading: false,
  failed: false,
  update: false,
  busy: false,
  later: false,
};
const listeners = new Set<() => void>();
function set(change: Partial<AppFiles>): void {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useAppFiles = (): AppFiles => useSyncExternalStore(subscribe, () => state);
export const postponeUpdate = (): void => set({ later: true });

const HOUR_MS = 3_600_000;
const container = (): ServiceWorkerContainer | undefined => navigator.serviceWorker;
const scope = () => new URL('./', document.baseURI).href;
const pause = (ms: number) => new Promise<undefined>((resolve) => setTimeout(resolve, ms, undefined));

/** Undefined if no answer comes. */
function ask(worker: ServiceWorker, message: Ask, patience = 5_000): Promise<Answer | undefined> {
  const { port1, port2 } = new MessageChannel();
  const reply = new Promise<Answer>((resolve) => {
    port1.onmessage = ({ data }: MessageEvent<Answer>) => resolve(data);
  });
  worker.postMessage(message, [port2]);
  return Promise.race([reply, pause(patience)]).finally(() => port1.close());
}

async function registered(): Promise<ServiceWorkerRegistration | undefined> {
  const found = await container()?.getRegistration();
  // A copy of the site in a folder above this one is none of our business.
  return found?.scope === scope() ? found : undefined;
}

/** Changes to the waiting version and loads the page again. Returns only if that was not possible. */
export async function applyUpdate(): Promise<void> {
  const waiting = (await registered())?.waiting;
  if (!waiting) return;
  const switched = new Promise((resolve) => {
    container()?.addEventListener('controllerchange', resolve, { once: true });
  });
  const reply = await ask(waiting, { type: 'activate' });
  if (!reply || reply.busy) return set({ busy: true });
  await Promise.race([switched, pause(5_000)]);
  location.reload();
  await new Promise(() => undefined);
}

const TRIED = 'zeroluck.updated';

/** Before anything is drawn: a version that arrived during the last visit starts now. Never twice in a row. */
export async function updateOnStart(): Promise<void> {
  if (!__SERVICE_WORKER__ || !container()?.controller) return;
  try {
    if (!(await registered())?.waiting || Date.now() - Number(sessionStorage.getItem(TRIED)) < 60_000) return;
    sessionStorage.setItem(TRIED, String(Date.now()));
    await applyUpdate();
    set({ busy: false });
  } catch {
    // Without storage or a worker the page starts as it is.
  }
}

/** Data costs money or is slow. Only Chromium tells. */
export function isThrifty(connection: unknown): boolean {
  const { saveData, type, effectiveType } = (connection ?? {}) as Record<string, unknown>;
  return saveData === true || type === 'cellular' || /2g$/.test(String(effectiveType));
}

async function keep(urls?: readonly string[]): Promise<void> {
  const worker = (await registered())?.active;
  if (!worker) return;
  set({ downloading: true, failed: false });
  const reply = await ask(worker, urls ? { type: 'keep', urls } : { type: 'keep' }, 180_000);
  set({ downloading: false, failed: !reply || reply.failed === true, missing: reply?.missing ?? state.missing });
}

export const downloadAll = (): Promise<void> => keep();

/** Only the caches with the site's files. Saved games and settings live elsewhere. */
async function forgetFiles(): Promise<void> {
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith(`zeroluck ${scope()} `)).map((n) => caches.delete(n)));
}

async function start(sw: ServiceWorkerContainer): Promise<void> {
  if (!__SERVICE_WORKER__) {
    await (await registered())?.unregister();
    if (!sw.controller) await forgetFiles();
    return;
  }
  const registration = await sw.register('./sw.js', { updateViaCache: 'none' });
  const watch = () => {
    // Without an active worker this is the first visit, not an update.
    if (registration.waiting && registration.active) set({ update: true });
  };
  registration.addEventListener('updatefound', () => {
    registration.installing?.addEventListener('statechange', watch);
  });
  watch();

  let checked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - checked < HOUR_MS) return;
    checked = Date.now();
    registration.update().catch(() => undefined);
  });

  await sw.ready;
  const { connection } = navigator as { connection?: unknown };
  // With little data to spend, keep what this visit has already loaded, and the rest when it is used.
  await keep(isThrifty(connection) ? performance.getEntriesByType('resource').map((e) => e.name) : undefined);
  set({ failed: false });
}

/** Starts offline mode once the page itself has loaded. */
export function startOffline(): void {
  const sw = container();
  if (!sw || !import.meta.env.PROD) return;
  const go = () => void start(sw).catch((error: unknown) => console.warn('no offline mode', error));
  if (document.readyState === 'complete') go();
  else addEventListener('load', go, { once: true });
}

/**
 * WebKit remembers that a module could not be loaded, even when the page is loaded
 * again. Only asking the server once more, past every cache, makes it forget.
 */
async function askAgain(): Promise<void> {
  const links = document.querySelectorAll<HTMLLinkElement>('link[rel=modulepreload]');
  const all = Array.from(links, async ({ href }) => (await fetch(href, { cache: 'reload' })).arrayBuffer());
  await Promise.race([Promise.allSettled(all), pause(10_000)]);
}

/** For a page whose files are gone: looks for a newer version before loading again. */
export async function reloadFresh(): Promise<void> {
  try {
    const registration = await registered();
    if (registration) {
      await Promise.race([registration.update(), pause(10_000)]);
      const { installing } = registration;
      if (installing) {
        const done = new Promise((resolve) => installing.addEventListener('statechange', resolve, { once: true }));
        await Promise.race([done, pause(30_000)]);
      }
      await applyUpdate();
    }
  } catch {
    // Offline, most likely.
  }
  await askAgain();
  location.reload();
}

/** Throws the site's files away and loads them again. False without a connection, because then nothing would be left. */
export async function repair(): Promise<boolean> {
  try {
    // A worker does not touch HEAD requests, so this really asks the server.
    if (!(await fetch('./', { method: 'HEAD', cache: 'no-store' })).ok) return false;
  } catch {
    return false;
  }
  await (await registered())?.unregister();
  await forgetFiles();
  location.reload();
  return true;
}

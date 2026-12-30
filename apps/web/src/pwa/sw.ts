import type { Answer, Ask } from './messages';
import { Shelf, type Site } from './shelf';

/** Written in front of this file by the build. */
declare const SITE: Site;

// TypeScript cannot check pages and service workers in one program, so what is used here is described here.
interface Lasting extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface Fetching extends Lasting {
  readonly request: Request;
  respondWith(response: Promise<Response>): void;
}
interface Asking extends Lasting {
  readonly data: Ask;
  readonly ports: readonly MessagePort[];
  readonly source: { readonly id: string } | null;
}
interface ServiceWorkerScope {
  readonly registration: ServiceWorkerRegistration;
  readonly clients: {
    claim(): Promise<void>;
    matchAll(options: object): Promise<readonly { readonly id: string; readonly url: string }[]>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', listener: (event: Lasting) => void): void;
  addEventListener(type: 'fetch', listener: (event: Fetching) => void): void;
  addEventListener(type: 'message', listener: (event: Asking) => void): void;
}
const worker = self as unknown as ServiceWorkerScope;

const { scope } = worker.registration;
const shelf = new Shelf(SITE, scope, caches, (...args) => fetch(...args));

// There is no skipWaiting here: a new version waits until nobody uses the old one, or until it is asked.
worker.addEventListener('install', (event) => event.waitUntil(shelf.install()));

worker.addEventListener('activate', (event) =>
  event.waitUntil(shelf.deleteOlder().then(() => worker.clients.claim())),
);

worker.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const navigation = request.mode === 'navigate';
  const address = shelf.addressOf(request.url, navigation);
  // Whatever is not a file of this version goes to the network untouched.
  if (!address) return;
  event.respondWith(
    shelf.get(address).catch((error: unknown) => {
      // The browser threw the cache away and the site has moved on: a newer page brings its own files.
      if (navigation) return fetch(request);
      throw error;
    }),
  );
});

async function answer({ data, source }: Asking): Promise<Answer> {
  if (data.type === 'activate') {
    const windows = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const busy = windows.some((w) => w.id !== source?.id && w.url.startsWith(scope));
    if (!busy) await worker.skipWaiting();
    return { missing: 0, busy };
  }
  let failed = false;
  if (data.type === 'keep') await shelf.keep(data.urls).catch(() => (failed = true));
  return { missing: await shelf.missingBytes(), failed };
}

worker.addEventListener('message', (event) =>
  event.waitUntil(answer(event).then((reply) => event.ports[0]?.postMessage(reply))),
);

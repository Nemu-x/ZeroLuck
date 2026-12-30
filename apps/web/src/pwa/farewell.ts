// The site built without offline mode ships this as sw.js. Browsers look for a new
// sw.js by themselves, so it reaches everyone who still has a worker. It takes over at
// once, in case the old worker is broken, and removes itself with the last open page.
export {};

interface FarewellEvent extends Event {
  readonly request: Request;
  waitUntil(work: Promise<unknown>): void;
  respondWith(response: Promise<Response>): void;
}
const worker = self as unknown as {
  readonly registration: ServiceWorkerRegistration;
  skipWaiting(): Promise<void>;
  addEventListener(type: string, listener: (event: FarewellEvent) => void): void;
};
const assets = `${worker.registration.scope}assets/`;

worker.addEventListener('install', (event) => event.waitUntil(worker.skipWaiting()));
worker.addEventListener('activate', (event) => event.waitUntil(worker.registration.unregister()));
// Open pages may still need files that the server no longer has. The next page deletes them.
worker.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(assets)) return;
  event.respondWith(
    caches.match(request.url, { ignoreVary: true }).then((kept) => kept ?? fetch(request)),
  );
});

import { createHash } from 'node:crypto';
import { beforeEach, expect, test } from 'vitest';
import { isThrifty } from './app';
import { Shelf, type SiteFile } from './shelf';

const SCOPE = 'https://example.org/play/';
const sha256 = (text: string) => createHash('sha256').update(text).digest('base64');

/** What the server holds, and what was asked of it. */
let server: Map<string, string>;
let asked: string[];
let storage: CacheStorage;

function fakeCaches(): CacheStorage {
  const all = new Map<string, Map<string, Response>>();
  const open = (name: string) => {
    const entries = all.get(name) ?? new Map<string, Response>();
    all.set(name, entries);
    return {
      match: async (url: string) => entries.get(url)?.clone(),
      put: async (url: string, response: Response) => void entries.set(url, response),
      keys: async () => [...entries.keys()].map((url) => ({ url })),
    };
  };
  return {
    open: async (name: string) => open(name),
    keys: async () => [...all.keys()],
    delete: async (name: string) => all.delete(name),
  } as unknown as CacheStorage;
}

/** Checks the integrity like a browser. */
const load = (async (url: string, { integrity }: RequestInit) => {
  asked.push(url.slice(SCOPE.length));
  const body = server.get(url.slice(SCOPE.length));
  if (body === undefined) return new Response('', { status: 404 });
  if (integrity !== `sha256-${sha256(body)}`) throw new TypeError('integrity');
  return new Response(body);
}) as typeof fetch;

/** Deploys a version: files of the last one are gone. */
function deploy(version: string, files: Record<string, string>, later: readonly string[] = []): Shelf {
  server = new Map(Object.entries({ '': files['./'] ?? '', ...files }));
  server.delete('./');
  const list = Object.entries(files).map(
    ([path, body]): SiteFile => [path, sha256(body), body.length, later.includes(path) ? 0 : 1],
  );
  return new Shelf({ version, files: list }, SCOPE, storage, load);
}
const text = async (shelf: Shelf, path: string) => (await shelf.get(SCOPE + path)).text();

beforeEach(() => {
  asked = [];
  storage = fakeCaches();
});

test('installs what is needed and takes the rest when asked', async () => {
  const shelf = deploy('1', { './': 'page', 'assets/a.js': 'aa', 'assets/3d.js': 'ddd' }, ['assets/3d.js']);
  await shelf.install();
  expect(asked.sort()).toEqual(['', 'assets/a.js']);
  expect(await shelf.missingBytes()).toBe(3);
  await shelf.keep([`${SCOPE}assets/3d.js`, 'https://example.org/other.js']);
  expect(await shelf.missingBytes()).toBe(0);
  server.clear();
  expect(await text(shelf, 'assets/3d.js')).toBe('ddd');
  expect(asked).toHaveLength(3);
});

test('an update downloads only what is new, and everything if everything was there', async () => {
  const one = deploy('1', { './': 'page', 'assets/a.js': 'aa', 'assets/3d.js': 'ddd' }, ['assets/3d.js']);
  await one.install();
  await one.keep();
  asked = [];
  const two = deploy('2', { './': 'new page', 'assets/a.js': 'aa', 'assets/3e.js': 'eee' }, ['assets/3e.js']);
  await two.install();
  expect(asked.sort()).toEqual(['', 'assets/3e.js']);
  expect(await two.missingBytes()).toBe(0);
  // Both versions stay whole until the old one is not needed any more.
  expect([await text(one, 'assets/3d.js'), await text(one, '')]).toEqual(['ddd', 'page']);
  await two.deleteOlder();
  expect(await storage.keys()).toEqual([`zeroluck ${SCOPE} 2`]);
});

test('never keeps a file that was not built with this version', async () => {
  const shelf = deploy('2', { './': 'new page', 'assets/a.js': 'aa' });
  server.set('', 'old page');
  server.delete('assets/a.js');
  await expect(shelf.install()).rejects.toThrow('integrity');
  server.set('', 'new page');
  await expect(shelf.install()).rejects.toThrow('404');
  server.set('assets/a.js', 'aa');
  // The page did arrive and is not downloaded again.
  asked = [];
  await shelf.install();
  expect(asked).toEqual(['assets/a.js']);
});

test('leaves copies of the site in other folders alone', async () => {
  await storage.open('zeroluck https://example.org/ 1');
  await storage.open('something else');
  const shelf = deploy('2', { './': 'page' });
  await shelf.install();
  await shelf.deleteOlder();
  expect(await storage.keys()).toHaveLength(3);
});

test('answers only for its own files', () => {
  const shelf = deploy('1', { './': 'page', 'assets/a.js': 'aa', 'licences.html': 'l' });
  const own = (path: string, navigation = false) => shelf.addressOf(SCOPE + path, navigation);
  expect(own('', true)).toBe(SCOPE);
  expect(own('index.html?from=mail#/games', true)).toBe(SCOPE);
  expect(own('licences.html', true)).toBe(`${SCOPE}licences.html`);
  expect(own('assets/a.js')).toBe(`${SCOPE}assets/a.js`);
  for (const path of ['', 'sw.js', 'assets/b.js', 'assets/a.js?x', '../assets/a.js']) expect(own(path)).toBeNull();
  expect(own('nothing', true)).toBeNull();
  expect(shelf.addressOf('https://elsewhere.org/play/assets/a.js', false)).toBeNull();
});

test('spares data where the browser asks for it', () => {
  for (const c of [{ saveData: true }, { type: 'cellular' }, { effectiveType: 'slow-2g' }]) expect(isThrifty(c)).toBe(true);
  for (const c of [undefined, {}, { type: 'wifi', effectiveType: '4g', saveData: false }]) expect(isThrifty(c)).toBe(false);
});

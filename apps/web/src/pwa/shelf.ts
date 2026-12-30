/** Address relative to the site, SHA-256 in base64, compressed size, and whether the site cannot start without it. */
export type SiteFile = readonly [path: string, hash: string, size: number, core: 0 | 1];

export interface Site {
  /** Changes with any file. */
  readonly version: string;
  readonly files: readonly SiteFile[];
}

const COMPLETE = '?complete';

/**
 * The files of one version, in a cache of their own. A file only gets in if it
 * is exactly the one that was built, so a version can never be mixed with
 * another one, a login page of a hotel network or a damaged download.
 */
export class Shelf {
  readonly #site: Site;
  readonly #scope: string;
  readonly #caches: CacheStorage;
  readonly #fetch: typeof fetch;
  readonly #files: ReadonlyMap<string, SiteFile>;
  /** Other copies of the site on the same origin have other scopes. Known to `forgetFiles` too. */
  readonly #prefix: string;
  readonly #name: string;

  constructor(site: Site, scope: string, storage: CacheStorage, load: typeof fetch) {
    this.#site = site;
    this.#scope = scope;
    this.#caches = storage;
    this.#fetch = load;
    this.#files = new Map(site.files.map((file) => [new URL(file[0], scope).href, file]));
    this.#prefix = `zeroluck ${scope} `;
    this.#name = this.#prefix + site.version;
  }

  /** The start page has several addresses. Everything else has exactly one. */
  addressOf(url: string, navigation: boolean): string | null {
    const { origin, pathname, search } = new URL(url);
    const address = origin + pathname;
    if (navigation && (address === this.#scope || address === `${this.#scope}index.html`)) return this.#scope;
    return !search && address !== this.#scope && this.#files.has(address) ? address : null;
  }

  /** From the device, or from the network and then kept. */
  async get(address: string): Promise<Response> {
    const cache = await this.#caches.open(this.#name);
    const kept = await cache.match(address, { ignoreVary: true });
    if (kept) return kept;
    const response = await this.#download(address);
    // A full disk is no reason to fail.
    await cache.put(address, response.clone()).catch(() => undefined);
    return response;
  }

  /** What the site needs to start, and everything if the version before had everything. */
  async install(): Promise<void> {
    const older = await this.#older();
    const complete = await Promise.all(
      older.map(async (name) => (await this.#caches.open(name)).match(this.#scope + COMPLETE)),
    );
    await this.keep(complete.some(Boolean) ? undefined : this.#site.files.filter((f) => f[3]).map((f) => f[0]));
  }

  /** Rejects if anything could not be kept. What did arrive stays. */
  async keep(urls?: readonly string[]): Promise<void> {
    const wanted = urls && new Set(urls.map((url) => new URL(url, this.#scope).href));
    const missing = (await this.#missing()).filter((address) => !wanted || wanted.has(address));
    const cache = await this.#caches.open(this.#name);
    const older = await this.#older();
    const results = await Promise.allSettled(
      missing.map(async (address) => {
        await cache.put(address, (await this.#inherit(address, older)) ?? (await this.#download(address)));
      }),
    );
    const failure = results.find((r) => r.status === 'rejected');
    if (failure) throw failure.reason;
    if ((await this.#missing()).length === 0) await cache.put(this.#scope + COMPLETE, new Response());
  }

  async missingBytes(): Promise<number> {
    return (await this.#missing()).reduce((sum, address) => sum + (this.#files.get(address)?.[2] ?? 0), 0);
  }

  async deleteOlder(): Promise<void> {
    await Promise.all((await this.#older()).map((name) => this.#caches.delete(name)));
  }

  async #missing(): Promise<string[]> {
    const cache = await this.#caches.open(this.#name);
    const kept = new Set((await cache.keys()).map((request) => request.url));
    return [...this.#files.keys()].filter((address) => !kept.has(address));
  }

  async #older(): Promise<string[]> {
    return (await this.#caches.keys()).filter((name) => name.startsWith(this.#prefix) && name !== this.#name);
  }

  /** Names with a hash never change their content, so an update only downloads what is new. */
  async #inherit(address: string, older: readonly string[]): Promise<Response | undefined> {
    if (!this.#isHashed(address)) return undefined;
    for (const name of older) {
      const found = await (await this.#caches.open(name)).match(address, { ignoreVary: true });
      if (found) return found;
    }
    return undefined;
  }

  async #download(address: string): Promise<Response> {
    const hash = this.#files.get(address)?.[1];
    const response = await this.#fetch(address, {
      integrity: `sha256-${hash}`,
      cache: this.#isHashed(address) ? 'default' : 'no-cache',
    });
    if (!response.ok) throw new Error(`${response.status} ${address}`);
    return response;
  }

  readonly #isHashed = (address: string) => address.startsWith(`${this.#scope}assets/`);
}

import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Modules in different chunks. Each notes which build it came from. */
const MARKED = /apps\/web\/src\/(main\.tsx|games\/[\w-]+\/index\.tsx|screens\/RoomScreen\.tsx)$|packages\/board-(kit|morris)-3d\/src\/index\.ts$/;

/** A real production build, told apart by its name and with other hashes in all important chunks. */
export async function buildSite(outDir: string, name: string, offline = true): Promise<void> {
  if (!offline) process.env['OFFLINE'] = 'off';
  try {
    await build({
      root,
      logLevel: 'error',
      build: { outDir, emptyOutDir: true },
      plugins: [
        {
          name: 'mark',
          transform(code, id) {
            const path = id.replaceAll('\\', '/');
            return MARKED.test(path) ? `${code}\n;(globalThis.builds ??= []).push('${name}');` : undefined;
          },
        },
      ],
    });
  } finally {
    delete process.env['OFFLINE'];
  }
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

/** Behaves like GitHub Pages: a folder, ten minutes of caching, and only the files of the last deployment. */
export class Pages {
  readonly requests: string[] = [];
  /** Single files from another build, as while a deployment spreads. */
  readonly mixed = new Map<string, string>();
  #server: Server | null = null;
  #port = 0;

  constructor(public dir: string) {}

  get url(): string {
    return `http://localhost:${this.#port}/some/folder/`;
  }

  async start(): Promise<void> {
    const server = createServer(async (request, response) => {
      const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
      const name = path.replace('/some/folder/', '') || 'index.html';
      this.requests.push(name);
      const file = join(this.mixed.get(name) ?? this.dir, name);
      try {
        if (!path.startsWith('/some/folder/') || !file.startsWith(this.mixed.get(name) ?? this.dir + sep)) throw new Error('outside');
        const body = await readFile(file);
        response.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'text/plain', 'cache-control': 'max-age=600' });
        response.end(request.method === 'HEAD' ? undefined : body);
      } catch {
        response.writeHead(404, { 'content-type': 'text/html' }).end('<h1>404</h1>');
      }
    });
    await new Promise<void>((resolve) => server.listen(this.#port, 'localhost', resolve));
    this.#server = server;
    this.#port = (server.address() as AddressInfo).port;
  }

  /** The network is gone. `start` brings it back at the same address. */
  async stop(): Promise<void> {
    const server = this.#server;
    this.#server = null;
    server?.closeAllConnections();
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  }
}

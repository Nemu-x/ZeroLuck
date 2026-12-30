import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import type { Plugin, Rolldown } from 'vite';
import type { Site, SiteFile } from '../src/pwa/shelf';
import { LICENCES_STYLE, licencesPage } from './licences.ts';
import { manifest } from './manifest.ts';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('base64');

/** A page can open in 2D and without a friend, so these chunks may come later. */
const LATER = /\/(packages\/board-[\w-]+-3d\/|apps\/web\/src\/(online\/|screens\/RoomScreen))/;

/** Commit and its date. Taken from the commit, so that building it again gives the same files. */
function versionOf(): string {
  try {
    return execFileSync('git', ['show', '-s', '--date=format-local:%Y-%m-%d', '--format=%h %cd', '--abbrev=7', 'HEAD'], {
      cwd: at('.'),
      env: { ...process.env, TZ: 'UTC' },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    // An archive without the history.
    return '';
  }
}

/** Everything is forbidden that the site does not do. docs/security.md explains each entry. */
export function policyFor(html: string): string {
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script\s*>/gi)].map(([, code = '']) => `'sha256-${sha256(code)}'`);
  return [
    "default-src 'none'",
    `script-src ${["'self'", "'wasm-unsafe-eval'", ...inline].join(' ')}`,
    "style-src 'self'",
    "img-src 'self'",
    "connect-src 'self' wss:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

/** Chunks the site needs to show every page and play every game on the flat board. */
function coreChunks(bundle: Rolldown.OutputBundle): Set<string> {
  const core = new Set<string>();
  const visit = (name: string) => {
    const chunk = bundle[name];
    if (core.has(name) || chunk?.type !== 'chunk') return;
    core.add(name);
    chunk.imports.forEach(visit);
    for (const next of chunk.dynamicImports) {
      const target = bundle[next];
      const from = target?.type === 'chunk' ? target.facadeModuleId : null;
      if (!from || !LATER.test(from.replaceAll('\\', '/'))) visit(next);
    }
  };
  for (const file of Object.values(bundle)) if (file.type === 'chunk' && file.isEntry && file.name === 'index') visit(file.fileName);
  return core;
}

export interface SiteOptions {
  /** False ships a farewell worker that removes the installed one. See docs/deployment.md. */
  readonly offline: boolean;
}

/** Everything around the app: offline mode, manifests, licences, version and security policy. */
export function site({ offline }: SiteOptions): Plugin {
  const version = versionOf();
  let building = false;
  return {
    name: 'zeroluck-site',
    enforce: 'post',
    config: () => ({ define: { __SERVICE_WORKER__: String(offline) } }),
    configResolved(config) {
      building = config.command === 'build';
    },
    buildStart() {
      if (!building) return;
      const id = at(offline ? '../src/pwa/sw.ts' : '../src/pwa/farewell.ts');
      this.emitFile({ type: 'chunk', id, name: 'sw', fileName: 'sw.js' });
    },
    transformIndexHtml: {
      order: 'post',
      handler(source) {
        // Browsers hash the script with plain line ends, whatever the checkout has.
        const html = source.replace(/\r\n?/g, '\n').replace('%VERSION%', version);
        // The development server adds scripts and styles of its own.
        if (!building) return html;
        const meta = `<meta http-equiv="Content-Security-Policy" content="${policyFor(html)}" />`;
        return html.replace('<meta charset="utf-8" />', `$&\n    ${meta}`);
      },
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const licences = readFileSync(at('../../../THIRD_PARTY_LICENSES.md'), 'utf8');
        const extra = {
          'licences.html': licencesPage(licences, `default-src 'none'; img-src 'self'; style-src 'sha256-${sha256(LICENCES_STYLE)}'; base-uri 'none'; form-action 'none'`),
          'manifest.en.webmanifest': manifest('en'),
          'manifest.ru.webmanifest': manifest('ru'),
        };
        for (const [fileName, source] of Object.entries(extra)) this.emitFile({ type: 'asset', fileName, source });

        const worker = bundle['sw.js'];
        if (worker?.type !== 'chunk') throw new Error('sw.js is missing');
        if (worker.imports.length || worker.exports.length) throw new Error('sw.js must stand alone');
        if (!offline) return;
        const core = coreChunks(bundle);
        const entry = (path: string, data: string | Uint8Array, needed: boolean): SiteFile => [
          path,
          sha256(data),
          gzipSync(data).length,
          needed ? 1 : 0,
        ];
        const files: SiteFile[] = [
          entry('icon.svg', readFileSync(at('../public/icon.svg')), true),
          entry('licences.html', extra['licences.html'], false),
        ];
        for (const file of Object.values(bundle)) {
          const { fileName } = file;
          const data = file.type === 'chunk' ? file.code : file.source;
          if (fileName === 'index.html') files.push(entry('./', data, true));
          else if (fileName.startsWith('assets/')) files.push(entry(fileName, data, file.type === 'asset' || core.has(fileName)));
        }
        files.sort(([a], [b]) => (a < b ? -1 : 1));
        if (!files.some(([path]) => path === './')) throw new Error('index.html is missing');
        const list: Site = { version: sha256(JSON.stringify(files)).slice(0, 12), files };
        worker.code = `const SITE=${JSON.stringify(list)};\n${worker.code}`;
      },
    },
  };
}

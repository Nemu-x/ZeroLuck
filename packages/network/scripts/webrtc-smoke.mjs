// Plays a short match between two headless Chromium contexts over real WebRTC, with
// public Nostr relays for signaling. Needs internet access and, once:
//   pnpm --filter @zeroluck/network exec playwright-core install chromium-headless-shell
// or set SMOKE_CHROMIUM to the path of a Chromium that is already installed.
// `--blocked` keeps WebRTC from finding any route, so that the match has to go through
// the relays, as in a network that blocks direct connections.
// Success on one machine says nothing about two different networks.
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const LIMIT = 45_000;
const MOVES = 12;
const blocked = process.argv.includes('--blocked');
const root = fileURLToPath(new URL('./smoke', import.meta.url));
const report = { ok: false, step: 'starting' };
const began = performance.now();
const since = (from) => Math.round(performance.now() - from);

/** Remembers connections so the report can say which kind of route was used. */
function watchConnections(blocked) {
  const Native = window.RTCPeerConnection;
  window.connections = [];
  window.RTCPeerConnection = class extends Native {
    constructor(config, ...more) {
      // Only TURN is allowed, and there is none.
      super(blocked ? { iceServers: [], iceTransportPolicy: 'relay' } : config, ...more);
      window.connections.push(this);
    }
  };
  // Candidate types only. Addresses never leave the page.
  window.routes = async () => {
    const found = [];
    for (const connection of window.connections) {
      if (connection.connectionState !== 'connected') continue;
      const stats = await connection.getStats();
      for (const s of stats.values()) {
        if (s.type !== 'candidate-pair' || !s.nominated || s.state !== 'succeeded') continue;
        const local = stats.get(s.localCandidateId);
        const remote = stats.get(s.remoteCandidateId);
        found.push(`${local?.candidateType}-${remote?.candidateType}/${local?.protocol}`);
      }
    }
    return found;
  };
}

const state = (page) => page.evaluate(() => window.smoke?.state() ?? null);

async function until(what, check) {
  report.step = what;
  const from = performance.now();
  while (!(await check())) {
    if (since(from) > LIMIT) throw new Error(`timed out: ${what}`);
    await new Promise((done) => setTimeout(done, 100));
  }
  return since(from);
}

let server;
let browser;
const pages = [];
const relays = new Set();
try {
  server = await createServer({ root, configFile: false, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
  await server.listen();
  const { port } = server.httpServer.address();
  browser = await chromium.launch({ headless: true, executablePath: process.env.SMOKE_CHROMIUM });
  report.chromium = browser.version();

  const open = async (url) => {
    const context = await browser.newContext();
    await context.addInitScript(watchConnections, blocked);
    const page = await context.newPage();
    page.on('pageerror', (error) => (report.pageErrors ??= []).push(error.message));
    page.on('websocket', (socket) => {
      const { host } = new URL(socket.url());
      if (host.startsWith('127.')) return;
      socket.on('framereceived', () => relays.add(host));
    });
    pages.push(page);
    await page.goto(url);
    await page.waitForFunction(() => window.smoke, null, { timeout: LIMIT });
    return page;
  };

  const host = await open(`http://127.0.0.1:${port}/`);
  await until('host waits', async () => (await state(host)).status === 'waiting');
  const guest = await open(await host.evaluate(() => window.smoke.link));
  const both = async (check) => (await Promise.all([state(host), state(guest)])).every(check);

  report.pairedMs = await until('peers pair', () => both((s) => s?.status === 'playing'));
  report.routes = await host.evaluate(() => window.routes());
  report.relayed = (await state(host)).relayed;
  if (report.relayed !== blocked) throw new Error('the match took the wrong way');

  const agree = async (ply) => {
    const [a, b] = await Promise.all([state(host), state(guest)]);
    const same = a && b && a.hash === b.hash && a.status === 'playing' && b.status === 'playing';
    return same && a.moves.length === ply && b.moves.length === ply;
  };
  for (let ply = 1; ply <= MOVES; ply++) {
    if (ply === MOVES / 2) {
      const saved = await guest.evaluate(() => window.smoke.save());
      await guest.addInitScript((session) => Object.assign(window, { saved: session }), saved);
      await guest.reload();
      report.reloadMs = await until('guest returns after a reload', () => agree(ply - 1));
    }
    const mover = (await state(host)).myTurn ? host : guest;
    report.step = `move ${ply}`;
    if (!(await mover.evaluate(() => window.smoke.playFirst()))) throw new Error('move refused');
    await until(`move ${ply} arrives`, () => agree(ply));
  }
  await guest.evaluate(() => window.smoke.resign());
  await until('resignation settles', () => both((s) => s.outcome.endsWith(':resignation')));
  report.moves = MOVES;
  await until('latency is measured', async () => (await state(host)).latency !== null);
  report.latencyMs = (await state(host)).latency;

  const third = await open(await host.evaluate(() => window.smoke.link));
  report.thirdPeerRefusedMs = await until(
    'a third peer is refused',
    async () => (await state(third)).reason?.code === 'seat-taken',
  );
  if (!(await both((s) => s.status === 'playing'))) throw new Error('the third peer broke the match');
  await guest.evaluate(() => window.smoke.leave());
  await until('host sees the guest leave', async () => (await state(host)).reason?.code === 'peer-left');

  const lost = await open(`http://127.0.0.1:${port}/?signaling=wss://127.0.0.1:9`);
  report.deadRelayNoticedMs = await until(
    'unreachable signaling is reported',
    async () => (await state(lost)).reason?.code === 'signaling-unavailable',
  );
  Object.assign(report, { ok: true, step: 'done' });
} catch (error) {
  report.error = error.message.split('\n')[0];
  report.states = await Promise.all(
    pages.map((p) => state(p).then((s) => s && { status: s.status, reason: s.reason }, () => null)),
  );
} finally {
  await browser?.close();
  await server?.close();
}
report.signalingRelays = [...relays].sort();
report.totalMs = since(began);
console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);

import { readFile } from 'node:fs/promises';
import { beforeAll, expect, test, vi } from 'vitest';
import { Engine, initEngine } from '@zeroluck/engine';
import { MatchSession } from '../src/index';
import type { GameDefinition } from '../src/index';
import { InMemoryHub, InMemoryTransport } from '../src/memory';

beforeAll(async () => {
  const wasm = await readFile(new URL('../../engine/pkg/wasm_engine_bg.wasm', import.meta.url));
  await initEngine({ module_or_path: wasm });
});

const morris: GameDefinition<Engine> = {
  gameId: 'morris',
  rulesetVersion: '1.0',
  create: (variant) => new Engine('morris', variant),
};

/** Real engine, real Web Crypto and real timers. Only the network is simulated. */
test('plays a complete Morris game, with a reload in the middle', async () => {
  const hub = new InMemoryHub();
  const line = new InMemoryTransport(hub, 'G');
  const host = MatchSession.host({
    transport: new InMemoryTransport(hub, 'H'),
    game: morris,
    variant: 'standard',
  });
  let guest = MatchSession.join({ transport: line, game: morris });
  await host.start();
  await guest.start();
  const wait = { timeout: 10_000, interval: 1 };
  let reloaded = false;
  while (host.getState().outcome === 'ongoing') {
    await vi.waitUntil(() => host.getState().myTurn || guest.getState().myTurn, wait);
    const mover = host.getState().myTurn ? host : guest;
    const { best } = mover.game?.search(3, 5_000, 1_000) ?? {};
    expect(mover.play(best as number)).toBe(true);
    const ply = mover.getState().moves.length;
    if (ply === 20 && !reloaded) {
      reloaded = true;
      const saved: unknown = JSON.parse(JSON.stringify(guest.export()));
      line.drop();
      const transport = new InMemoryTransport(hub, 'G2');
      guest = MatchSession.restore({ transport, game: morris }, saved);
      await guest.start();
    }
    const synced = () => [host, guest].every((s) => s.getState().moves.length === ply);
    await vi.waitUntil(synced, wait);
    expect(guest.game?.stateHash()).toBe(host.game?.stateHash());
  }
  expect(reloaded).toBe(true);
  await vi.waitUntil(() => guest.getState().outcome === host.getState().outcome, wait);
  expect(guest.game?.serialize()).toEqual(host.game?.serialize());
  await host.dispose();
  await guest.dispose();
}, 60_000);

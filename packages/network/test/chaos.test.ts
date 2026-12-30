import { afterAll, afterEach, beforeEach, expect, test } from 'vitest';
import { MatchSession } from '../src/index';
import { InMemoryTransport } from '../src/memory';
import { deterministic, race, realAgain, run, seat } from './helpers';

beforeEach(deterministic);
afterEach(realAgain);

/**
 * Two honest players do random things at random moments while messages get lost,
 * repeated and reordered and tabs drop or reload. They must always end up agreeing.
 */
const seeds = [...Array.from({ length: 150 }, (_, i) => i + 1), 280, 813, 960];
let rounds = 0;
let flags = 0;
afterAll(() => {
  expect(rounds).toBeGreaterThan(1);
  expect(flags).toBeGreaterThan(20);
});

const runs = seeds.flatMap((seed) => [
  { seed, clock: null },
  { seed, clock: { initial: 60, increment: 2 } },
]);
test.each(runs)('chaos seed $seed, clock $clock', async ({ seed, clock }) => {
  let n = seed * 7919;
  const pick = (max: number) => {
    n = (Math.imul(n, 1103515245) + 12345) >>> 0;
    return (n >>> 16) % max;
  };
  const faults = { loss: 0.1, duplication: 0.2, latency: 5, jitter: 40 };
  const table = await seat({ side: 'random', variant: 'ten', clock }, {}, faults, seed);
  const sessions = [table.host, table.guest];
  const lines = [table.hostLine, table.guestLine];
  const saved = ['', ''];
  const watch = (i: number) => {
    const session = sessions[i] as (typeof sessions)[number];
    const save = () => (saved[i] = JSON.stringify(session.export()));
    save();
    session.subscribe(save);
  };
  watch(0);
  watch(1);

  for (let step = 0; step < 250; step++) {
    const i = pick(2);
    const me = sessions[i] as (typeof sessions)[number];
    const line = lines[i] as InMemoryTransport;
    const action = pick(40);
    if (action < 20) me.play(pick(3) + 1);
    else if (action < 23) me.offerDraw();
    else if (action < 27) me.requestUndo();
    else if (action < 34) me.answer(pick(4) > 0);
    else if (action < 37) me.offerRematch();
    else if (action === 37) me.resign();
    else if (action === 38) {
      line.drop();
      await line.connect();
    } else {
      line.drop();
      const transport = new InMemoryTransport(table.hub, `${i}-${step}`);
      sessions[i] = MatchSession.restore({ transport, game: race }, JSON.parse(saved[i] ?? ''));
      lines[i] = transport;
      watch(i);
      await sessions[i]?.start();
    }
    // With a clock somebody sometimes thinks for too long.
    await run(clock && pick(25) === 0 ? 20_000 + pick(50_000) : pick(4) === 0 ? 2500 : pick(60));
    if (me.getState().outcome.endsWith(':time')) flags++;
    rounds = Math.max(rounds, me.getState().round);
  }

  table.hub.faults = { latency: 5 };
  await run(30_000);
  const [host, guest] = sessions.map((s) => s.getState());
  expect(host).toMatchObject({ status: 'playing' });
  expect(guest).toMatchObject({
    status: 'playing',
    round: host?.round,
    moves: host?.moves,
    outcome: host?.outcome,
    side: 1 - (host?.side ?? 0),
  });
  expect(guest?.clock?.lefts).toEqual(host?.clock?.lefts);
  expect(host?.clock?.lefts.length ?? null).toBe(clock && host?.moves.length);
  expect(sessions[1]?.game?.stateHash()).toBe(sessions[0]?.game?.stateHash());
  // Honest players never make each other complain.
  expect(table.hub.sent.filter((s) => s.message.t === 'error')).toEqual([]);
});

import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { MatchSession, PROTOCOL_VERSION } from '../src/index';
import type { MatchState, SessionSnapshot } from '../src/index';
import { InMemoryTransport } from '../src/memory';
import { MAX_MESSAGE_LENGTH, MAX_SYNC_LENGTH } from '../src/messages';
import { deterministic, playing, race, realAgain, run, seat } from './helpers';
import type { Json, RaceGame, Table } from './helpers';

beforeEach(deterministic);
afterEach(realAgain);

type Session = MatchSession<RaceGame>;
const facts = ({ round, moves, outcome, status }: MatchState) => ({ round, moves, outcome, status });

function expectAgreement({ host, guest }: Pick<Table, 'host' | 'guest'>) {
  expect(facts(guest.getState())).toEqual(facts(host.getState()));
  expect(guest.game?.stateHash()).toBe(host.game?.stateHash());
}

async function moves(table: Table, ...codes: number[]) {
  for (const code of codes) {
    const mover = [table.host, table.guest].find((s) => s.getState().myTurn);
    expect(mover?.play(code)).toBe(true);
    await run(20);
  }
}

/** Saves exactly as the app must: synchronously, on every change. */
function autosave(session: Session) {
  const box = { json: JSON.stringify(session.export()) };
  session.subscribe(() => (box.json = JSON.stringify(session.export())));
  return box;
}

async function reload(table: Table, who: 'host' | 'guest', json: string, id: string) {
  const line = who === 'host' ? table.hostLine : table.guestLine;
  line.drop();
  const transport = new InMemoryTransport(table.hub, id);
  const session = MatchSession.restore({ transport, game: race }, JSON.parse(json));
  table[who] = session;
  if (who === 'host') table.hostLine = transport;
  else table.guestLine = transport;
  await session.start();
  return session;
}

describe('pairing', () => {
  test('goes through the documented states and agrees on sides', async () => {
    const hub = (await seat()).hub;
    hub.members.clear();
    const seen: Record<string, string[]> = { host: [], guest: [] };
    const transport = new InMemoryTransport(hub, 'H2');
    const host = MatchSession.host({ transport, game: race, variant: 'ten', side: 1, autoReady: false });
    const guest = MatchSession.join({ transport: new InMemoryTransport(hub, 'G2'), game: race });
    host.subscribe((s) => seen.host?.push(s.status));
    guest.subscribe((s) => seen.guest?.push(s.status));
    expect(host.getState().status).toBe('creating');
    await host.start();
    expect(host.getState().status).toBe('waiting');
    await guest.start();
    await run(100);
    expect(host.getState().status).toBe('connected');
    expect(guest.getState().status).toBe('ready');
    expect(guest.getState().side).toBeNull();
    host.ready();
    await run(50);
    expect(new Set(seen.host)).toEqual(new Set(['waiting', 'negotiating', 'connected', 'playing']));
    expect(new Set(seen.guest)).toEqual(
      new Set(['waiting', 'negotiating', 'connected', 'ready', 'playing']),
    );
    expect([host.getState().side, guest.getState().side]).toEqual([1, 0]);
    expect(guest.getState().matchId).toBe(host.getState().matchId);
  });

  test('a random side is opposite for the two players and not always the same', async () => {
    const sides = new Set<number | null>();
    for (let i = 0; i < 24; i++) {
      const { host, guest } = await playing({ side: 'random' });
      expect((host.getState().side ?? 0) + (guest.getState().side ?? 0)).toBe(1);
      sides.add(host.getState().side);
    }
    expect(sides).toEqual(new Set([0, 1]));
  });

  test('a host that announces another side or seed than it committed to is refused', async () => {
    for (const lie of [{ hostSide: 1 }, { seed: 'A'.repeat(22) }]) {
      const table = await seat();
      table.hub.tamper = (m) => (m.t === 'start' ? { ...m, ...lie } : m);
      await run(100);
      expect(table.guest.getState()).toMatchObject({
        status: 'failed',
        reason: { code: 'side-not-agreed' },
      });
    }
  });

  test.each([
    ['ruleset-version', { ...race, rulesetVersion: '2.0' }],
    ['game-mismatch', { ...race, gameId: 'chess' }],
  ])('stops on %s', async (code, game) => {
    const { host, guest } = await playing({}, { game });
    for (const s of [host, guest]) {
      expect(s.getState()).toMatchObject({ status: 'version-mismatch', reason: { code } });
    }
  });

  test('stops on another protocol version', async () => {
    const table = await seat();
    table.guestLine.drop();
    table.hub.tamper = (m, from) => (from === 'G' ? { ...m, v: 3, extra: true } : m);
    await table.guestLine.connect();
    await run(100);
    expect(table.host.getState()).toMatchObject({
      status: 'version-mismatch',
      reason: { code: 'protocol-version' },
    });
  });

  test('stops on an unknown variant or another starting position', async () => {
    const odd = {
      ...race,
      create: (v: string) => {
        if (v === 'ten') throw new Error('unknown');
        return race.create(v);
      },
    };
    const a = await playing({}, { game: odd });
    expect(a.guest.getState().reason).toEqual({ code: 'unknown-variant', detail: 'ten' });
    const b = await playing({}, { game: { ...race, create: () => race.create('long') } });
    expect(b.host.getState().reason).toEqual({ code: 'initial-state' });
  });
});

describe('play', () => {
  test('keeps both sides in step through turns of several actions', async () => {
    const table = await playing();
    await moves(table, 3, 3, 1);
    expect(table.guest.getState().myTurn).toBe(true);
    await moves(table, 2, 1, 2, 2);
    expectAgreement(table);
    expect(table.host.getState().outcome).toBe('win:0:reached');
    expect(table.host.play(1)).toBe(false);
  });

  test('refuses my own illegal and out-of-turn moves', async () => {
    const { host, guest, hub } = await playing();
    const before = hub.sent.length;
    expect(guest.play(1)).toBe(false);
    expect(host.play(9)).toBe(false);
    expect(host.play(-1)).toBe(false);
    expect(host.play(1.5)).toBe(false);
    expect(hub.sent.length).toBe(before);
  });

  test('a move sent carries its context, and the answer confirms the position', async () => {
    const table = await playing();
    const start = table.host.game?.stateHash();
    await moves(table, 2);
    const move = table.hub.sent.find((s) => s.message.t === 'move')?.message as Json;
    expect(move).toMatchObject({ v: PROTOCOL_VERSION, ply: 0, code: 2, round: 0, prevHash: start });
    expect(move.matchId).toBe(table.host.getState().matchId);
    const ack = table.hub.sent.find((s) => s.from === 'G' && s.message.seq === move.seq && s.message.t === 'ack');
    expect(ack?.message.stateHash).toBe(move.stateHash);
  });

  test('measures latency', async () => {
    const { host } = await playing();
    await run(1000);
    expect(host.getState().latency).toBe(10);
  });

  test.each([1, 2, 3, 4, 5, 6, 7, 8])(
    'survives loss, duplication and reordering (seed %i)',
    async (seed) => {
      const faults = { loss: 0.25, duplication: 0.3, latency: 5, jitter: 60 };
      const table = await seat({}, {}, faults, seed);
      for (let i = 0; i < 400; i++) {
        const mover = [table.host, table.guest].find((s) => s.getState().myTurn);
        mover?.play((i % 3) + 1);
        await run(500);
        const done = [table.host, table.guest].every((s) => s.getState().outcome !== 'ongoing');
        if (done) break;
      }
      await run(5000);
      expectAgreement(table);
      expect(table.host.getState().outcome).toMatch(/^win/);
      expect(table.host.getState().status).toBe('playing');
    },
  );
});

describe('hostile peers', () => {
  const legal = (t: Table, code: number): Json => {
    const { matchId, round, moves: list } = t.guest.getState();
    const next = race.create('ten');
    for (const m of list) next.apply(m);
    const prevHash = next.stateHash();
    next.apply(code);
    return { t: 'move', matchId, round, ply: list.length, code, prevHash, stateHash: next.stateHash(), left: null };
  };

  test.each<[string, (move: Json) => Json]>([
    ['an illegal code', (m) => ({ ...m, code: 7 })],
    ['a wrong resulting hash', (m) => ({ ...m, stateHash: 'bad' })],
    ['a wrong previous hash', (m) => ({ ...m, prevHash: 'bad' })],
    ['a wrong ply', (m) => ({ ...m, ply: 5 })],
    ['another round', (m) => ({ ...m, round: 3 })],
    ['another match', (m) => ({ ...m, matchId: 'other' })],
  ])('rejects %s, then recovers by replay', async (_, spoil) => {
    const table = await playing();
    await moves(table, 1);
    const before = table.host.game?.stateHash();
    table.hub.forge('G', 'H', spoil(legal(table, 2)));
    await run(6);
    expect(table.host.getState().moves).toEqual([1]);
    expect(table.host.game?.stateHash()).toBe(before);
    await run(100);
    expectAgreement(table);
    expect(table.host.getState().status).toBe('playing');
    await moves(table, 2);
    expect(table.host.getState().moves).toEqual([1, 2]);
  });

  test('rejects a move out of turn', async () => {
    const table = await playing();
    table.hub.forge('G', 'H', legal(table, 1));
    await run(100);
    expect(table.host.getState()).toMatchObject({ moves: [], status: 'playing', myTurn: true });
  });

  test('ignores repeated messages and those that skip a number', async () => {
    const table = await playing();
    await moves(table, 1);
    await table.guest.play(3);
    await run(50);
    const sent = table.hub.sent.find((s) => s.from === 'G' && s.message.t === 'move')?.message;
    table.hub.raw('G', 'H', JSON.stringify(sent));
    table.hub.forge('G', 'H', { ...legal(table, 1), seq: 99 });
    await run(50);
    expect(table.host.getState().moves).toEqual([1, 3]);
    expectAgreement(table);
  });

  test('ignores junk, unknown fields and oversized messages', async () => {
    const table = await playing();
    await moves(table, 1);
    const good = legal(table, 1);
    for (const data of ['', '{', 'null', '[]', '{"v":1}', '{"v":1,"t":"toString"}']) {
      table.hub.raw('G', 'H', data);
    }
    table.hub.forge('G', 'H', { ...good, admin: true });
    table.hub.forge('G', 'H', { ...good, code: '1' });
    table.hub.forge('G', 'H', { ...good, prevHash: 'x'.repeat(MAX_MESSAGE_LENGTH) });
    table.hub.raw('G', 'H', ' '.repeat(MAX_SYNC_LENGTH + 1));
    table.hostLine.receive(new Uint8Array(4), 'G');
    await run(50);
    expect(table.host.getState()).toMatchObject({ moves: [1], status: 'playing' });
    await moves(table, 2);
    expectAgreement(table);
  });

  test('gives up on a peer that keeps sending junk', async () => {
    const { host, hub } = await playing();
    for (let i = 0; i < 60; i++) hub.raw('G', 'H', 'junk');
    await run(50);
    expect(host.getState()).toMatchObject({ status: 'failed', reason: { code: 'peer-misbehaving' } });
  });

  test('limits the rate of messages and then carries on', async () => {
    const table = await playing();
    const answers = () => table.hub.types('H').filter((t) => t === 'pong').length;
    const before = answers();
    for (let i = 0; i < 500; i++) table.hub.forge('G', 'H', { t: 'ping', seq: undefined, id: i });
    await run(50);
    expect(answers() - before).toBeLessThanOrEqual(82);
    await run(3000);
    await moves(table, 1, 1);
    expectAgreement(table);
  });

  test('a third peer cannot take a seat or disturb the match', async () => {
    const table = await playing();
    await moves(table, 1);
    const line = new InMemoryTransport(table.hub, 'X');
    const intruder = MatchSession.join({ transport: line, game: race });
    await intruder.start();
    const genuine = table.hub.sent.find((s) => s.from === 'G' && s.message.link)?.message;
    table.hub.raw('X', 'H', JSON.stringify({ ...legal(table, 2), v: PROTOCOL_VERSION, link: genuine?.link, seq: 3 }));
    table.hub.raw('X', 'H', JSON.stringify({ v: PROTOCOL_VERSION, t: 'error', link: genuine?.link, code: 'left' }));
    table.hub.raw('X', 'H', JSON.stringify({ v: 3, t: 'hello' }));
    await run(3000);
    expect(intruder.getState()).toMatchObject({ status: 'failed', reason: { code: 'seat-taken' } });
    expect(table.host.getState()).toMatchObject({ moves: [1], status: 'playing' });
    await moves(table, 2);
    expectAgreement(table);
  });

  test('a passed-on proof from the real player does not help an impostor', async () => {
    const table = await playing();
    await moves(table, 1);
    // X stands between the two: it repeats everything each says to it to the other.
    table.hostLine.drop();
    table.guestLine.drop();
    const mitm = new InMemoryTransport(table.hub, 'X');
    await mitm.connect();
    mitm.onMessage((data, from) => mitm.send(data as string, from === 'H' ? 'G' : 'H'));
    table.hub.tamper = (m, from, to) => (from !== 'X' && to !== 'X' ? null : m);
    await table.hostLine.connect();
    await table.guestLine.connect();
    await run(5000);
    const relayed = table.hub.sent.some((s) => s.from === 'X' && s.to === 'H' && s.message.proof);
    expect(relayed).toBe(true);
    expect(table.host.getState().status).toBe('reconnecting');
    expect(table.host.getState().moves).toEqual([1]);
  });

  test.each<[string, (sync: Json) => Json]>([
    ['moves made in my name', (m) => ({ ...m, moves: [1, 2, 1], stateHash: hash([1, 2, 1]) })],
    ['another history', (m) => ({ ...m, moves: [2], stateHash: hash([2]) })],
    ['an illegal move', (m) => ({ ...m, moves: [1, 9] })],
    ['an undo I never accepted', (m) => ({ ...m, undos: 1, moves: [] })],
    ['a rematch I never accepted', (m) => ({ ...m, round: 1, moves: [] })],
    ['a draw I never accepted', (m) => ({ ...m, drawn: true })],
  ])('never adopts a move list with %s', async (_, spoil) => {
    const table = await playing();
    await moves(table, 1);
    table.hub.tamper = (m, from) => (m.t === 'sync' && from === 'G' ? spoil(m) : m);
    table.guestLine.drop();
    await table.guestLine.connect();
    await run(100);
    expect(table.host.getState()).toMatchObject({
      status: 'failed',
      reason: { code: 'desync' },
      moves: [1],
      outcome: 'ongoing',
    });
  });

  test('a false result is not believed', async () => {
    const table = await playing();
    const { matchId } = table.guest.getState();
    const claim = { t: 'result', matchId, round: 0, outcome: 'win:1:resignation', ply: 0 };
    table.hub.forge('G', 'H', { ...claim, stateHash: hash([]) });
    await run(100);
    expect(table.host.getState()).toMatchObject({ outcome: 'ongoing', status: 'playing' });
  });
});

function hash(codes: number[]): string {
  const game = race.create('ten');
  for (const code of codes) game.apply(code);
  return game.stateHash();
}

describe('reconnecting', () => {
  test('continues after a drop, including a move that was lost with it', async () => {
    const table = await playing();
    await moves(table, 1);
    table.hub.tamper = (m) => (m.t === 'move' ? null : m);
    expect(table.guest.play(2)).toBe(true);
    await run(20);
    table.guestLine.drop();
    expect(table.host.getState().status).toBe('reconnecting');
    expect(table.host.play(1)).toBe(false);
    table.hub.tamper = null;
    await table.guestLine.connect();
    await run(100);
    expectAgreement(table);
    expect(table.host.getState()).toMatchObject({ moves: [1, 2], status: 'playing' });
  });

  test.each(['host', 'guest'] as const)('restores a reloaded %s from plain JSON', async (who) => {
    const table = await playing({ side: 'random' });
    const box = autosave(table[who]);
    await moves(table, 1, 3, 2);
    const side = table[who].getState().side;
    await reload(table, who, box.json, 'again');
    expect(table[who].getState()).toMatchObject({ status: 'reconnecting', side });
    await run(100);
    expectAgreement(table);
    await moves(table, 1);
    expectAgreement(table);
  });

  test('takes a returning player back before the old connection is known to be dead', async () => {
    const table = await playing();
    const box = autosave(table.guest);
    await moves(table, 1);
    table.hub.members.delete('G'); // vanishes without a goodbye
    await reload(table, 'guest', box.json, 'G2');
    await run(1500);
    expectAgreement(table);
    expect(table.host.getState().status).toBe('playing');
  });

  test('a stranger cannot return in place of a player who dropped', async () => {
    const table = await playing();
    const box = autosave(table.guest);
    table.guestLine.drop();
    const stolen = { ...(JSON.parse(box.json) as SessionSnapshot), playerSecret: 'guess' };
    const thief = MatchSession.restore(
      { transport: new InMemoryTransport(table.hub, 'X'), game: race },
      stolen,
    );
    await thief.start();
    await run(3000);
    expect(table.host.getState().status).toBe('reconnecting');
    expect(thief.getState().status).not.toBe('playing');
    await reload(table, 'guest', box.json, 'G2');
    await run(1500);
    expect(table.host.getState().status).toBe('playing');
  });

  test('notices silence and recovers when the line works again', async () => {
    const table = await playing();
    await moves(table, 1);
    table.hub.faults = { loss: 1 };
    await run(25_000);
    expect(table.host.getState().status).toBe('reconnecting');
    table.hub.faults = { latency: 5 };
    await run(3000);
    expectAgreement(table);
    expect(table.host.getState().status).toBe('playing');
  });

  test('a guest lost before the start gives the seat back', async () => {
    const table = await playing({ autoReady: false });
    table.guestLine.drop();
    expect(table.host.getState().status).toBe('waiting');
    const other = MatchSession.join({ transport: new InMemoryTransport(table.hub, 'O'), game: race });
    await other.start();
    await run(100);
    table.host.ready();
    await run(100);
    expect(other.getState().status).toBe('playing');
  });

  test('a guest that missed the start message still gets in', async () => {
    const table = await seat();
    const box = autosave(table.guest);
    table.hub.tamper = (m) => (m.t === 'start' ? null : m);
    await run(200);
    expect(table.host.getState().status).toBe('playing');
    table.hub.tamper = null;
    await reload(table, 'guest', box.json, 'G2');
    await run(200);
    expectAgreement(table);
    expect(table.guest.getState()).toMatchObject({ status: 'playing', side: 1 });
  });

  test('a late hello from an earlier attempt does not break the current link', async () => {
    const table = await playing();
    await moves(table, 1);
    const hello = () =>
      table.hub.sent.findLast((s) => s.from === 'H' && s.message.t === 'hello')?.message;
    const old = hello();
    table.hub.forge('G', 'H', { t: 'resign', round: 9, ply: 0 }); // makes the host relink
    await run(100);
    expect(hello()?.nonce).not.toBe(old?.nonce);
    const before = table.hub.types('G').filter((t) => t === 'hello').length;
    table.hub.raw('H', 'G', JSON.stringify(old));
    await run(100);
    expect(table.hub.types('G').filter((t) => t === 'hello')).toHaveLength(before);
    expect(table.host.getState().status).toBe('playing');
    expectAgreement(table);
  });

  test('rejects damaged snapshots', async () => {
    const { host } = await playing();
    const good = host.export();
    const transport = new InMemoryTransport((await seat()).hub, 'Z');
    const bad = [null, {}, { ...good, moves: [9] }, { ...good, extra: 1 }, { ...good, peerSecret: null }, { ...good, rulesetVersion: '9' }];
    for (const snapshot of bad) {
      expect(() => MatchSession.restore({ transport, game: race }, snapshot)).toThrow();
    }
  });

  test('reports a deliberate leave and unreachable relays', async () => {
    const table = await playing();
    const left = table.guest.leave();
    await run(50);
    await left;
    expect(table.guest.getState().status).toBe('disconnected');
    expect(table.host.getState()).toMatchObject({
      status: 'reconnecting',
      reason: { code: 'peer-left' },
    });
    table.hostLine.setStatus('failed', 'signaling-unavailable');
    expect(table.host.getState()).toMatchObject({
      status: 'failed',
      reason: { code: 'signaling-unavailable' },
    });
    const again = table.host.reconnect();
    await run(50);
    await again;
    expect(table.host.getState().status).toBe('reconnecting');
  });
});

describe('ending and offers', () => {
  test('resignation, also when it crosses a move', async () => {
    const table = await playing();
    await moves(table, 1);
    table.guest.play(1);
    table.host.resign();
    expect(table.host.getState()).toMatchObject({ resigning: true, outcome: 'ongoing' });
    await run(50);
    expectAgreement(table);
    expect(table.host.getState()).toMatchObject({ outcome: 'win:1:resignation', resigning: false });
    expect(table.host.getState().moves).toEqual([1, 1]);
  });

  test('two resignations at once are a draw', async () => {
    const table = await playing();
    table.host.resign();
    table.guest.resign();
    await run(50);
    expectAgreement(table);
    expect(table.host.getState().outcome).toBe('draw:mutual-resignation');
  });

  test('a winning move beats a resignation it crosses', async () => {
    const table = await playing();
    await moves(table, 2, 2, 2, 2, 1);
    table.guest.play(1);
    table.host.resign();
    await run(50);
    expectAgreement(table);
    expect(table.host.getState().outcome).toBe('win:1:reached');
  });

  test('draw: accept, decline, and lapse on a move', async () => {
    const table = await playing();
    expect(table.host.offerDraw()).toBe(true);
    expect(table.host.offerDraw()).toBe(false);
    await run(20);
    table.guest.answer(false);
    await run(20);
    expect(table.host.getState()).toMatchObject({ offer: null, declined: 'draw' });

    table.host.offerDraw();
    await moves(table, 1);
    expect(table.guest.getState().offer?.kind).toBe('draw');
    await moves(table, 1);
    expect(table.guest.getState().offer).toBeNull();
    expect(table.host.getState().offer).toBeNull();

    table.host.offerDraw();
    await run(20);
    table.guest.answer(true);
    expect(table.host.play(1)).toBe(true); // crosses the acceptance
    await run(50);
    expectAgreement(table);
    expect(table.host.getState().outcome).toBe('draw:agreement');
    expect(table.host.getState().moves).toEqual([1, 1, 1]);
  });

  test('an offer that crosses a move is dropped on both sides', async () => {
    const table = await playing();
    await moves(table, 1);
    table.host.offerDraw();
    table.guest.play(1);
    await run(50);
    expect(table.host.getState().offer).toBeNull();
    expect(table.guest.getState().offer).toBeNull();
    expectAgreement(table);
  });

  test('crossing draw offers agree, crossing undo and draw leave the host offer', async () => {
    const a = await playing();
    a.host.offerDraw();
    a.guest.offerDraw();
    await run(50);
    expectAgreement(a);
    expect(a.host.getState().outcome).toBe('draw:agreement');

    const b = await playing();
    await moves(b, 1, 1);
    b.host.requestUndo();
    b.guest.offerDraw();
    await run(50);
    expect(b.host.getState().offer).toMatchObject({ kind: 'undo', from: 'me' });
    expect(b.guest.getState().offer).toMatchObject({ kind: 'undo', from: 'peer' });
  });

  test('undo goes back to the start of my turn', async () => {
    const table = await playing();
    expect(table.host.requestUndo()).toBe(false);
    await moves(table, 1, 1, 3, 3, 1, 2);
    table.host.requestUndo();
    await run(20);
    expect(table.guest.getState().offer).toMatchObject({ kind: 'undo', toPly: 2 });
    table.guest.answer(true);
    await run(50);
    expectAgreement(table);
    expect(table.host.getState()).toMatchObject({ moves: [1, 1], myTurn: true, status: 'playing' });
    await moves(table, 2, 2);
    expectAgreement(table);
  });

  test('rematch swaps sides, repeatedly', async () => {
    const table = await playing();
    expect(table.host.offerRematch()).toBe(false);
    table.host.resign();
    await run(50);
    table.guest.offerRematch();
    await run(20);
    table.host.answer(true);
    await run(50);
    expectAgreement(table);
    expect(table.host.getState()).toMatchObject({ round: 1, side: 1, moves: [], outcome: 'ongoing' });
    await moves(table, 1, 2);
    table.guest.resign();
    await run(50);
    table.host.offerRematch();
    table.guest.offerRematch();
    await run(50);
    expectAgreement(table);
    expect(table.host.getState()).toMatchObject({ round: 2, side: 0 });
  });

  test.each(['draw', 'undo', 'rematch'] as const)(
    'an accepted %s whose confirmation is lost is settled after a reload',
    async (kind) => {
      const table = await playing();
      const box = autosave(table.guest);
      await moves(table, 1, 1);
      if (kind === 'rematch') {
        table.guest.resign();
        await run(50);
        table.host.offerRematch();
      } else if (kind === 'undo') table.host.requestUndo();
      else table.host.offerDraw();
      await run(50);
      table.hub.tamper = (m) => (m.t === 'commit' || m.t === 'result' ? null : m);
      table.guest.answer(true);
      await run(50);
      expect(table.guest.getState().offer?.accepted).toBe(true);
      table.hub.tamper = null;
      await reload(table, 'guest', box.json, 'G2');
      await run(200);
      expectAgreement(table);
      const { round, outcome, moves: list, status } = table.host.getState();
      expect(status).toBe('playing');
      if (kind === 'draw') expect(outcome).toBe('draw:agreement');
      if (kind === 'undo') expect(list).toEqual([]);
      if (kind === 'rematch') expect(round).toBe(1);
    },
  );

  test('resigning right after an unseen rematch confirmation still counts', async () => {
    const table = await playing();
    const box = autosave(table.guest);
    table.guest.resign();
    await run(50);
    table.host.offerRematch();
    await run(20);
    table.hub.tamper = (m) => (m.t === 'commit' || m.t === 'resign' ? null : m);
    table.guest.answer(true);
    await run(20);
    expect(table.host.resign()).toBe(true);
    table.hub.tamper = null;
    await reload(table, 'guest', box.json, 'G2');
    await run(200);
    expectAgreement(table);
    expect(table.guest.getState()).toMatchObject({ round: 1, outcome: 'win:0:resignation' });
  });

  test('a resignation made just before a drop still counts', async () => {
    const table = await playing();
    const box = autosave(table.guest);
    table.hub.tamper = (m) => (m.t === 'resign' ? null : m);
    table.guest.resign();
    await run(20);
    table.hub.tamper = null;
    await reload(table, 'guest', box.json, 'G2');
    await run(200);
    expectAgreement(table);
    expect(table.host.getState().outcome).toBe('win:0:resignation');
  });
});

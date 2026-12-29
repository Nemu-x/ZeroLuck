import { expect, test } from 'vitest';
import type { JoinRoomConfig, Room, RoomError } from 'trystero';
import { createInvite } from '../src/index';
import type { PeerChange, TransportErrorCode, TransportStatus } from '../src/index';
import { TrysteroTransport } from '../src/trystero';

/** Checks how we use Trystero, not that Trystero works. See scripts/webrtc-smoke.mjs. */
function fakeRoom() {
  type Handler = (...args: never[]) => unknown;
  const on: Record<string, Handler> = {};
  const listen = (name: string) => (handler: Handler) => {
    on[name] = handler;
    return () => void (on[name] = () => undefined);
  };
  const sent: unknown[] = [];
  let config: JoinRoomConfig | null = null;
  let left = 0;
  const room = {
    getSelf: async () => ({ peerId: 'me' }),
    onError: listen('error'),
    onPeerJoin: listen('join'),
    onPeerLeave: listen('leave'),
    makeAction: () => ({
      send: async (data: unknown, options: unknown) => {
        sent.push([data, options]);
        throw new Error('peer is gone');
      },
      onMessage: listen('message'),
    }),
    leave: async () => void left++,
  } as unknown as Room;
  return {
    join: (c: JoinRoomConfig) => {
      config = c;
      return room;
    },
    emit: (name: string, ...args: unknown[]) => on[name]?.(...(args as never[])),
    sent,
    config: () => config as JoinRoomConfig | null,
    left: () => left,
  };
}

test('maps Trystero to the transport interface', async () => {
  const fake = fakeRoom();
  const invite = createInvite();
  const line = new TrysteroTransport(invite, { joinRoom: fake.join });
  const statuses: [TransportStatus, TransportErrorCode?][] = [];
  const peers: PeerChange[] = [];
  const messages: unknown[] = [];
  line.onStatusChange((...s) => statuses.push(s));
  line.onPeerChange((p) => peers.push(p));
  const off = line.onMessage((...m) => messages.push(m));

  await line.connect();
  expect(line.selfId).toBe('me');
  expect(fake.config()).toMatchObject({ password: invite.secret, identity: 'none' });
  expect(fake.config()).not.toHaveProperty('turnConfig');

  fake.emit('join', { peerId: 'p' });
  fake.emit('message', 'hi', { peerId: 'p' });
  off();
  fake.emit('message', 'unheard', { peerId: 'p' });
  fake.emit('leave', { peerId: 'p' });
  line.send('data', 'p');
  fake.emit('error', { code: 'peer-connect-failed' } as RoomError);
  fake.emit('error', { code: 'relay-failed' } as RoomError);
  await line.disconnect();

  expect(peers).toEqual([
    { peerId: 'p', joined: true },
    { peerId: 'p', joined: false },
  ]);
  expect(messages).toEqual([['hi', 'p']]);
  expect(fake.sent).toEqual([['data', { target: 'p' }]]);
  expect(fake.left()).toBe(1);
  expect(statuses).toEqual([
    ['connecting', undefined],
    ['online', undefined],
    ['online', 'peer-unreachable'],
    ['failed', 'signaling-unavailable'],
    ['closed', undefined],
  ]);
});

test('passes on TURN settings and refuses useless ones', async () => {
  const fake = fakeRoom();
  const turnServers = [{ urls: 'turn:turn.example.org:3478', username: 'u', credential: 'c' }];
  const options = { joinRoom: fake.join, turnServers, relayOnly: true };
  await new TrysteroTransport(createInvite(), options).connect();
  expect(fake.config()).toMatchObject({
    turnConfig: turnServers,
    rtcConfig: { iceTransportPolicy: 'relay' },
  });
  expect(() => new TrysteroTransport(createInvite(), { relayOnly: true })).toThrow();
  const http = [{ urls: 'https://example.org' }];
  expect(() => new TrysteroTransport(createInvite(), { turnServers: http })).toThrow();
});

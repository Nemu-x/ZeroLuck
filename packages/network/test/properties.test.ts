import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { createInvite, inviteUrl, parseInvite } from '../src/index';
import { parseMessage, PROTOCOL_VERSION } from '../src/messages';

const token = fc.stringMatching(/^[\w-]{1,64}$/);
const count = fc.nat(0xffff_ffff);
const move = fc.record(
  {
    v: fc.constant(PROTOCOL_VERSION),
    t: fc.constant('move'),
    link: token,
    seq: count,
    matchId: token,
    round: count,
    ply: fc.nat(8192),
    code: count,
    prevHash: token,
    stateHash: token,
    left: fc.option(count),
  },
  { noNullPrototype: true },
);

test('a proper message is read as it is', () => {
  fc.assert(
    fc.property(move, (message) => {
      expect(parseMessage(JSON.stringify(message))).toEqual({ ok: true, message });
    }),
  );
});

test('a message with a missing, an extra or a wrong field is refused', () => {
  const wrong = fc.oneof(fc.boolean(), fc.array(fc.nat()), fc.constant(-1), fc.double({ min: 0.1, max: 0.9 }));
  fc.assert(
    fc.property(move, fc.constantFrom(...(['link', 'seq', 'round', 'ply', 'code', 'stateHash', 'left'] as const)), wrong, (message, key, junk) => {
      const missing = Object.fromEntries(Object.entries(message).filter(([k]) => k !== key));
      for (const bad of [missing, { ...message, extra: junk }, { ...message, [key]: junk }]) {
        expect(parseMessage(JSON.stringify(bad)).ok).toBe(false);
      }
    }),
  );
});

test('nothing a stranger sends makes the reader throw', () => {
  const kinds = fc.constantFrom('hello', 'sync', 'move', 'error', '__proto__', 'constructor', 'toString');
  const almost = fc
    .tuple(kinds, fc.dictionary(fc.string(), fc.jsonValue()))
    .map(([t, rest]) => JSON.stringify({ ...rest, v: PROTOCOL_VERSION, t }));
  fc.assert(
    fc.property(fc.oneof(fc.anything(), fc.string(), fc.json(), almost), (data) => {
      expect(parseMessage(data).ok).toBe(false);
    }),
    { numRuns: 2000 },
  );
});

test('an invite survives any page address, and nothing else is one', () => {
  fc.assert(
    fc.property(fc.webUrl({ withFragments: true, withQueryParameters: true }), (page) => {
      const invite = createInvite();
      expect(parseInvite(inviteUrl(page, invite, '/hex/room'))).toEqual(invite);
      expect(parseInvite(page)).toBeNull();
    }),
  );
  fc.assert(fc.property(fc.string({ unit: 'binary' }), (text) => void parseInvite(text)));
});

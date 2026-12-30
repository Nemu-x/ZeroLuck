import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { type GameRecord, parseRecord, versioned } from '../src/index';

const name = fc.stringMatching(/^[a-z0-9][a-z0-9.-]{0,31}$/);
const code = fc.nat(0xffff_ffff);
const time = fc.nat(8.64e15);
const human = fc.constant({ kind: 'human' } as const);
const computer = fc.record({ kind: fc.constant('computer' as const), level: fc.constantFrom(1, 2, 3, 4, 5) });
const remote = fc.constant({ kind: 'remote' } as const);
const seats = fc.oneof(
  fc.tuple(fc.oneof(human, computer), fc.oneof(human, computer)),
  fc.tuple(human, remote),
  fc.tuple(remote, human),
);
const result = fc.option(
  fc.record({ winner: fc.constantFrom(0, 1, null), reason: fc.stringMatching(/^[a-z-]{1,20}$/) }),
);

/** Any record this version could write. */
const record: fc.Arbitrary<GameRecord> = fc.array(code, { maxLength: 40 }).chain((moves) => {
  const each = <T>(of: fc.Arbitrary<T>, more = 0) =>
    fc.array(of, { minLength: moves.length + more, maxLength: moves.length + more });
  const clock = fc.record({
    control: fc.record({ initial: fc.integer({ min: 60, max: 10_800 }), increment: fc.nat(60) }),
    lefts: each(code),
    left: fc.tuple(code, code),
  });
  const analysis = fc.record({
    v: fc.constant(1 as const),
    nodes: code,
    shares: each(fc.nat(1000), 1),
    best: each(fc.option(code), 1),
  });
  return fc
    .record(
      {
        id: fc.stringMatching(/^[\w-]{1,64}$/),
        game: name,
        rules: name,
        variant: name,
        seats,
        moves: fc.constant(moves),
        result,
        startedAt: time,
        updatedAt: time,
        clock,
        opening: fc.record({ seed: code, plies: fc.nat(moves.length) }),
        takenBack: fc.constant(true as const),
        helped: fc.constant(true as const),
        analysis,
      },
      {
        requiredKeys: ['id', 'game', 'rules', 'variant', 'seats', 'moves', 'result', 'startedAt', 'updatedAt'],
        noNullPrototype: true,
      },
    )
    // Only finished games have an analysis.
    .map(({ analysis: judged, ...rest }) =>
      versioned((judged && rest.result ? { ...rest, analysis: judged } : rest) as Omit<GameRecord, 'v'>),
    );
});

test('every record survives being written and read', () => {
  fc.assert(
    fc.property(record, (saved) => {
      expect(parseRecord(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    }),
    { numRuns: 500 },
  );
});

test('a record with one wrong value is refused, or read without it', () => {
  fc.assert(
    fc.property(record, fc.nat(), fc.jsonValue(), (saved, at, junk) => {
      const keys = Object.keys(saved);
      // As a file would hold it, where -0 is 0.
      const wrong = JSON.parse(JSON.stringify(junk));
      const parsed = parseRecord({ ...saved, [keys[at % keys.length] as string]: wrong });
      // Whatever was accepted is a proper record itself.
      if (parsed) expect(parseRecord(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
    }),
    { numRuns: 2000 },
  );
});

test('nothing makes the reader throw', () => {
  fc.assert(fc.property(fc.anything(), (x) => void parseRecord(x)), { numRuns: 1000 });
});

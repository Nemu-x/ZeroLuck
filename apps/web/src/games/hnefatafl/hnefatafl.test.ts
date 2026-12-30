import { Engine } from '@zeroluck/engine';
import { beforeAll, expect, test } from 'vitest';
import { startEngine } from '../../test/engine';
import { stateOf } from './lessons';
import { at } from './points';
import { PICTURES } from './pictures';

beforeAll(startEngine);

/** What the rules say happens in each picture, `taken` by square. */
test.each([
  ['capture', 'ongoing', 'd5'],
  ['hostile', 'ongoing', 'b1'],
  ['wall', 'ongoing', 'd1 e1 f1'],
  ['king', 'win:0:captured', 'd7'],
] as const)('the picture of "%s" shows what it says', (key, outcome, taken) => {
  const [attackers, defenders, king, step] = PICTURES[key];
  const engine = Engine.fromBytes('hnefatafl', stateOf(attackers, defenders, king, 0));
  const [from, to] = step.split(' ');
  const code = [...engine.legalMoves()].find((c) => engine.notation(c) === `${from}-${to}`);
  const before = engine.view();
  expect(engine.apply(code as number)).toBe(true);
  expect(engine.outcome).toBe(outcome);
  const after = engine.view();
  const gone = [...before.keys()].filter((p) => before[p] && !after[p] && p !== at(from as string)[0]);
  expect(gone).toEqual(at(taken).sort((a, b) => a - b));
});

test.each([
  ['ring', 'win:0:encircled'],
  ['fort', 'win:1:fort'],
] as const)('the picture of "%s" is the end of the game', (key, outcome) => {
  const [attackers, defenders, king] = PICTURES[key];
  expect(Engine.fromBytes('hnefatafl', stateOf(attackers, defenders, king, 0)).outcome).toBe(outcome);
});

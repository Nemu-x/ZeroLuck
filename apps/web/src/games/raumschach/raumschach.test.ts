import { Engine } from '@zeroluck/engine';
import { beforeAll, expect, test } from 'vitest';
import { choicesOf, EMPTY_HAND, tap } from '../../play/hand';
import { openLesson } from '../../play/lesson';
import { startEngine } from '../../test/engine';
import raumschach from '.';
import { LESSONS, stateOf } from './lessons';
import { PICTURES, reachOf } from './pictures';
import { LAYOUT, POINT_NAMES } from './points';

beforeAll(startEngine);

const cell = (name: string) => POINT_NAMES.indexOf(name);
const sorted = (cells: Iterable<number>) => [...new Set(cells)].sort((a, b) => a - b);

/** Where the engine lets the piece on `from` go. The kings stand out of the way, and a pawn keeps the game from being a draw. */
function legalFrom(white: string, black: string, from: string): number[] {
  const engine = Engine.fromBytes('raumschach', stateOf(white, black));
  return sorted([...engine.legalMoves()].filter((code) => (code & 127) === cell(from)).map((code) => (code >> 7) & 127));
}

test.each([
  ['rook', 'R'],
  ['bishop', 'B'],
  ['unicorn', 'U'],
  ['knight', 'N'],
] as const)('the picture of the %s shows its moves', (key, letter) => {
  expect(legalFrom(`KAa2 PAb4 ${letter}Cc3`, 'KEe4', 'Cc3')).toEqual(sorted(PICTURES[key].marks));
});

test('the pictures of king, pawn and promotion show their moves', () => {
  expect(legalFrom('KCc3 PAb4', 'KEa1', 'Cc3').length).toBeGreaterThan(20);
  expect(PICTURES.queen.marks).toHaveLength(26);
  expect(reachOf(6, cell('Cc3')).length).toBe(2 * 26);
  expect(legalFrom('KAa1 PBc2', 'KEe5 PBb3 PBd3 PCb2 PCd2 PCc3', 'Bc2')).toEqual(sorted(PICTURES.pawn.marks));
  expect(legalFrom('KAa1 PDb5', 'KEe3', 'Db5')).toEqual(PICTURES.promotion.marks);
});

test('the levels keep their places when the board is turned', () => {
  for (const point of LAYOUT.points) {
    const partner = point - (point % 25) + 24 - (point % 25);
    expect(LAYOUT.spot(point, true)).toEqual(LAYOUT.spot(partner, false));
  }
});

test('a pawn asks what it should become', () => {
  const lesson = raumschach.lessons[LESSONS.findIndex(({ id }) => id === 'promotion')];
  const { current } = openLesson(raumschach, lesson as (typeof raumschach.lessons)[number]);
  const [from, to] = [cell('Da5'), cell('Ea5')];
  expect(choicesOf(raumschach, current, { ...EMPTY_HAND, picked: [from] })).toEqual([]);
  const asked = tap(raumschach, current, { ...EMPTY_HAND, picked: [from] }, to);
  expect(asked).toMatchObject({ type: 'hold', hand: { picked: [from, to] } });
  const hand = { ...EMPTY_HAND, picked: [from, to] };
  const choices = choicesOf(raumschach, current, hand);
  expect(choices.map(({ label }) => label)).toEqual(['become.6', 'become.5', 'become.2', 'become.3', 'become.4']);
  expect(tap(raumschach, current, hand, choices[0]?.point as number)).toMatchObject({ type: 'play' });
  expect(tap(raumschach, current, hand, cell('Aa1'))).toMatchObject({ type: 'refuse', hand: { notice: 'become' } });
  expect(tap(raumschach, current, hand, to)).toMatchObject({ type: 'hold', hand: { picked: [from] } });
});

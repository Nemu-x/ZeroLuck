import { analysisLimit, Engine } from '@zeroluck/engine';
import type { Analysis } from '@zeroluck/storage';
import { beforeAll, describe, expect, test } from 'vitest';
import { GAMES } from '../games';
import { allGames, dice, startEngine } from '../test/engine';
import { markOf, standingOf, stretchesOf, turningPoints } from './analysis';
import type { Game } from './definition';
import { freshHand, tap } from './hand';
import { notationOf, Timeline } from './timeline';

let games: Map<string, Game>;
beforeAll(async () => {
  await startEngine();
  games = await allGames();
});

const lineOf = (id: string, moves: readonly number[]) => {
  const game = games.get(id) as Game;
  return { game, line: Timeline.replay(game, game.variants[0], moves) as Timeline };
};

test('words follow the numbers, and certainty is only for proofs', () => {
  expect([500, 599, 600, 700, 850, 999, 1000].map((s) => standingOf(s).edge)).toEqual([
    'even',
    'even',
    'slight',
    'clear',
    'much',
    'much',
    'forced',
  ]);
  expect(standingOf(1)).toEqual({ edge: 'much', side: 1 });
  expect(standingOf(0)).toEqual({ edge: 'forced', side: 1 });
});

describe('turning points', () => {
  const analysis = (shares: number[], best: (number | null)[]): Analysis => ({ v: 1, nodes: 1, shares, best });
  // Nobody closes a mill here, so every move is a turn.
  const moves = [0, 1, 3, 5, 9];

  test('are turns that cost their player something and that the engine would not have played', () => {
    const { game, line } = lineOf('morris', moves);
    const points = turningPoints(
      game,
      line.plies,
      // Costs: 0 by the first player's own best move, 300, nothing, a gain, 150.
      analysis([500, 300, 620, 610, 600, 430], [0, 9, 9, 9, 10, 7]),
    );
    expect(points.map((p) => [p.ply, p.player, p.before.edge, p.after.edge])).toEqual([
      [1, 1, 'clear', 'slight'],
      [4, 0, 'slight', 'even'],
    ]);
  });

  test('a turn of several actions counts once, from the first action that was wrong', () => {
    const { game, line } = lineOf('morris', [0, 8, 1, 9, 2, captures()[0] as number]);
    const { plies } = line;
    expect(plies).toHaveLength(6);
    const best = [...plies.map((p) => p.code), null];
    best[5] = 999;
    const points = turningPoints(game, plies, analysis([500, 500, 500, 500, 700, 900, 400], best));
    expect(points).toMatchObject([{ ply: 5, player: 0 }]);
  });
});

/** Captures open to the first player after closing a7-d7-g7. */
function captures(): number[] {
  const engine = new Engine('morris', 'standard');
  for (const code of [0, 8, 1, 9, 2]) engine.apply(code);
  return Array.from(engine.legalMoves());
}

test('the chart in words covers every position once', () => {
  const analysis: Analysis = { v: 1, nodes: 1, shares: [500, 510, 700, 720, 1000], best: [1, 2, 3, 4, null] };
  expect(stretchesOf(analysis)).toEqual([
    { edge: 'even', side: null, from: 0, to: 1 },
    { edge: 'clear', side: 0, from: 2, to: 3 },
    { edge: 'forced', side: 0, from: 4, to: 4 },
  ]);
});

describe.each(GAMES.map((card) => card.id))('%s', (id) => {
  test('every preferred move is legal, marked as it would be pressed, and always the same', () => {
    const roll = dice(4);
    const start = lineOf(id, []);
    for (let ply = 0; ply < 5; ply++) {
      const { options } = start.line.current;
      if (options.length > 0) start.line.play(options[roll(options.length)]?.code as number);
    }
    const moves = Uint32Array.from(start.line.plies.map((ply) => ply.code));
    const judge = () => {
      const engine = new Engine(id, start.game.variants[0]);
      return [moves.length, 1].map((n) => {
        const { best, share } = engine.judge(moves.subarray(0, n));
        return { n, best, share };
      });
    };
    const answers = judge();
    expect(judge()).toEqual(answers);
    expect(analysisLimit(id)).toBeGreaterThan(0);
    for (const { n, best, share } of answers) {
      expect(share).toBeGreaterThanOrEqual(0);
      expect(share).toBeLessThanOrEqual(1);
      const position = start.line.positions[n] as (typeof start.line.positions)[number];
      if (position.result) continue;
      expect(position.options.some((o) => o.code === best)).toBe(true);
      expect(notationOf(start.game, best as number)).not.toBe('');
      const mark = markOf(start.game, position, best as number);
      if (!mark) continue;
      // Pressing what is marked plays the move.
      let hand = freshHand(start.game, position);
      for (const point of mark.picked.slice(hand.picked.length)) {
        const held = tap(start.game, position, hand, point);
        if (held.type !== 'hold') throw new Error('expected to hold a piece');
        hand = held.hand;
      }
      expect(tap(start.game, position, hand, [...mark.targets][0] as number)).toEqual({ type: 'play', code: best });
    }
  }, 30_000);
});

test('a move that is not possible is not marked', () => {
  const { game, line } = lineOf('morris', [0]);
  expect(markOf(game, line.current, 0)).toBeNull();
  expect(markOf(game, line.current, null)).toBeNull();
});

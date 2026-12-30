import { readdir, readFile } from 'node:fs/promises';
import { aiLevels, Engine, gameIds, gameVariants, rulesetVersion } from '@zeroluck/engine';
import { CATALOGUES, LOCALES } from '@zeroluck/localization';
import { beforeAll, describe, expect, test } from 'vitest';
import { gameTranslate } from '../app/game';
import type { Game } from '../play/definition';
import { waysOf, buttonsOf, freshHand, type Hand, tap, targetsOf } from '../play/hand';
import { answer, openLesson } from '../play/lesson';
import { type Position, rebuild, Timeline, turnsOf } from '../play/timeline';
import { allGames, dice, record, startEngine } from '../test/engine';
import { GAMES } from '.';

/** What every game has to get right. A new game is covered as soon as it is in the list. */

let games: Map<string, Game>;
beforeAll(async () => {
  await startEngine();
  games = await allGames();
});
const gameOf = (id: string) => games.get(id) as Game;
const ids = GAMES.map((card) => card.id);

/** The code of the crate that defines the game. One crate can hold several games. */
async function sourceOf(id: string): Promise<string> {
  const crates = new URL('../../../../crates/', import.meta.url);
  for (const crate of await readdir(crates)) {
    const folder = new URL(`${crate}/src/`, crates);
    const files = (await readdir(folder)).filter((name) => name.endsWith('.rs'));
    const source = (await Promise.all(files.map((name) => readFile(new URL(name, folder), 'utf8')))).join('\n');
    if (source.includes(`const ID: &'static str = "${id}"`)) return source;
  }
  throw new Error(`no crate defines ${id}`);
}

const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();

/** Finds the texts nobody wrote by asking for them all. */
class Asked {
  readonly missing = new Set<string>();
  constructor(readonly game: Game) {}
  need(...keys: string[]): void {
    for (const locale of LOCALES) {
      for (const key of keys) {
        if (!(key in this.game.texts[locale]) && !(key in CATALOGUES[locale])) this.missing.add(`${locale} ${key}`);
      }
    }
  }
}

test('the engine and the library list the same games', () => {
  expect([...gameIds()].sort()).toEqual([...ids].sort());
});

describe.each(ids)('%s', (id) => {
  test('agrees with the engine about rules, variants and names of points', () => {
    const game = gameOf(id);
    expect(game.id).toBe(id);
    expect(game.ruleset).toBe(rulesetVersion(id));
    expect(game.variants).toEqual([...gameVariants(id)]);
    const { names } = game.grid(Timeline.replay(game, game.variants[0], [])?.current.view);
    expect(new Set(names).size).toBe(names.length);
  });

  test('has every text in every language', () => {
    const game = gameOf(id);
    const asked = new Asked(game);
    asked.need('side.first', 'side.second', 'game.first.moves', 'game.second.moves', 'rules.version');
    asked.need('result.first.won', 'result.second.won', 'room.invite.message', 'board.first', 'board.second');
    if (game.variants.length > 1) for (const v of game.variants) asked.need(`variant.${v}`, `variant.${v}.hint`);
    for (const { key } of game.rules) asked.need(`rules.${key}`, `rules.${key}.text`);
    for (const lesson of game.lessons) {
      asked.need(`learn.${lesson.id}`, `learn.${lesson.id}.text`, `learn.${lesson.id}.done`);
    }
    expect([...asked.missing]).toEqual([]);

    const [reference, ...others] = LOCALES.map((locale) => game.texts[locale]);
    for (const texts of others) {
      expect(Object.keys(texts)).toEqual(Object.keys(reference ?? {}));
      for (const [key, text] of Object.entries(texts)) {
        const original = reference?.[key];
        if (typeof text === 'string' && typeof original === 'string') expect(holes(text), key).toEqual(holes(original));
      }
    }
  });

  /** Plays by pressing points only, as a person would, and tries every wrong point on the way. */
  test('random games can be played by hand, in words, and rebuilt', () => {
    const game = gameOf(id);
    const asked = new Asked(game);
    const reasons = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const roll = dice(seed * 7919);
      const variant = game.variants[seed % game.variants.length] as string;
      const timeline = Timeline.replay(game, variant, []) as Timeline;
      for (let ply = 0; ply < 1200 && !timeline.current.result; ply++) {
        const { current } = timeline;
        const { code, move } = current.options[roll(current.options.length)] as (typeof current.options)[number];
        let hand = freshHand(game, current);
        const path = (waysOf(game.presses(move, current))[0] ?? []).slice(hand.picked.length);
        if (path.length === 0) {
          expect(buttonsOf(game, current).map((button) => button.code)).toContain(code);
          for (const { label } of buttonsOf(game, current)) asked.need(label);
        }
        let played: number | null = path.length === 0 ? code : null;
        for (const point of path) {
          ask(game, current, hand, variant, asked, ply % 5 === 0);
          expect(targetsOf(game, current, hand)).toContain(point);
          const action = tap(game, current, hand, point);
          if (action.type === 'play') played = action.code;
          else {
            expect(action.type).toBe('hold');
            hand = action.hand;
          }
        }
        expect(played).toBe(code);
        expect(timeline.play(code)).toBe(true);
        for (const locale of LOCALES) {
          const t = gameTranslate(game, locale);
          const words = game.say(t, 'NAME', timeline.current.lastMove, timeline.current.view);
          expect(words).toMatch(/^NAME.*\.$/);
          expect(words).not.toMatch(/[{}]|say\.|undefined/);
        }
        expect(['place', 'slide', 'capture', 'chime']).toContain(game.sound(timeline.current));
      }
      const { result } = timeline.current;
      if (result) reasons.add(result.reason);
      const moves = timeline.plies.map((ply) => ply.code);
      expect(rebuild(game, record(game, { variant, moves, result }))).not.toBeNull();
      expect(turnsOf(game, timeline.plies).at(-1)?.end).toBe(moves.length);
    }
    for (const reason of [...reasons, 'resign', 'agreement', 'mutual-resignation']) asked.need(`result.${reason}`);
    expect(reasons.size).toBeGreaterThan(0);
    expect([...asked.missing]).toEqual([]);
  }, 60_000);

  test.each([false, true])('arrow keys reach every point (flipped: %s)', async (flipped) => {
    const { LAYOUT, POINT_NAMES } = (await import(`./${id}/points.ts`)) as typeof import('./morris/points');
    const start = Timeline.replay(gameOf(id), gameOf(id).variants[0], []);
    expect(gameOf(id).grid(start?.current.view).names).toBe(POINT_NAMES);
    const seen = new Set([LAYOUT.readingOrder(flipped)[0] as number]);
    for (const p of seen) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = LAYOUT.neighbour(p, dx, dy, flipped);
        if (next !== null) seen.add(next);
      }
    }
    expect(seen.size).toBe(POINT_NAMES.length);
    for (const p of LAYOUT.points) {
      const { x, y } = LAYOUT.spot(p, flipped);
      expect(LAYOUT.nearest(x + 0.3, y - 0.3, flipped)).toBe(p);
    }
  });

  test('every lesson can be completed on the real engine', () => {
    const game = gameOf(id);
    expect(game.lessons.length).toBeGreaterThan(0);
    for (const lesson of game.lessons) {
      const timeline = openLesson(game, lesson);
      const intro = timeline.plies.length;
      expect(lesson.done(timeline), lesson.id).toBe(false);
      for (let guard = 0; !lesson.done(timeline) && guard < 12; guard++) {
        expect(timeline.current.player, lesson.id).toBe(lesson.side);
        const good = timeline.current.options.find(({ code }) => {
          const probe = openLesson(game, lesson, timeline.plies.slice(intro).map((p) => p.code));
          probe.play(code);
          return lesson.accepts(probe.current);
        });
        expect(good, lesson.id).toBeDefined();
        timeline.play(good?.code as number);
        answer(lesson, timeline);
      }
      expect(lesson.done(timeline), lesson.id).toBe(true);
    }
  });

  test('has a text for every way a game can end', async () => {
    // Some endings are too rare for random games, so ask the rules themselves.
    const source = await sourceOf(id);
    const reasons = [...source.matchAll(/\b(?:Win\([^"\n]*|Draw\()"([a-z-]+)"/g)].map((match) => match[1]);
    expect(reasons.length).toBeGreaterThan(0);
    const asked = new Asked(gameOf(id));
    asked.need(...reasons.map((reason) => `result.${reason}`));
    expect([...asked.missing]).toEqual([]);
  });

  test('the computer plays legal moves at every level for both sides', () => {
    const game = gameOf(id);
    for (const level of aiLevels()) {
      const timeline = Timeline.replay(game, game.variants[0], []) as Timeline;
      for (let ply = 0; ply < 6; ply++) {
        const code = Engine.fromBytes(id, timeline.serialize()).searchLevel(level, 0.02).best as number;
        expect(timeline.play(code)).toBe(true);
      }
    }
  });
});

function ask(game: Game, position: Position, hand: Hand, variant: string, asked: Asked, wrong: boolean): void {
  const prompt = game.prompt(position, hand.picked, variant);
  asked.need(`turn.${prompt}`, `turn.${prompt}.text`);
  if (!wrong) return;
  game.grid(position.view).names.forEach((_, point) => {
    const action = tap(game, position, hand, point);
    if (action.type === 'refuse') asked.need(`notice.${action.hand.notice}`);
  });
}

test('lessons can be done only the way they teach', () => {
  const solutions = (id: string, lesson: string): string[] => {
    const game = gameOf(id);
    const chosen = game.lessons.find((l) => l.id === lesson);
    if (!chosen) throw new Error(`no lesson ${lesson}`);
    const { plies, current } = openLesson(game, chosen);
    return current.options.flatMap(({ code }) => {
      const probe = openLesson(game, chosen, [code]);
      return chosen.accepts(probe.current) ? [probe.plies[plies.length]?.notation ?? ''] : [];
    });
  };
  expect(solutions('bagh-chal', 'guarding')).toEqual(['c3']);
  expect(solutions('bagh-chal', 'jumping')).toEqual(['a1xc3']);
  expect(solutions('bagh-chal', 'fork')).toEqual(['b2-c3']);
  expect(solutions('bagh-chal', 'stepping')).toEqual(['e1-d1']);
  expect(solutions('bagh-chal', 'hunting')).toEqual(['e4xe2']);
  expect(solutions('bagh-chal', 'closing')).toEqual(['c3']);
  expect(solutions('gomoku', 'five')).toEqual(['j10', 'e5']);
  expect(solutions('gomoku', 'block')).toEqual(['j9']);
  expect(solutions('gomoku', 'answer').sort()).toEqual(['g10', 'g6']);
  expect(solutions('gomoku', 'four').sort()).toEqual(['f8', 'j8']);
  expect(solutions('gomoku', 'double')).toEqual(['h8']);
  expect(solutions('fanorona', 'approach')).toEqual(['d2-d3A']);
  expect(solutions('fanorona', 'withdrawal')).toEqual(['e3-f3W']);
  expect(solutions('fanorona', 'choice')).toEqual(['e3-f3W']);
  expect(solutions('fanorona', 'strong')).toEqual(['b2-c3A']);
  expect(solutions('fanorona', 'chain')).toEqual(['b2-b3A']);
  expect(solutions('fanorona', 'stop')).toEqual(['g2-f2A']);
  expect(solutions('fanorona', 'win')).toEqual(['e2-e3A']);
  expect(solutions('hex', 'goal')).toEqual(['a5', 'b5']);
  expect(solutions('hex', 'across')).toEqual(['e2', 'e3']);
  expect(solutions('hex', 'block')).toEqual(['c3']);
  expect(solutions('hex', 'bridge')).toEqual(['c3']);
  expect(solutions('hex', 'build')).toEqual(['b4']);
  expect(solutions('hex', 'double')).toEqual(['c3']);
  expect(solutions('hex', 'swap')).toEqual(['swap']);
  expect(solutions('twelve-mens-morris', 'mill')).toEqual(['c5']);
  expect(solutions('twelve-mens-morris', 'several')).toEqual(['a7']);
  expect(solutions('twelve-mens-morris', 'capture')).toEqual(['xd6']);
  expect(solutions('twelve-mens-morris', 'moving')).toEqual(['b6-a7']);
  expect(solutions('twelve-mens-morris', 'double')).toEqual(['a7-b6']);
  expect(solutions('twelve-mens-morris', 'flying')).toEqual(['d2-e5']);
  expect(solutions('twelve-mens-morris', 'full')).toEqual(['g1']);
  expect(solutions('twelve-mens-morris', 'winning')).toEqual(['c4-c3']);
});


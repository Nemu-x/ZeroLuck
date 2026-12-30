import { createInvite } from '@zeroluck/network/invite';
import { expect, test } from 'vitest';
import { GAMES } from '../games';
import { href, inviteIn, parseRoute } from './router';
import { parseSettings } from './settings';

test('links lead to their own routes', () => {
  expect(parseRoute('')).toEqual({ name: 'home' });
  expect(parseRoute(href.home)).toEqual({ name: 'home' });
  expect(parseRoute(href.games)).toEqual({ name: 'games' });
  expect(parseRoute(href.settings)).toEqual({ name: 'settings' });
  for (const { id: game } of GAMES) {
    expect(parseRoute(href.setup(game))).toEqual({ name: 'setup', game });
    expect(parseRoute(href.rules(game))).toEqual({ name: 'rules', game });
    expect(parseRoute(href.learn(game, 3))).toEqual({ name: 'learn', game, lesson: 3 });
    expect(parseRoute(href.game(game, 'ab-1'))).toEqual({ name: 'game', game, id: 'ab-1' });
  }
});

test('addresses from before there was a choice of games still work', () => {
  expect([href.setup('morris'), href.rules('morris'), href.learn('morris', 2), href.game('morris', 'x')]).toEqual([
    '#/morris',
    '#/morris/rules',
    '#/morris/learn/2',
    '#/morris/game/x',
  ]);
  expect(parseRoute('#/morris/learn')).toEqual({ name: 'learn', game: 'morris', lesson: 1 });
});

test.each(GAMES.map((card) => card.id))('an invite link to %s leads to its room, and a damaged one says so', (game) => {
  const invite = createInvite();
  const link = href.room(game, invite);
  expect(parseRoute(link)).toEqual({ name: 'room', game, invite });
  for (const bad of [link.slice(0, -5), `${link}.`, `#/${game}/room`, `#/${game}/room/a/b`]) {
    expect(parseRoute(bad)).toEqual({ name: 'room', game, invite: null });
  }
});

test('an invite is found in a copied message, and only there', () => {
  const link = href.room('hex', createInvite());
  const page = 'https://zeroluck.nemux.dev/';
  for (const text of [link, page + link, `Сыграем в гекс? ${page}${link}`, `Let’s play\n${page}${link}\nnow!`, `(${page}${link}).`]) {
    expect(inviteIn(text)).toBe(link);
  }
  // It names a place in this app only, wherever the link pointed.
  expect(inviteIn(`https://example.com/${link}`)).toBe(link);
  for (const text of ['', page, `${page}#/hex`, link.slice(0, -1), `${link}x`, link.replace('hex', 'chess'), 'javascript:alert(1)']) {
    expect(inviteIn(text)).toBeNull();
  }
});

test.each(['#/nope', '#/morris/learn/100', '#/morris/learn/0', '#/morris/game', '#/morris/game/a%20b', '#/settings/x', '#/morris/rules/2', '#/chess/room/a/b'])(
  '%s is not a page',
  (hash) => expect(parseRoute(hash)).toEqual({ name: 'missing' }),
);

test('unusable settings fall back one by one', () => {
  const defaults = parseSettings(null);
  expect(parseSettings('{oops')).toEqual(defaults);
  expect(parseSettings('null')).toEqual(defaults);
  expect(parseSettings('{"theme":"pink","locale":"xx","sound":"no","hints":false}')).toEqual({
    ...defaults,
    hints: false,
  });
  expect(parseSettings('{"field":"lapis","men":"plastic"}')).toEqual({ ...defaults, field: 'lapis' });
});

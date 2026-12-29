import { createInvite } from '@zeroluck/network/invite';
import { expect, test } from 'vitest';
import { href, parseRoute } from './router';
import { parseSettings } from './settings';

test('links lead to their own routes', () => {
  expect(parseRoute('')).toEqual({ name: 'home' });
  expect(parseRoute(href.home)).toEqual({ name: 'home' });
  expect(parseRoute(href.setup)).toEqual({ name: 'setup' });
  expect(parseRoute(href.rules)).toEqual({ name: 'rules' });
  expect(parseRoute(href.games)).toEqual({ name: 'games' });
  expect(parseRoute(href.settings)).toEqual({ name: 'settings' });
  expect(parseRoute(href.learn(3))).toEqual({ name: 'learn', lesson: 3 });
  expect(parseRoute(href.game('ab-1'))).toEqual({ name: 'game', id: 'ab-1' });
});

test('an invite link leads to its room, and a damaged one says so', () => {
  const invite = createInvite();
  const link = href.room(invite);
  expect(parseRoute(link)).toEqual({ name: 'room', invite });
  for (const bad of [link.slice(0, -5), `${link}.`, '#/morris/room', '#/morris/room/a/b']) {
    expect(parseRoute(bad)).toEqual({ name: 'room', invite: null });
  }
});

test.each(['#/nope', '#/morris/learn/9', '#/morris/game', '#/morris/game/a%20b', '#/settings/x', '#/morris/rules/2'])(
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
});

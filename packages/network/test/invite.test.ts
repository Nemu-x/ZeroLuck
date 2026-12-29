import { expect, test, vi } from 'vitest';
import { createInvite, inviteUrl, parseInvite } from '../src/index';

test.each(['', '/morris/room'])('an invite travels in the fragment (route "%s")', (route) => {
  const random = vi.spyOn(Math, 'random');
  const invite = createInvite();
  const url = new URL(inviteUrl('https://example.org/play?game=morris#/old', invite, route));
  expect(random).not.toHaveBeenCalled();
  expect(url.search).toBe('?game=morris');
  expect(url.pathname + url.search).not.toContain(invite.roomId);
  expect(url.hash.startsWith(`#${route}/`)).toBe(true);
  expect(parseInvite(url.href)).toEqual(invite);
  expect(parseInvite(url.hash)).toEqual(invite);
  expect(createInvite()).not.toEqual(invite);
});

test('rejects links that are not invites', () => {
  const whole = inviteUrl('https://example.org/', createInvite());
  for (const link of ['', '#', '#/a/b', 'https://example.org/', whole.slice(0, -1), `${whole}x`]) {
    expect(parseInvite(link)).toBeNull();
  }
});

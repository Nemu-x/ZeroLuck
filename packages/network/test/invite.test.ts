import { expect, test, vi } from 'vitest';
import { createInvite, inviteUrl, parseInvite } from '../src/index';

test('an invite travels in the fragment and never uses Math.random', () => {
  const random = vi.spyOn(Math, 'random');
  const invite = createInvite();
  const url = new URL(inviteUrl('https://example.org/play?game=morris', invite));
  expect(random).not.toHaveBeenCalled();
  expect(url.search).toBe('?game=morris');
  expect(url.pathname + url.search).not.toContain(invite.roomId);
  expect(parseInvite(url.href)).toEqual(invite);
  expect(parseInvite(url.hash)).toEqual(invite);
  expect(createInvite()).not.toEqual(invite);
});

test('rejects links that are not invites', () => {
  for (const link of ['', '#', '#room=a&key=b', 'https://example.org/']) {
    expect(parseInvite(link)).toBeNull();
  }
});

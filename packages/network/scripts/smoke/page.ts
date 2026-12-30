import { Engine, initEngine } from '@zeroluck/engine';
import { MatchSession, createInvite, inviteUrl, parseInvite } from '../../src/index';
import type { GameDefinition } from '../../src/index';
import { createFallbackTransport } from '../../src/fallback';

const morris: GameDefinition<Engine> = {
  gameId: 'morris',
  rulesetVersion: '1.0',
  create: (variant) => new Engine('morris', variant),
};

const SAVED = 'zeroluck-smoke';

/** The driver opens the host without a fragment and the guest with the invite link. */
async function open() {
  await initEngine();
  const received = parseInvite(location.hash);
  const invite = received ?? createInvite();
  // An own app id keeps test rooms apart from real ones.
  const relay = new URLSearchParams(location.search).get('signaling');
  const signalingUrls = relay ? [relay] : [];
  const urls = relay ? { urls: [relay] } : {};
  const transport = createFallbackTransport(invite, { appId: 'zeroluck-smoke', signalingUrls, ...urls });
  const options = { transport, game: morris };
  const saved = sessionStorage.getItem(SAVED);
  const session = saved
    ? MatchSession.restore(options, JSON.parse(saved))
    : received
      ? MatchSession.join(options)
      : MatchSession.host({ ...options, variant: 'standard' });
  session.subscribe(() => sessionStorage.setItem(SAVED, JSON.stringify(session.export())));
  Object.assign(window, {
    smoke: {
      link: inviteUrl(location.href, invite),
      state: () => ({ ...session.getState(), hash: session.game?.stateHash() ?? null }),
      playFirst: () => session.play(session.game?.legalMoves()[0] ?? -1),
      resign: () => session.resign(),
      leave: () => session.leave(),
    },
  });
  await session.start();
}

void open();

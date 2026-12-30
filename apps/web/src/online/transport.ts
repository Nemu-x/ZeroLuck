import type { Transport } from '@zeroluck/network';
import type { Invite } from '@zeroluck/network/invite';
import { createFallbackTransport } from '@zeroluck/network/fallback';

/** The only way online play reaches the network. The browser tests replace this file. */
export const createTransport = (invite: Invite): Transport => createFallbackTransport(invite);

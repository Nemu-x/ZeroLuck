# Multiplayer protocol

Version 2, which added [clocks](#clocks). The code is in `packages/network`. What it cannot do is in [multiplayer-limitations.md](multiplayer-limitations.md).

Two browsers talk directly over WebRTC, or through public relays where a network blocks that. Each runs its own copy of the rules engine. Only moves and match actions are sent, never positions, and both sides check everything they receive.

## Layers

| Layer | File | Job |
| --- | --- | --- |
| Transport | `transport.ts` | Carries text between the peers of a room. May lose, repeat or reorder it |
| `TrysteroTransport` | `trystero.ts` | WebRTC, with public Nostr relays for signaling |
| `RelayTransport` | `relay.ts`, `nostr.ts` | The match itself through public Nostr relays, encrypted |
| `FallbackTransport` | `fallback.ts` | Runs both and shows the session one of them. The app uses this one |
| `InMemoryTransport` | `memory.ts` | Tests, with loss, duplication, delay, reordering and drops |
| `MatchSession` | `session.ts` | The match. Knows nothing about WebRTC or any particular game |
| Messages | `messages.ts` | Strict runtime schemas and size limits |

A game plugs in as a `GameDefinition`: `gameId`, `rulesetVersion` and `create(variant)`. The wasm `Engine` is a valid adapter as it is.

## Invitation

`createInvite()` makes a 128-bit room id and a 256-bit secret with Web Crypto. Both go in the URL fragment (`#/<game>/room/<id>/<secret>` in the app), which browsers do not send to the web server. The secret is the Trystero password, so relays see only encrypted connection offers and a hashed room topic.

## Through relays

`FallbackTransport` runs WebRTC and the relays side by side. A player counts as present over WebRTC while that connection stands. Otherwise the relays take over: 6 seconds after a new player was heard there, at once if WebRTC reports a failure or the other side already uses the relays, and after 1.5 seconds if they were needed in this room before. When WebRTC comes back, the match returns to it. The session sees each change as a player who left and came back, so it needs no rules of its own for this.

Everything on the relays is an ephemeral Nostr event, sent to six relays at once and taken once. The topic is derived from the invite, and the signing key is new for every connection.

- **Outer layer.** AES-GCM with a key derived from the invite (HKDF). A relay sees only sizes and times.
- **Inner layer** for everything the session sends: AES-GCM with a key that only the two players can work out, from one ECDH key pair (P-256) each. A peer's id is its public key, so a message that opens was made by that peer. Somebody else with the invite can neither read nor forge it. Sender and receiver are part of what is authenticated.
- **`here`** announces a player with the id it has on WebRTC, so that both ways can be matched. It is sent on entering, when asked, every 10 seconds while the relays carry the match and every 30 seconds otherwise. Whoever is silent for 65 seconds is gone.

The proof in `hello-ack` names the ids of the way that is in use.

## Establishing a link

Every message has `v` (protocol version) and `t` (type). Unknown or missing fields make a message invalid.

1. Each side sends `hello`: role, a fresh nonce, an attempt number, `gameId`, `rulesetVersion`, `matchId`, and whether it is already paired. It repeats until a link exists. A `hello` with an older attempt number is ignored.
2. Each side answers with `hello-ack`, echoing the other's nonce and adding a proof of identity.
3. The two nonces together name the link. Messages naming another link are ignored, so nothing left over from an earlier connection can be mistaken for current.

Another `v` in a `hello`, another `gameId`, `rulesetVersion`, unknown variant or a different starting position ends the match with status `version-mismatch` and a typed reason. Future versions must keep `v` and `t: "hello"`. Once a match is paired, a foreign `v` is only shown as a hint, because it cannot be proven to come from the opponent. Two players with different versions of the app cannot start a match. If only one of them reloads into a new version during a match, the match waits until the other has reloaded too.

### Pairing

1. Host → `config`: match id, variant, side setting, time control or `null`, SHA-256 of the host's seed, the host's player secret.
2. Guest → `ready`: the guest's seed, player secret and the hash of its starting position.
3. Host → `start`: the host's seed, the resulting side and the position hash.

For a random side, one bit of each seed is combined. The host is bound to its seed before it sees the guest's, and the guest checks the seed and the side in `start`. Sides swap on every rematch.

### Coming back

The proof in `hello-ack` is an HMAC with the player's own secret over the match id, both transport peer ids and both nonces. The opponent received that secret during pairing. Naming the peer ids stops a third peer from relaying one player's proof as its own. A valid proof replaces an older connection of the same player, and anyone else is told `seat-taken`.

`export()` returns plain JSON and `MatchSession.restore()` takes it back. Subscribers run before messages are sent, so an app that saves inside its subscriber never sends something it would forget after a reload. The export has a `format` of its own. Format 1, from before clocks, is read as a match without a clock.

## Reliable messages

After the link exists, these carry a sequence number per sender: `config`, `ready`, `start`, `sync`, `synced`, `move`, `offer`, `answer`, `commit`, `resign`, `flag`, `result`.

The receiver accepts only the next number. It answers each with `ack`, which holds the ply and state hash after processing, and is therefore also the move confirmation. Repeats get the same `ack` again. Unconfirmed messages are sent again after one second. `ping`, `pong`, `ack` and `error` are not numbered. A link that is silent for 20 seconds is given up.

## Moves

`move` holds the match id, round, ply, move code, the hash before, the hash after, and the time the sender has left (`null` without clocks). The receiver accepts it only if all of these hold: the game is running, it is the sender's turn, ply and previous hash match, the engine accepts the code, and the resulting hash matches. Otherwise the position stays as it was. Several moves in a row by one player are normal when a turn has several actions.

## Resynchronizing

After a reconnect, a rejected message or an unexpected hash, the peers make a new link and both send `sync` with their whole move list and, with clocks, the time left after each move and now. Each side merges the two lists by the same rules and then compares `synced` fingerprints.

- One list must be the beginning of the other. Extra moves are replayed in a fresh engine and must all have been made by the peer's side.
- An extra undo, draw or rematch counts only if this player had accepted it.
- Anything else ends the match as `desync`. A state from the peer is never taken over unchecked.

## Resigning, draws, undo and rematch

Such actions can cross moves on the way. One rule keeps both sides equal: whoever resigns or accepts an offer makes no more moves until the other side settles it. The other side then knows every move and has the last word.

- `offer` (draw, undo or rematch) → `answer` → `commit` from the player who offered.
- `resign` → `result` from the opponent.
- An offer lapses when the player who received it moves. A late acceptance gets `commit` with `applied: false`.
- If two offers cross, the host's stands. Two crossing draw or rematch offers count as agreement.
- Two crossing resignations are a draw. A move that ends the game beats a resignation it crosses.
- When a round ends, both send `result`. A difference leads to a resynchronization.

## Clocks

The rules for players are in [time-control.md](time-control.md). Without a clock all times are `null` or empty, and `flag` breaks the protocol.

- **Each side is the authority on its own clock.** `left` in `move` is taken over as it is, except that it can never exceed what the sender had at the start of the action, plus the increment if the turn is over. A value more than 5 seconds above the receiver's own measurement sets `doubtful`. It never stops the match, and the clocks are not part of the state hashes, so they cannot cause a `desync`.
- **Only the player whose time ran out says so**, with `flag`. It works like a resignation: that player makes no more moves, and the opponent settles it with `result` and the reason `time`. If the opponent sees the time run out and hears nothing for 5 seconds, `overdue` is set and nothing else happens.
- The clocks run only while there is a link. When a link is lost, the player on move is charged for at most 20 seconds since the last message.
- `sync` carries both: the sender's own times win over what the receiver measured, within the same limit.

| Crossing on the way | What counts |
| --- | --- |
| `flag` and a move by the opponent | Cannot happen: it was not their turn |
| `flag` and a resignation by the opponent | The resignation |
| `flag` and an acceptance of a draw or an undo | The loss on time. The acceptance gets `commit` with `applied: false` |
| A player accepted an offer, then their time ran out before `commit` | The offer. If the game goes on, `flag` follows |

## Protection against a hostile peer

| Limit | Value |
| --- | --- |
| Message size | 2048 characters, `sync` 196608 |
| Moves per round | 8192 |
| Message rate per peer | 40 per second, bursts of 80 |
| Peers tracked | 8 |
| Violations before the match is stopped | 50 points: junk 1, broken protocol 5, forced relink 2 |
| Self-started resynchronizations per round | 10 |

## States

`creating`, `connecting`, `waiting`, `negotiating`, `connected`, `ready`, `synchronizing`, `playing`, `reconnecting`, `disconnected`, `version-mismatch`, `failed`. A finished round stays in `playing`, with `outcome` set, so that a rematch is possible. `failed` with a transport reason such as `signaling-unavailable` can be retried with `reconnect()`.

## In the app

- `apps/web/src/online/game.ts` connects a session to the board. It saves the match to `localStorage` inside the subscriber, because only a synchronous write is certain to happen before the next message leaves.
- The saved match holds the room key and the player's secret. Exports and the game history contain neither. "Delete all" in the settings removes it too. Unfinished matches are kept for 30 days without activity, finished matches and unused invitations for one day.
- Every finished round becomes an ordinary game record with a `remote` seat.
- A Web Lock lets only one tab play a match. Another tab can take it over.
- The network code is a separate chunk, loaded after a player has created a room or agreed to join one.

## Tests

`pnpm test` runs the protocol against a small game and the real Morris engine, including random runs with faults, drops and reloads, with and without clocks. These use the in-memory transport and prove nothing about real networks.

`pnpm --filter @zeroluck/network smoke:webrtc` plays between two headless Chromium contexts over real WebRTC and public relays. `smoke:relay` does the same with WebRTC kept from finding a route. Neither is part of `pnpm test`.

`pnpm --filter @zeroluck/web e2e` plays online games in the production build. The tests replace the `transport` chunk with one that talks to the test process, so the site itself contains no test code. `pnpm --filter @zeroluck/web e2e:webrtc` plays one whole game in the app over real WebRTC and one through relays. CI does not run it.

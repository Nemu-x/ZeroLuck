# Multiplayer limitations

ZeroLuck has no game server. That keeps it free and private from us, and it has costs.

## Fair play

- **There is no real anti-cheat.** Illegal moves are rejected, but nobody can tell whether your opponent uses an engine or follows someone's advice.
- The app offers its own analysis only after a game is over. That is a courtesy, not a protection: the same position can be set up on another device.
- A player can modify their own copy, stall, or leave when losing. There is no referee, and nothing is recorded elsewhere. Without a clock nobody can be made to move.
- **A clock is only as honest as its owner.** Each device measures its own player. A modified copy can claim more time than is left, or never admit that it ran out. Your device compares this with its own measurement and tells you when they differ by more than 5 seconds, but it cannot prove anything and does not end the game.
- **Both clocks stand still while the players are not connected.** Somebody can disconnect on purpose, or reload, and think in the meantime. The alternative would be to lose games to a bad connection.
- A host who dislikes a random side can close the room and open a new one.

## Privacy

- **Your opponent may learn your IP address**, and you may learn theirs. Direct connections work that way.
- Relay operators and STUN servers also see your IP address and when you connect. The default STUN servers belong to third parties. Relays cannot read the encrypted connection offers without the invite.
- With your own TURN server and `relayOnly`, the opponent sees the server's address instead. The TURN operator then sees yours.
- **The invite link is the key to the room.** Whoever has it can take the free seat before your friend does. After the match has started, only the two players can return to it.
- The saved session in the browser holds the secret that proves who you are. Someone with access to the browser profile can use it.

## Connections that fail

- **Some networks block direct connections.** Strict company firewalls, mobile carriers and some home routers need a TURN server. ZeroLuck includes none and no credentials, because a shared one costs money and can be abused. The network package accepts your own.
- **Public relays can be slow, overloaded or gone.** Without a relay two players cannot find each other. A match already running does not need them, but reconnecting does. Other Nostr relays can be set with `signalingUrls`.
- MQTT is a possible fallback: pass `joinRoom` from `@trystero-p2p/mqtt` 0.27.0 to `TrysteroTransport`. Both players need the same strategy. The package is not installed, and this path has not been tested.
- Both players must be online at the same time. Correspondence play is not supported.
- A browser may slow down or suspend a background tab, especially on phones. The match then reconnects when the tab is active again. With a clock, time goes on in a hidden tab, and running out of it may be noticed late.
- A match can be open in one tab at a time. Browsers without Web Locks cannot enforce this, and then two tabs compete for the seat.
- The app has no setting for a TURN server yet, so networks that need one cannot play.

## What has been tested

| Situation | Status |
| --- | --- |
| Protocol with simulated loss, reordering, drops and hostile messages | Automated tests |
| Real WebRTC, two headless Chromium contexts on one computer, public Nostr relays | Passed on 2026-12-30, including a page reload and a refused third peer |
| A whole game in the app, two Chromium contexts on one computer, public Nostr relays | Passed on 2026-12-30, including a page reload |
| Two different networks | Not tested |
| TURN, `relayOnly`, MQTT | Not tested with a real server |
| Whole games in Firefox and in WebKit, the engine of Safari, over a simulated network | Automated tests |
| Real connections between two players in Firefox and Safari, mobile browsers | Not tested |

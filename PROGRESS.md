# Progress

Only things that exist and were checked are listed as done.

## Done

- Game contract with multi-action turns, undo, canonical bytes and state hashes
- Nine Men's Morris rules 1.0 (standard and no-flying), covered by tests
- Shared alpha-beta search and a Morris evaluation tuned by self-play
- WebAssembly bindings, tested by playing a full AI game from JavaScript
- Web app: play against the computer or on one device, saves, replays, tutorial, English and Russian
- 3D board, with a flat board for keyboards, screen readers and devices without WebGL
- Peer-to-peer match package, tested over real WebRTC between two browser contexts on one machine
- Five Morris levels, each measured to beat the one below at shortened thinking times, see `docs/ai-benchmarks.md`
- Online play by invite link: draw offers, undo, rematch, reconnecting, resuming after a reload, history and statistics of its own
- Browser tests in Chromium, with online games over a simulated network
- One whole game in the app over real WebRTC and public relays, between two browser contexts on one machine
- One definition per game that all screens, saves, statistics and online play work from, see `docs/contributing-games.md`
- Bagh-Chal and Gomoku in the app: computer, one device, online, tutorial, rules, replays
- Five levels each for Bagh-Chal and Gomoku, measured with the sides swapped
- Hex in the app on four board sizes, with the swap, a flat and a 3D board, and five measured levels
- Fanorona in the app with capturing chains, a flat and a 3D board, and five measured levels
- Games, statistics and online matches saved by the first version still open, covered by fixtures
- Twelve Men's Morris in the app with a 3D and a flat board, sharing its code with Nine Men's Morris
- 3D boards for Bagh-Chal and Gomoku in the app, not tried on a real phone
- Hnefatafl by the Copenhagen rules in the app, with a flat and a 3D board, and five measured levels
- Clocks on one device, against the computer and online, see `docs/time-control.md`
- Games the computer plays against itself, with a repeatable opening
- Offline use of all games and 3D boards, and safe updates, tested in Chromium with two builds after each other
- Content security policy, checked by every browser test
- Analysis of finished games: evaluation line, turning points and preferred moves, see `docs/analysis.md`
- Taking back moves in local games
- Battery saver: simpler 3D at 30 frames per second and shorter thinking, automatic where the browser reports the battery
- Browser tests in Firefox and in WebKit, the engine of Safari, except offline mode, and in WebKit without real connections
- Property-based tests: random games and damaged positions for every engine, and random saves, messages and clock runs
- Master beats Expert at full thinking time in 36 games each of six games, and in 60 games of Hnefatafl, see `docs/ai-benchmarks.md`
- Raumschach in the app, with a flat and a 3D board of five levels, and five measured levels

## Not done yet

- Raumschach: Master against Expert was measured at a fifth of the time only
- Online play between different networks and on real phones is untested
- TURN servers cannot be set in the app
- Online clocks over real WebRTC, and the computer keeping its time on slow phones, are untested
- Installing the app and offline use on real phones, and on iOS at all, are untested
- How much battery the saver saves is unmeasured
- The 3D boards other than that of Nine Men's Morris have not been tried on a real phone
- AI strength on phones, against people and against a solved database is unmeasured
- Real phones, Safari itself and real screen readers are untested

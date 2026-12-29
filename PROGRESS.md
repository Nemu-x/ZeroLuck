# Progress

Only things that exist and were checked are listed as done.

## Done

- Game contract with multi-action turns, undo, canonical bytes and state hashes
- Nine Men's Morris rules 1.0 (standard and no-flying), covered by tests
- Shared alpha-beta search and a first, hand-tuned Morris evaluation
- WebAssembly bindings, tested by playing a full AI game from JavaScript

- Web app: play against the computer or on one device, saves, replays, tutorial, English and Russian
- 3D board, with a flat board for keyboards, screen readers and devices without WebGL
- Peer-to-peer match package, tested over real WebRTC between two browser contexts on one machine
- Browser tests in Chromium
- Five Morris levels, each measured to beat the one below at shortened thinking times, see `docs/ai-benchmarks.md`

## Not done yet

- Online play in the app; connections between different networks are untested
- Offline mode
- AI strength on phones, against people and against a solved database is unmeasured
- Master against Expert at full thinking time rests on only 32 games at a fifth of that time
- Real phones, Firefox, Safari and real screen readers are untested
- Property-based tests, benchmarks, security workflows, community files

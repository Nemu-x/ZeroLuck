# Changelog

Notable changes, in the format of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- On the 3D boards a piece in the hand can be put back by pressing it again, and another one can be taken instead. Only the flat boards allowed this.
- On a small phone held sideways the button to resign no longer lies beyond the edge of the screen.

### Added

- Join by link: a button on the home page takes an invite copied from a chat, for phones that open links in the browser instead of the installed app. The page of an invite tells how to get into the app.
- The installed app opens invites in its open window instead of another one, in browsers that support this.
- Three worlds for all games: Steampunk, Orbit and Night city. In 3D they change the board, the round pieces and everything around it, and gears turn, asteroids drift and cars drive while you play. Fields and pieces can also be mixed.
- Online matches go through public relays, encrypted, when a network blocks the direct connection. The page says so.
- A choice of looks for all games: six fields (original, cherry, marble, lapis, malachite, obsidian) and five sets of pieces (original, porcelain, metal, amber, jade), in 3D and flat. The palette button at the table and the settings change them.
- Against Novice and Casual: a button that suggests a move, and in both Morris games warnings when the opponent can close a mill or may jump. A switch in the settings turns this off.
- Escape, or a press beside the points of the board, puts the piece in the hand back.
- A labelled way out of every game, lesson and online match. It used to be the logo alone.

## [0.2.0] - 2026-12-30

### Added

- Raumschach, chess on five levels, after Ferdinand Maack: a 3D and a flat board, a tutorial and five AI levels.

### Changed

- Expert in Hnefatafl answers faster and plays weaker. At full thinking time it had been as strong as Master.

## [0.1.0] - 2026-12-30

The first release. The website always shows the newest `main`.

### Added

- Nine Men's Morris: full rules, a 3D and a flat board, a tutorial, five AI levels, saved games and replays.
- Bagh-Chal and Gomoku with 3D and flat boards, tutorials, five AI levels, saved games and replays.
- A home page with all games, and statistics for each of them.
- Twelve Men's Morris: diagonal mills, twelve pieces each, a 3D and a flat board of its own, a tutorial and five AI levels.
- Hex on boards from 7 × 7 to 13 × 13, with the swap.
- Fanorona, with captures by approach and withdrawal.
- Hnefatafl by the Copenhagen rules: king, corners, shieldwalls, rings and forts.
- Games for two on one device, or with a friend by invite link.
- Clocks with an increment, in every game and also online. Players of an online match need the same version of the site.
- Watching the computer play against itself.
- The site works without internet and can be installed. New versions wait until no game is running.
- A content security policy, the licences of the software used and the version, both in the settings, and a picture for link previews.
- Analysis of finished games, with turning points and the engine's preferred moves.
- Taking back moves against the computer and on one device. Such games against the computer do not count in the statistics.
- A battery saver.
- English and Russian, with light, dark and true-black themes.

### Known limits

- Online play has only been tried between browsers on one computer. Some networks block direct connections, and there is no setting for a TURN server.
- Installing the app, and the 3D boards other than that of Nine Men's Morris, have not been tried on real phones. Safari itself and screen readers have not been tried at all.
- The levels are measured against each other, mostly at shortened thinking times, not against people.

[Unreleased]: https://github.com/Nemu-x/ZeroLuck/compare/v0.2.0...main
[0.2.0]: https://github.com/Nemu-x/ZeroLuck/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Nemu-x/ZeroLuck/releases/tag/v0.1.0

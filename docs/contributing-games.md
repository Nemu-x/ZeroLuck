# Adding a game

A game consists of a rules engine in Rust, one entry in the catalogue, and one folder in the web app. The screens, saving, replays, statistics, online play and most tests read from these and never ask which game it is. If you find yourself writing `if (game === …)` anywhere else, the definition is missing something: extend it for all games.

Below, `<id>` is the name of the game in lower case with hyphens, such as `bagh-chal`. Gomoku is the shortest example to copy from. Bagh-Chal shows two unequal sides and moves with two presses. Hex shows boards of several sizes and a move that has a button as well as a place on the board.

## 1. Rules

`crates/<id>` implements `game_core::Game`: legal actions, applying and undoing them, the outcome, saved bytes, hashes and notation. Write down the rules and your sources in `docs/games/<id>.md`.

- `ID` is the same `<id>`, `RULESET_VERSION` starts at `1.0`. Saved games and online matches of another version are refused, so change it whenever the same moves could lead to another result.
- One action is one move code. A turn may take several actions: the same player simply stays on move. If a player may stop early, stopping is a legal action of its own.
- Reasons for wins and draws are short names like `no-moves`. The app needs a text for each.

Add the crate to the workspace dependencies in the root `Cargo.toml`.

## 2. Catalogue

1. Create `crates/catalog/src/<game>.rs` and implement `Playable`:
   - `VARIANTS`: names and settings, in the order players see them.
   - `view`: the bytes a board needs to draw the position.
   - `play`: how each of the five levels plays. `alpha_beta::play` runs the shared search with a `Profile` per level. A game with a search of its own calls that instead, as `gomoku.rs` does, and keeps its table in `Memory`.
   - `think`: a search with fixed limits, used by tests, the tutorial and the [analysis](analysis.md). Only a proven result may have a score beyond `ai_core::PROVEN`, because the app then speaks of a forced win.
   - `ANALYSIS`: optional. Node limit and scale for the analysis of finished games. Choose a limit that takes a phone about a second, then run `cargo run --release -p ai-lab -- <id> calibrate --pairs 300 --plies 6` and multiply `scale` by the printed factor. If the search counts something other than positions, bring your own text `analysis.limits`.
2. Add the module and one line in `GAMES` in `crates/catalog/src/lib.rs`, and the dependency in `crates/catalog/Cargo.toml`.

The WebAssembly module and `ai-lab` now know the game. `pnpm wasm` rebuilds the module.

## 3. Reading views and moves

`packages/engine/src/<id>.ts` turns the bytes of `view` and the move codes into the types in `board.ts`, which flat and 3D boards share. Export it from `packages/engine/src/index.ts`.

## 4. The web app

Create `apps/web/src/games/<id>/`:

| File | What it holds |
| --- | --- |
| `index.tsx` | The definition, made with `defineGame`. Every field is explained in `src/play/definition.ts` |
| `points.ts` | `LAYOUT` and `POINT_NAMES`: where the points are and what the engine calls them. A board that must not simply be turned upside down for the second player gives its `Layout` a third list of places |
| `Board.tsx` | `Board` on top of `ui/FlatBoard`, `Diagram` for small pictures, `PieceIcon` |
| `Art.tsx` | The picture in the library |
| `texts.ts` | All words of the game in English and Russian |
| `lessons.ts` | The tutorial, played on the real engine |

Then add one card to `GAMES` in `apps/web/src/games/index.ts`. The name and tagline live there because the library needs them before the game is loaded. Everything else is fetched when somebody opens the game.

### From presses to moves

`presses(move, position)` returns the points to press for a move, in order. The app works out the rest: what can be picked up, which targets to mark, and when a move is complete.

- `[to]` places a piece, `[from, to]` moves one.
- If two legal moves share the same path, add another press that tells them apart, such as the piece to be captured. Boards receive all presses so far as `picked`.
- A list in place of a point, as in `[from, to, [a, b]]`, accepts a press on any point of the list. Fanorona asks this way which of two groups a step takes.
- `choices` in the definition names presses that lie beyond the board, with numbers no point has. They become buttons as soon as they are what is left to press. Raumschach asks this way what a pawn becomes: `[from, to, 200 + piece]`.
- `[]` is a move without a place on the board, such as ending the turn. It becomes a button labelled with the text key that `button(move)` returns. A move that does have a place gets a button too if `button` returns a key for it. Use that for moves that are easy to miss, such as the swap in Hex.
- `turnText` joins the notations of several actions into one line of the history.

`grid(view)` gives the names of the points and how many lie along the longer side. If points are closer together than about a fingertip, a tap first aims and a second tap confirms. This needs no code in the game.

`decodeMove(code, before, after)` also gets the view the move was made in, for codes that do not say everything, such as which stone a swap takes. Moves that have been played bring the view after them too, from which Hnefatafl reads what was captured.

`suggested(narrow)` chooses the variant offered first on narrow and on wide screens. Without it the first one is chosen.

### Texts

`games.test.ts` lists every missing key. The groups are:

| Keys | Used for |
| --- | --- |
| `side.first`, `side.second`, `game.first.moves`, `game.second.moves` | Names of the sides |
| `variant.<name>`, `variant.<name>.hint` | Setup, if there is more than one variant |
| `turn.<prompt>`, `turn.<prompt>.text` | What the player should do now |
| `warning.<warning>` | What a beginner might overlook, if the game defines `warning` |
| `notice.<refusal>` | Why a press does nothing |
| `result.first.won`, `result.second.won`, `result.<reason>` | The end of a game |
| `say.…` | Moves in words, for screen readers |
| `board.first`, `board.second` | A point with a piece on it, in words |
| `rules.<key>`, `rules.<key>.text`, `rules.version` | The rules page |
| `learn.<lesson>`, `learn.<lesson>.text`, `learn.<lesson>.done` | The tutorial |
| `room.invite.message` | The invitation to an online game |

### Boards

`FlatBoard` takes the outline of the area of a point as `area` if it is not a square. `Layout` takes a second list of places if the arrow keys should walk differently from how the points are drawn, as on the leaning rows of Hex. Points smaller than a finger need `fine`.

The two sides must differ in shape or marking, not only in colour. Check the board at 320 px, in all three themes, and with the keyboard.

Players can choose a look for all games. A flat board follows it by using the colour variables at the top of the board section of `main.css`, never fixed colours for the slab, the lines or the pieces. The first side stays pale and the second dark in every look.

A 3D board is optional. It is a package whose default export takes `TableBoardProps`, `quality`, `theme` and `look`. Its materials follow the look through `ground`, `frame`, `man`, `trim` and `polishedBrass` of the `Workshop` in the kit; the looks themselves are in `packages/board-kit-3d/src/styles.ts`. Three of them are whole worlds (`worlds.ts`): these also change shapes, so take frames from `moulding`, lines from `lineShape` and `lineLook`, and round pieces from `token` and `roundMan`. The stage puts the world around the board by itself. `packages/board-kit-3d` brings the stage, camera and input. Add it to the dependencies of `apps/web` and set one line in the definition:

```tsx
Board3D: lazy(() => import('@zeroluck/board-<id>-3d')),
```

The flat board remains for devices without WebGL and for everyone who prefers it.

## 5. Levels

All games use the same five names, from beginner to master. A newcomer should be able to win against the beginner. Make it weaker through a shallower search, a simpler evaluation and slips that follow from the position, never through random moves, so that every game can be repeated.

Keep the hard time limits within 0.4, 0.4, 1.2, 3 and 8 seconds. With a clock the app scales the limits down from these values, and a level that takes longer could lose on time.

[Clocks and games of the computer against itself](time-control.md) work without any code in the game. Both need `play` to respect its time limits.

Measure each level against the one below and add the numbers to [ai-benchmarks.md](ai-benchmarks.md):

```bash
cargo run --release -p ai-lab -- <id> match casual beginner --pairs 200 --plies 4
```

Each opening is played twice with the sides swapped, and results are also shown for each side.

## 6. Tests

`apps/web/src/games/games.test.ts` and `apps/web/src/online/online.test.ts` run for every game in the list. They play random games by pressing points, look for missing texts, complete every lesson, try every level and play online matches.

For the browser, add the game to `PRESSES` in `apps/web/e2e/helpers.ts` and whole games to `games.e2e.ts`. `screens.e2e.ts` takes pictures of its screens. Look at them. Browser tests take `test` from `./test`, which fails when the [security policy](security.md) blocks something: no inline scripts, no `data:` or `blob:` pictures, no files of other sites. Offline mode finds the new game by itself.

```bash
pnpm wasm && pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm --filter @zeroluck/web e2e
```

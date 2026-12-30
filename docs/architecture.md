# Architecture

How the parts of ZeroLuck fit together, and why. For adding a game, start with [contributing-games.md](contributing-games.md).

## The idea

There is one rules engine per game, written in Rust and compiled to WebAssembly. The board on the screen, the computer player, replays and online matches all ask that same engine. No rule is written a second time in TypeScript, so the parts cannot disagree about what is legal.

Everything runs in the browser. The site is a folder of static files, and no server knows that a game is being played.

```mermaid
flowchart TD
  subgraph page["Page"]
    screens["Screens and boards<br/>apps/web"] --> engine["Engine<br/>packages/engine"]
    screens --> storage["Saved games<br/>packages/storage"]
    screens --> clock["Clocks<br/>packages/clock"]
    screens --> network["Matches<br/>packages/network"]
  end
  screens -->|"position"| worker["AI worker<br/>packages/ai-worker"]
  worker -->|"move"| screens
  network <-->|"WebRTC, or encrypted through public relays"| friend["The friend's browser"]
  sw["Service worker"] -->|"files, also offline"| page
```

The worker loads its own copy of the same WebAssembly module.

## Rust

| Crate | Role | Uses |
| --- | --- | --- |
| `game-core` | The `Game` trait: legal actions, apply and undo, outcome, bytes, hashes, notation | nothing |
| `ai-core` | Alpha-beta search for any `Game` | `game-core` |
| One crate per game | Rules and evaluation. Hex brings its own Monte Carlo search | `game-core`, `ai-core` |
| `catalog` | The list of games: variants, views, levels | all games |
| `wasm-engine` | Bindings for JavaScript | `catalog` |
| `ai-lab` | Matches and measurements, on the command line only | `catalog` |

Engines are pure. They read no clock, draw no random numbers and touch no files. Whoever calls a search passes in how to tell the time. That is what makes replays, tests and online matches repeatable.

Three choices shape the contract:

- **A move is one action, not one turn.** Closing a mill and capturing are two actions by the same player. Callers ask who is on move instead of assuming that the players alternate.
- **A move is one 32-bit number outside Rust.** Saves, messages and the worker carry only these numbers. An engine rejects a number that is not a legal action.
- **Equal positions give equal bytes.** Two players compare the hash of these bytes after every move, which reveals any difference at once.

## TypeScript

| Package | Role |
| --- | --- |
| `engine` | Loads the module and turns the bytes of a position into typed views |
| `ai-worker` | Runs searches and analyses in Web Workers, cancels them and restarts a crashed one |
| `clock` | Time control without reading the time itself |
| `network` | Invites, encryption, the match protocol, and transports: WebRTC through [Trystero](https://github.com/dmotz/trystero), public Nostr relays where that is blocked, or in memory for tests |
| `storage` | Saved games, online rooms and statistics |
| `localization` | Shared texts in English and Russian. The words of a game are kept with the game |
| `board-kit-3d`, `board-*-3d` | The 3D boards |

In `apps/web/src`:

| Folder | What it holds |
| --- | --- |
| `app` | Router, settings, languages, sound, battery |
| `games` | One folder per game with its definition |
| `play` | A game in progress: moves from presses, history, clocks, analysis. No React components |
| `online` | A match between two devices |
| `pwa` | The service worker, installing and updating |
| `screens`, `ui` | What you see |

Screens never ask which game they show. All differences are in the game's definition (`play/definition.ts`).

## Following one move

1. A press on the board, flat or 3D, becomes the name of a point. `play/hand.ts` collects presses until they match a legal action.
2. `Timeline` applies the action to the engine and reads the new position from it: the view, the legal actions and the outcome.
3. The game is saved as its list of moves. See [replay-format.md](replay-format.md).
4. If the computer is on move, the bytes of the position go to the worker, which answers with an action. It goes through step 2 like any other.
5. Online, the action goes to the friend with the hash of the position. Their engine checks and applies it, and compares the hash. See [multiplayer-protocol.md](multiplayer-protocol.md).

## Loading

The first page contains the library and nothing of any game. Opening a game loads its definition, and the engine. The 3D code comes only where a 3D board is shown, and the flat board stands in until then and wherever WebGL is missing. Afterwards the service worker fetches the rest for offline use, unless the browser asks to save data.

Links use the part after the `#`, because GitHub Pages can only serve files that exist, and because browsers do not send that part to the server. Invites depend on the second reason.

## Storage

| Where | What | Why there |
| --- | --- | --- |
| IndexedDB | Games | Can hold many |
| `localStorage` | Settings, online matches in progress | Can be written at once, before the next message leaves |
| Cache storage | The files of the site, by version | Offline use |

Positions are never stored. They are rebuilt from the moves, so a damaged or invented save cannot show an impossible position.

## Decisions

| Decision | Reason | Price |
| --- | --- | --- |
| Static files only | Free to host, nothing to break into, no data about players | No accounts, no ranking, no neutral clock. Where a network blocks direct connections, relays of other people carry the match |
| Rust and WebAssembly | Fast enough for a strong computer player on a phone, and the same result on every device | A second language and one more build step |
| One thread for the AI | Several threads need HTTP headers that GitHub Pages cannot send | Less strength at the highest levels |
| 3D board on top of a flat one | Keyboards and screen readers use the flat one, which also works without WebGL | Two boards per game |
| Hand-written service worker | Updates must never interrupt a game or mix two versions | Own code to test |

## Tests

- **Rust:** rules with worked examples, random games checked against a slow and simple copy of the rules where there is one, and tactical positions for the AI.
- **TypeScript:** random whole games through the interface logic for every game, all lessons, all levels, and matches over a bad simulated network.
- **Fixtures:** games saved by earlier versions must still open (`apps/web/fixtures`).
- **Browser:** the production build in Chromium, including offline use, updates and the security policy.
- **Strength:** tournaments with `ai-lab`, see [ai-benchmarks.md](ai-benchmarks.md).

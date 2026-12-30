# ZeroLuck

**No dice. No luck. Just skill.**

An open-source home for strategy board games with perfect information, played in the browser against a local AI or a friend. No accounts, no ads, no game server.

**English** · [Русский](README.ru.md)

**Play: https://zeroluck.nemux.dev**

## The games

| | |
| --- | --- |
| <img src="docs/images/morris.jpg" width="360" alt="Nine Men's Morris board in 3D"><br>**[Nine Men's Morris](docs/games/nine-mens-morris.md)** | <img src="docs/images/twelve-mens-morris.jpg" width="360" alt="Twelve Men's Morris board in 3D"><br>**[Twelve Men's Morris](docs/games/twelve-mens-morris.md)** |
| <img src="docs/images/bagh-chal.jpg" width="360" alt="Bagh-Chal board with tigers and goats in 3D"><br>**[Bagh-Chal](docs/games/bagh-chal.md)** | <img src="docs/images/gomoku.jpg" width="360" alt="Gomoku board in 3D"><br>**[Gomoku](docs/games/gomoku.md)** |
| <img src="docs/images/hex.jpg" width="360" alt="Hex board in 3D"><br>**[Hex](docs/games/hex.md)** | <img src="docs/images/fanorona.jpg" width="360" alt="Fanorona board in 3D"><br>**[Fanorona](docs/games/fanorona.md)** |
| <img src="docs/images/hnefatafl.jpg" width="360" alt="Hnefatafl board in 3D"><br>**[Hnefatafl](docs/games/hnefatafl.md)** | <img src="docs/images/raumschach.jpg" width="360" alt="Raumschach board with its five levels in 3D"><br>**[Raumschach](docs/games/raumschach.md)** |

Each one has a tutorial, illustrated rules, five levels of the computer, a 3D and a flat board, clocks, saved games, replays and an analysis of finished games. You can play against the computer, with somebody on the same device, or with a friend by invite link. The flat board works with the keyboard and is built for screen readers.

The site can be installed and works offline, except for online play. It speaks English and Russian.

## Good to know

- **Online play connects the two devices directly.** So far it has only been tried between browsers on one computer, and [some networks will block it](docs/multiplayer-limitations.md).
- **The levels are measured against each other**, not against people. See the [benchmarks](docs/ai-benchmarks.md).
- Your games stay in your browser. See [privacy](docs/privacy.md).

What works and what has not been checked is in [PROGRESS.md](PROGRESS.md), what comes next in [ROADMAP.md](ROADMAP.md). Something does not work? See [troubleshooting](docs/troubleshooting.md).

## How it is built

| Path | What it holds |
| --- | --- |
| `crates/game-core` | The contract every rules engine implements |
| `crates/ai-core` | Deterministic alpha-beta search shared by the games |
| `crates/morris`, `bagh-chal`, `gomoku`, `hex`, `fanorona`, `tafl`, `raumschach` | Rules and evaluation of each game |
| `crates/catalog` | The games on the website: variants, views and levels |
| `crates/ai-lab` | Matches and measurements for the AI |
| `crates/wasm-engine` | WebAssembly bindings |
| `packages/engine` | TypeScript entry point to the engine |
| `packages/board-kit-3d` | What all 3D boards share: stage, camera, materials, input |
| `packages/board-*-3d` | One 3D board per game |
| `packages/ai-worker` | Runs the AI in a Web Worker |
| `packages/clock` | Time control, see [docs/time-control.md](docs/time-control.md) |
| `packages/network` | Peer-to-peer matches |
| `packages/storage` | Saved games and statistics |
| `packages/localization` | English and Russian texts |
| `apps/web` | The website (React, Vite), with one folder per game in `src/games` |

The interface, the AI, replays and online play all use the same rules engine. [docs/architecture.md](docs/architecture.md) explains how the parts work together and why, [docs/replay-format.md](docs/replay-format.md) what a saved game looks like.

## Development

You need Node.js 24+, pnpm, Rust with the `wasm32-unknown-unknown` target, and [`wasm-bindgen`](https://github.com/wasm-bindgen/wasm-bindgen/releases/tag/0.2.131) 0.2.131.

```bash
pnpm install
pnpm wasm      # build the engine
pnpm dev       # start the site
pnpm test && cargo test --workspace
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), and [docs/contributing-games.md](docs/contributing-games.md) for adding a game. Please report security problems [privately](SECURITY.md). What the site stores and who can see it is in [docs/privacy.md](docs/privacy.md), and what protects it in [docs/security.md](docs/security.md).

## License

[MIT](LICENSE). Licences of the packages used: [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

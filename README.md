# ZeroLuck

**No dice. No luck. Just skill.**

An open-source home for strategy board games with perfect information, played in the browser against a local AI or a friend. No accounts, no ads, no game server.

> **Status: early development.** Nine Men's Morris, Twelve Men's Morris, Bagh-Chal, Gomoku, Hex, Fanorona and Hnefatafl can be played against the computer, by two people on one device, or with a friend by invite link. Online play has only been tried between browsers on one computer so far, and [some networks will block it](docs/multiplayer-limitations.md). See [PROGRESS.md](PROGRESS.md) for what works and [ROADMAP.md](ROADMAP.md) for what comes next.

Website: https://zeroluck.nemux.dev. It can be installed and works offline, except for online play. Something does not work? See [troubleshooting](docs/troubleshooting.md).

## How it is built

| Path | What it holds |
| --- | --- |
| `crates/game-core` | The contract every rules engine implements |
| `crates/ai-core` | Deterministic alpha-beta search shared by the games |
| `crates/morris`, `bagh-chal`, `gomoku`, `hex`, `fanorona`, `tafl` | Rules and evaluation of each game. |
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

# ZeroLuck

**No dice. No luck. Just skill.**

An open-source home for strategy board games with perfect information, played in the browser against a local AI or a friend. No accounts, no ads, no game server.

> **Status: early development.** Nothing is playable on the site yet. See [PROGRESS.md](PROGRESS.md) for what works and [ROADMAP.md](ROADMAP.md) for what comes next.

Website: https://zeroluck.nemux.dev

## How it is built

| Path | What it holds |
| --- | --- |
| `crates/game-core` | The contract every rules engine implements |
| `crates/ai-core` | Deterministic alpha-beta search shared by the games |
| `crates/morris` | Nine Men's Morris rules and evaluation |
| `crates/wasm-engine` | WebAssembly bindings |
| `packages/engine` | TypeScript entry point to the engine |
| `apps/web` | The website (React, Vite) |

The interface, the AI, replays and online play all use the same rules engine.

## Development

You need Node.js 24+, pnpm, Rust with the `wasm32-unknown-unknown` target, and [`wasm-bindgen`](https://github.com/wasm-bindgen/wasm-bindgen/releases/tag/0.2.131) 0.2.131.

```bash
pnpm install
pnpm wasm      # build the engine
pnpm dev       # start the site
pnpm test && cargo test --workspace
```

## License

[MIT](LICENSE)

# Contributing

Thank you for helping. Bug reports, rules corrections, translations and code are all welcome.

## Before you start

- For anything larger than a small fix, open an issue first, so nobody works in vain.
- To add a game, follow [docs/contributing-games.md](docs/contributing-games.md).
- Report security problems [privately](SECURITY.md).
- [ROADMAP.md](ROADMAP.md) shows what is planned, [PROGRESS.md](PROGRESS.md) what works today.

## Set up

The [README](README.md#development) lists the tools and commands. Before opening a pull request:

```bash
cargo fmt --all && cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
pnpm typecheck && pnpm lint && pnpm test
pnpm licenses:write   # only after changing dependencies
```

CI runs the same checks plus browser tests. A pull request is merged only when CI is green.

## What we look for

- **Perfect information, no chance.** Games with dice, shuffled cards or hidden pieces do not fit here.
- **One set of rules.** The rules live in the Rust engine. The interface, the AI, replays and online play must not repeat them.
- **Sources for rules.** Say which published rules you followed, and write down choices where sources disagree.
- **Claims with numbers.** Do not call an AI strong, or a board fast, without a measurement someone else can repeat.
- **Both languages.** Every visible text exists in English and Russian. If you know only one, say so in the pull request.
- **Usable by everyone.** Boards must work with a keyboard, a screen reader and reduced motion.
- **No tracking.** No analytics, ads, accounts or paid services.

## Licences

The project is [MIT](LICENSE), and so is your contribution. Do not copy GPL code, or art, sounds and texts whose licence does not allow it. This also holds for output of AI tools: you are responsible for what you submit.

## Commits

Use short messages in the [Conventional Commits](https://www.conventionalcommits.org/) style, such as `fix(morris): allow flying with three men`. Pull requests are squashed into one commit.

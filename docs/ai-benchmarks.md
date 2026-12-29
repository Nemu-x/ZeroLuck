# AI benchmarks

Measured on 30 December 2026 on a shared 28-thread desktop, Rust 1.94.1, four games at a time. Node-limited results can be repeated exactly with the same version of the code. Timed results depend on the machine.

Every opening is a fixed sequence of placements, all different under the symmetries of the board, and is played twice with the sides swapped. The score counts a draw as half a point. The error is a 95% interval over opening pairs. "Within noise" means that the interval contains 50%.

There were no illegal moves, timeouts or unfinished games in any of these matches.

## Levels

Each engine with its own limits, with time budgets multiplied by 0.02 to make the match short:
`ai-lab levels --time-scale 0.02 --pairs 40`

| First | Second | Games | W / D / L | Score of first | Average depth |
| --- | --- | --- | --- | --- | --- |
| casual | beginner | 80 | 66 / 14 / 0 | 91.2% ± 4.1 | 2.0 / 1.0 |
| advanced | casual | 80 | 63 / 16 / 1 | 88.8% ± 4.9 | 3.7 / 2.0 |
| expert | advanced | 80 | 59 / 19 / 2 | 85.6% ± 6.0 | 8.5 / 3.9 |
| master | expert | 80 | 26 / 52 / 2 | 65.0% ± 4.2 | 13.2 / 9.6 |

The first three levels finish within these shortened budgets, so their results hold at full time too. Expert is slightly cut by the short clock.

Master against expert with a fifth of the real time (0.6 to 1.6 s for master), 32 games in two independent parts:
17 wins, 12 draws, 3 losses, 71.9%. Master averaged depth 13.6 and 15.7 in the two parts.

**Not proven here:** master against expert at full thinking time. The `AI tournament` workflow plays it.

## Baselines

`greedy` looks one turn ahead and `shallow` two, both with plain alpha-beta and the simple evaluation. Real node limits, 400 games each: `ai-lab match casual greedy --node-scale 1 --pairs 200`

| First | Second | W / D / L | Score of first |
| --- | --- | --- | --- |
| beginner | greedy | 123 / 22 / 255 | 33.5% ± 4.4 |
| casual | greedy | 374 / 26 / 0 | 96.8% ± 1.2 |
| casual | shallow | 374 / 26 / 0 | 96.8% ± 1.2 |
| advanced | shallow | 397 / 3 / 0 | 99.6% ± 0.4 |

Beginner is meant to be weaker than greedy: it is the same search with deliberate slips. The equal counts for casual are a coincidence; the games differ.

## New against old

`draft` is the first version: plain alpha-beta with a table and the hand-made evaluation (`eval=v1`). 20,000 nodes per move:
`ai-lab match full draft --nodes 20000 --pairs 150 --skip 12000 --plies 6`

| First | Second | What it shows | Games | W / D / L | Score of first |
| --- | --- | --- | --- | --- | --- |
| full | draft | everything | 300 | 239 / 37 / 24 | 85.8% ± 3.4 |
| full | full,eval=v1 | evaluation, with the new search | 300 | 190 / 73 / 37 | 75.5% ± 3.5 |
| draft,eval=standard | draft | evaluation, with the old search | 200 | 142 / 31 / 27 | 78.8% ± 4.5 |
| full,eval=v1 | draft | search, with the old evaluation | 300 | 170 / 75 / 55 | 69.2% ± 4.1 |

At 10 ms per move instead of a node limit, `full` against `draft` scored 74 / 18 / 8 in 100 games, 83.0% ± 6.2.

These openings were not used for tuning.

## Search techniques

`full` against itself with one technique switched off, 400 games each at 20,000 nodes per move (`--pairs 200 --skip 12000 --plies 6`), and the nodes needed to search 60 fixed positions to depth 8 (`ai-lab bench --pairs 60`):

| Switched off | Score of `full` | Verdict | Nodes to depth 8 |
| --- | --- | --- | --- |
| nothing | | | 1.25 million |
| reductions | 55.4% ± 2.8 | helps | 3.65 million |
| partial iterations | 52.0% ± 1.7 | helps | |
| move hints | 55.4% ± 2.5 | helps | 1.85 million |
| quiescence | 51.0% ± 2.8 | within noise | 0.95 million |
| principal variation search | 48.2% ± 2.6 | within noise | 1.31 million |
| aspiration windows | 51.9% ± 2.6 | within noise | 1.22 million |

Principal variation search, aspiration windows and quiescence have no proven gain in playing strength with the final weights. They stay because they showed no proven loss either: the first saves about 5% of the nodes at a fixed depth, and the last resolves captures at the horizon.

## Speed

| Build | Nodes per second |
| --- | --- |
| Native, one thread per game | 3 to 6 million |
| WebAssembly in Node.js 24, one position | 4.4 million (master, 14 million nodes, depth 16, 3.2 s) |

Phones were not measured.

## Tactics

`crates/morris/tests/ai.rs` holds 29 forced wins of one to five turns and 16 positions where at most a quarter of the moves avoids a loss within two to four turns. It also derives lost positions that can only be saved by a third repetition or by the quiet-move limit. The expected answers are checked at test time by an exhaustive search over the rules, without table, pruning or evaluation. The engine solves all of them within 300,000 nodes. "Avoids a loss" is only checked up to the stated number of turns.

## Running it

```bash
cargo run --release -p ai-lab                    # shows all options
cargo run --release -p ai-lab -- levels --time-scale 0.02 --pairs 40 --json levels.json --md levels.md
```

Larger matches run in the `AI tournament` workflow, weekly or on demand.

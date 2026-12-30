# AI benchmarks

Measured on 30 December 2026 on a shared 28-thread desktop, Rust 1.94.1, four games at a time. Node-limited results can be repeated exactly with the same version of the code. Timed results depend on the machine.

Every opening is a fixed sequence of placements, all different under the symmetries of the board, and is played twice with the sides swapped. The score counts a draw as half a point. The error is a 95% interval over opening pairs. "Within noise" means that the interval contains 50%.

The tables down to "Tactics" are about Nine Men's Morris. [Bagh-Chal](#bagh-chal), [Gomoku](#gomoku) and [Hex](#hex) follow after that.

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

## Bagh-Chal

The two sides play different roles, so the results of the first player are also given for each side, as wins / draws / losses. 200 openings of four random actions, each played twice: `ai-lab bagh-chal match casual beginner --pairs 200 --plies 4`

| First | Second | Games | All | As goats | As tigers |
| --- | --- | --- | --- | --- | --- |
| beginner | newcomer | 400 | 91 / 126 / 183 | 3 / 65 / 132 | 88 / 61 / 51 |
| beginner | random | 400 | 258 / 104 / 38 | 58 / 104 / 38 | 200 / 0 / 0 |
| casual | beginner | 400 | 351 / 41 / 8 | 152 / 40 / 8 | 199 / 1 / 0 |
| advanced | casual | 400 | 259 / 130 / 11 | 66 / 125 / 9 | 193 / 5 / 2 |
| expert | advanced | 400 | 212 / 173 / 15 | 55 / 135 / 10 | 157 / 38 / 5 |
| master | expert | 200 | 158 / 42 / 0 | 61 / 39 / 0 | 97 / 3 / 0 |

Master against expert ran at a twentieth of the real thinking time, in five separate parts.

`newcomer` is a small program that sees captures and threats already on the board and otherwise plays anywhere. It stands in for a person who has just read the rules. No people were measured.

## Gomoku

200 openings of three stones, by turns under the freestyle and the standard rules, each played twice: `ai-lab gomoku match casual beginner --pairs 200 --plies 3`

| First | Second | Games | W / D / L |
| --- | --- | --- | --- |
| beginner | newcomer | 400 | 223 / 0 / 177 |
| beginner | learner | 400 | 156 / 3 / 241 |
| beginner | random | 400 | 400 / 0 / 0 |
| casual | learner | 400 | 392 / 0 / 8 |
| casual | beginner | 400 | 398 / 0 / 2 |
| advanced | casual | 400 | 389 / 5 / 6 |
| expert | advanced | 400 | 332 / 8 / 60 |
| master | expert | 120 | 107 / 0 / 13 |

Master against expert ran at a fifth of the real thinking time, in five separate parts. `learner` is a newcomer that also answers rows of three.

## Hex

200 openings of two random stones on all four sizes in turn, each played twice: `ai-lab hex match casual beginner --pairs 200 --plies 2`. White moves first. Hex has no draws.

| First | Second | Games | W / L | As White | As Black |
| --- | --- | --- | --- | --- | --- |
| beginner | newcomer | 400 | 194 / 206 | 101 / 99 | 93 / 107 |
| beginner | learner | 400 | 80 / 320 | 36 / 164 | 44 / 156 |
| beginner | random | 400 | 400 / 0 | 200 / 0 | 200 / 0 |
| casual | learner | 400 | 189 / 211 | 99 / 101 | 90 / 110 |
| casual | beginner | 400 | 337 / 63 | 169 / 31 | 168 / 32 |
| advanced | casual | 400 | 393 / 7 | 197 / 3 | 196 / 4 |

The upper levels search, so the size of the board matters to them. `--variant 9x9` picks one:

| First | Second | Size | Games | W / L | As White | As Black |
| --- | --- | --- | --- | --- | --- | --- |
| expert | advanced | 7x7 | 100 | 72 / 28 | 46 / 4 | 26 / 24 |
| expert | advanced | 9x9 | 100 | 85 / 15 | 47 / 3 | 38 / 12 |
| expert | advanced | 11x11 | 100 | 92 / 8 | 48 / 2 | 44 / 6 |
| expert | advanced | 13x13 | 100 | 98 / 2 | 49 / 1 | 49 / 1 |
| master | expert | 7x7 | 24 | 17 / 7 | 11 / 1 | 6 / 6 |
| master | expert | 9x9 | 24 | 21 / 3 | 12 / 0 | 9 / 3 |
| master | expert | 11x11 | 24 | 22 / 2 | 12 / 0 | 10 / 2 |
| master | expert | 13x13 | 24 | 22 / 2 | 12 / 0 | 10 / 2 |

On 7x7 two random stones often decide the game before it starts, so good players win mostly with the same colour. Master against expert ran at a fifth of the real thinking time. `newcomer` heads home by the shortest way and blocks only when the other side is one stone from winning. `learner` also cuts whenever the other side is ahead. Both are crude programs, not people.

**Not proven for any of these games:** master against expert at full thinking time, and strength against people.

## Running it

```bash
cargo run --release -p ai-lab                    # shows all options
cargo run --release -p ai-lab -- levels --time-scale 0.02 --pairs 40 --json levels.json --md levels.md
```

Larger matches run in the `AI tournament` workflow, weekly or on demand.

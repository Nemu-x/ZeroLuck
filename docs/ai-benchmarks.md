# AI benchmarks

Measured on 30 December 2026 on a shared 28-thread desktop, Rust 1.94.1, four games at a time. Node-limited results can be repeated exactly with the same version of the code. Timed results depend on the machine.

Every opening is a fixed sequence of placements, all different under the symmetries of the board, and is played twice with the sides swapped. The score counts a draw as half a point. The error is a 95% interval over opening pairs. "Within noise" means that the interval contains 50%.

The tables down to "Tactics" are about Nine Men's Morris. [Bagh-Chal](#bagh-chal), [Gomoku](#gomoku), [Hex](#hex) and [Fanorona](#fanorona) follow after that, then [Twelve Men's Morris](#twelve-mens-morris). Those of Hnefatafl are on its [rules page](games/hnefatafl.md#computer-player), those of Raumschach on [its own](games/raumschach.md#computer-player).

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

At full thinking time master beat expert too, see [below](#master-against-expert-at-full-thinking-time).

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

## Fanorona

200 openings of four random actions, each played twice: `ai-lab fanorona match casual beginner --pairs 200 --plies 4`. White moves first.

| First | Second | Games | W / D / L | As White | As Black |
| --- | --- | --- | --- | --- | --- |
| beginner | newcomer | 400 | 198 / 18 / 184 | 108 / 8 / 84 | 90 / 10 / 100 |
| beginner | random | 400 | 326 / 16 / 58 | 167 / 10 / 23 | 159 / 6 / 35 |
| casual | newcomer | 400 | 342 / 21 / 37 | 181 / 7 / 12 | 161 / 14 / 25 |
| casual | beginner | 400 | 341 / 24 / 35 | 186 / 5 / 9 | 155 / 19 / 26 |
| advanced | casual | 400 | 398 / 0 / 2 | 198 / 0 / 2 | 200 / 0 / 0 |
| expert | advanced | 400 | 341 / 54 / 5 | 168 / 29 / 3 | 173 / 25 / 2 |
| master | expert | 90 | 63 / 22 / 5 | 30 / 12 / 3 | 33 / 10 / 2 |

`newcomer` always takes the largest group it can take right now and otherwise plays anywhere. Master against expert ran at a fifth of the real thinking time, in three separate parts, on a computer that was busy with other work. The step from casual to advanced is by far the largest: whoever looks at how the captures go on beats whoever only counts men.

**Not proven for any of these games:** strength against people.

## Twelve Men's Morris

The levels of the website, measured on 30 December 2026. 200 openings of four placements, by turns with and without flying, each played twice: `ai-lab twelve-mens-morris match casual beginner --pairs 200 --plies 4`

| First | Second | Games | W / D / L | Score of first | Moving first | Moving second |
| --- | --- | --- | --- | --- | --- | --- |
| beginner | newcomer | 400 | 72 / 2 / 326 | 18.2% ± 3.7 | 51 / 1 / 148 | 21 / 1 / 178 |
| beginner | random | 200 | 200 / 0 / 0 | 100% | 100 / 0 / 0 | 100 / 0 / 0 |
| casual | beginner | 400 | 398 / 2 / 0 | 99.8% ± 0.3 | 200 / 0 / 0 | 198 / 2 / 0 |
| advanced | casual | 400 | 301 / 19 / 80 | 77.6% ± 3.5 | 180 / 6 / 14 | 121 / 13 / 66 |
| expert | advanced | 400 | 282 / 18 / 100 | 72.8% ± 3.4 | 185 / 4 / 11 | 97 / 14 / 89 |
| master | expert | 150 | 85 / 10 / 55 | 60.0% ± 4.7 | 66 / 5 / 4 | 19 / 5 / 51 |

The last two rows ran at a twentieth of the real thinking time (`--time-scale 0.05`), master against expert in five separate parts, so they depend on the machine. In one of the five parts, 51.7% ± 8.9, master's lead was within noise. `newcomer` closes a mill when it can, otherwise avoids moves that let the other side close one, and else plays anywhere.

**Moving first is a large advantage in this game**, at least after random openings. Each level against itself:

| Game | Level | Games | The side moving first: W / D / L |
| --- | --- | --- | --- |
| Twelve Men's Morris | advanced | 200 | 142 / 8 / 50 |
| Twelve Men's Morris | expert, a twentieth of the time | 60 | 49 / 2 / 9 |
| Nine Men's Morris | advanced | 200 | 73 / 59 / 68 |
| Nine Men's Morris | expert, a twentieth of the time | 60 | 24 / 29 / 7 |

More measurements of the search and the evaluation are in the [rules page](games/twelve-mens-morris.md#the-computer-player).

**Not proven:** strength against people.

## Master against expert at full thinking time

The results of the other levels are above. These matches were played by the `AI tournament` workflow on the machines of GitHub Actions, 12 games in each of three independent parts, every opening twice with the sides swapped. This is the only match here in which both levels had the time they have on the website.

| Game | Games | W / D / L | Score of master | Worst part |
| --- | --- | --- | --- | --- |
| Nine Men's Morris | 36 | 21 / 15 / 0 | 79.2% | 75.0% |
| Twelve Men's Morris | 36 | 24 / 1 / 11 | 68.1% | 58.3% |
| Bagh-Chal | 36 | 33 / 3 / 0 | 95.8% | 91.7% |
| Gomoku | 36 | 27 / 0 / 9 | 75.0% | 66.7% |
| Hex | 36 | 28 / 0 / 8 | 77.8% | 58.3% |
| Fanorona | 36 | 27 / 7 / 2 | 84.7% | 79.2% |

In Hnefatafl the same match ended 17 / 2 / 17, so Expert was given a limit there. Since then Master wins 51 / 0 / 9, see its [rules page](games/hnefatafl.md#levels). Raumschach was measured later on a desktop: Master wins 41 / 1 / 6, see its [rules page](games/raumschach.md#levels).

With 36 games the scores themselves are rough, and in Twelve Men's Morris the lead is the least certain.

## Running it

```bash
cargo run --release -p ai-lab                    # shows all options
cargo run --release -p ai-lab -- levels --time-scale 0.02 --pairs 40 --json levels.json --md levels.md
```

Larger matches run in the `AI tournament` workflow, weekly or on demand.

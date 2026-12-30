# AI architecture

The AI is ordinary game-tree search written in Rust. It runs on the player's device, in a Web Worker, and uses the same rules engine as the interface. There is no neural network, no server and no randomness. It is not perfect: Nine Men's Morris is solved, this program does not use the solution, and it can lose.

This page describes the shared search and Nine Men's Morris. How the others differ is in [Other games](#other-games).

Measured results are in [ai-benchmarks.md](ai-benchmarks.md).

| Path | What it holds |
| --- | --- |
| `crates/ai-core/src/lib.rs` | Search, independent of the game |
| `crates/ai-core/src/table.rs` | Transposition table |
| `crates/ai-core/src/level.rs` | Names of the levels and the Morris settings |
| `crates/catalog/src` | How each game plays each level |
| `crates/morris/src/eval.rs` | Morris evaluation, move ordering hints |
| `crates/morris/tests/ai.rs` | Tactical suite and behaviour tests |
| `crates/ai-lab` | Tournaments and benchmarks (native, not shipped) |

## Search

Iterative deepening alpha-beta with principal variation search, aspiration windows, killer and history ordering, late move reductions and a quiescence search over mill-closing moves. Each technique is a switch in `Features`, so `ai-lab` can measure it.

Decisions that are easy to get wrong:

- **A turn can take two actions.** Closing a mill keeps the same player on move for the capture. The score is negated only when the player changes, and only a finished turn costs depth. A turn is never evaluated halfway.
- **Repetition.** Inside the search the first repetition already scores as a draw, unless the game says otherwise. The side that is ahead avoids it and the side that is behind looks for it. The check comes before the table lookup, so a stored score cannot hide a repetition at the node itself.
- **Quiet-move limit.** Once the counter reaches 60, it becomes part of the table key (`search_key`), because the same board has another value close to the 100-turn draw. From there on the evaluation also fades towards zero, so a side that is ahead prefers progress. Depth is capped at 40, so an entry stored before the switch cannot reach past the limit.
- **Known approximation.** A draw score found through a repetition depends on the path that led to it, and the table does not record paths. This "graph history interaction" is accepted, as in most chess programs.
- **Proven scores.** Scores beyond `PROVEN` are only produced by the rules, never by the evaluation. They count from the node when stored in the table. Reductions cannot create a false one: a reduced search that finds a loss for every reply has still found it. Tests compare short proven scores with an exhaustive search.
- **Memory.** The table takes 16 bytes per entry: 32 MB for master, 16 MB for expert, less below.
- **Determinism.** With depth and node limits, the same position and the same table give the same answer. The clock exists only in the `stop` callback, which is asked every 1024 nodes and between iterations. The first iteration ignores it, so there is always a searched move.

## What a game can tell the search

All of these are optional methods of `Evaluate`. Their defaults keep the plain behaviour.

| Method | Meaning | Used by |
| --- | --- | --- |
| `mid_turn` | The player on move has begun a turn and must finish it. Such a position is not scored; beyond the horizon at most 12 such actions are played out in a line | Morris |
| `repetition_score` | What a repeated position is worth to the player on move. A draw by default | Hnefatafl |
| `in_check`, `answers` | He loses unless he answers a threat now, and the moves that can. Answers cost no depth | Hnefatafl, Raumschach |
| `checks` | Quiet moves that make such a threat. At most three in a line beyond the horizon | Hnefatafl |
| `noisy_moves` | The forcing moves without listing all moves | Hnefatafl, Raumschach |
| `reduction` | How much less deeply a late quiet move is tried first | Hnefatafl, Raumschach |
| `PASSES`, `pass` | The search may first try what happens if the player on move does nothing. If he stands well even then, his moves are not searched in full | Raumschach |
| `HISTORY_BITS` | How many bits of a move code tell quiet moves apart | Raumschach |
| `evaluate_as`, `side_salt` | Another evaluation for each side the program can play | Hnefatafl |

## Evaluation

A weighted sum of 16 features: pieces, closed mills, threats, forks, double and running mills, open pairs, blocked pieces, mobility, valuable points, who is on move, threats that cannot be blocked, and being nearly out of moves. There are seven sets of weights: early and late placing, moving on a crowded and on an open board, and flying by the player on move, by the opponent or by both.

The weights were made in two steps:

1. A logistic regression on the results of self-play games. `ai-lab dump` writes such data.
2. A stochastic search (SPSA): change all weights a little in random directions, play paired games between the two versions, move towards the winner. It used about 100,000 fast games at 1,200 to 2,500 nodes per move. The final weights are the average of the last seven checkpoints. This tuner was a throwaway tool and is not in the repository.

The features overlap, so a single weight says little on its own.

## Levels

These are the Morris settings, defined once in `level.rs`. The interface passes only a name and, to save battery, a time scale.

| Level | Depth in turns | Node limit | Time limit, soft to hard | Evaluation | Weaker move on purpose |
| --- | --- | --- | --- | --- | --- |
| beginner | 1 | 5,000 | 30 to 100 ms | simple | in half of the positions |
| casual | 2 | 30,000 | 150 to 400 ms | full, no quiescence | in 30% of the positions |
| advanced | 4 | 200,000 | 0.5 to 1.2 s | full | never |
| expert | 10 | 3,000,000 | 1.5 to 3 s | full | never |
| master | 40 | 20,000,000 | 3 to 8 s | full | never |

No new iteration starts after the soft limit, and the hard limit cuts the search. **These are ceilings.** Up to expert the depth usually ends the search far earlier, often within a tenth of a second, so the interface should add its own pause if an instant answer feels wrong. The depth caps are deliberate: they keep a level equally strong on a fast and on a slow device.

With a clock, `packages/ai-worker/src/levels.ts` works out what an action may cost and scales both limits down if a level could take longer. The longest times it assumes are 0.4, 0.4, 1.2, 3 and 8 seconds, from beginner to master, for every game. The rule is in [time-control.md](time-control.md). Depth and node limits stay as they are, so without a clock, or with plenty of time, a level plays as always.

The battery saver leaves the computer 40% of its thinking time. Up to Advanced this rarely changes a move, because the depth ends the search first. Finished games are judged with fixed node limits instead, see [analysis.md](analysis.md).

A weaker move is chosen from the moves that score only slightly below the best one. Which positions get one follows from the position itself, so games can be replayed exactly. A move that the level sees losing by force is never chosen.

## Other games

Every game maps the five names to settings of its own in `crates/catalog`.

**Bagh-Chal** uses the shared search. The beginner searches one turn for the tigers and two for the goats, counts only captured goats and trapped tigers, and picks a weaker move in 45% of the positions. Casual searches two turns and slips in 20%. The others never slip: advanced searches 4 turns, expert 6, and master 40 within 20 million nodes and 3 to 8 seconds.

**Gomoku** has its own threat search, because the board is large and most moves are pointless. Beginner and casual do not search at all: they look at the rows on the board. They always complete a four and block one, but overlook open threes in 76% and 20% of the positions, and choose among the 18 or 3 best-looking places. Advanced searches 2 stones deep, expert 4, and master 12 within 1.5 million nodes and 5 seconds.

**Hex** has its own Monte Carlo tree search, described in [games/hex.md](games/hex.md#computer-player). Even five playouts of it beat a newcomer almost always, so beginner and casual do not use it. They place one stone and count how many each side still needs if the other one passes. The beginner forgets to count for the other side in 65% of the positions, but neither level overlooks a win one stone away. Advanced plays 100 playouts, expert 3,000 and master 150,000 within 5 seconds.

**Fanorona** uses the shared search. Its evaluation plays captures out, which sees a lot without any depth, so the two weakest levels only count men. The beginner searches one turn and picks a weaker move in half of the positions. Casual searches two turns, but in 40% of the positions forgets that the other side will answer. Advanced uses the full evaluation after one turn, expert after 4, and master searches as deep as 5 million nodes and 3 to 6 seconds allow. Within a turn that goes on, the time limits drop to 30%.

**Hnefatafl** uses the shared search with weights of its own for each side. Beginner and casual get stronger settings for the attack than for the defence, and expert stops after 400,000 positions. The reasons are on its [rules page](games/hnefatafl.md#levels).

**Raumschach** uses the shared search. Beginner and casual look one turn ahead but play captures out, because a level that overlooks a piece being taken back loses even to a newcomer. The beginner counts only material and picks a weaker move in half of the positions; casual uses the full evaluation and does so in 30%. Advanced searches 4 turns, expert 6, and master as deep as the clock allows. More is on its [rules page](games/raumschach.md#computer-player).

## Solved databases: research note

Checked in December 2026.

- Ralph Gasser showed in 1993 that the game is a draw, with endgame databases of about 10^10 positions and an 18-ply search ([Solving Nine Men's Morris](https://library2.msri.org/books/Book29/files/gasser.pdf)).
- Gábor E. Gévay and Gábor Danner computed strong and "ultra-strong" solutions, which also tell better draws from worse ones ([paper](https://arxiv.org/abs/1408.0032)). They report 27 billion states for the standard game and a longest distance to a win of 206.
- **Size.** The standard ultra-strong database is 12 GB compressed and 78 GB unpacked, distributed as a torrent ([project page](https://www.inf.u-szeged.hu/~danner/mills)). That rules it out for a website that works offline.
- **Licence.** The project page puts the Malom source code under GPLv3. We found no separate licence statement for the database files. [Sanmill](https://github.com/calcitem/Sanmill), which can use a perfect database, is AGPL-3.0. ZeroLuck is MIT, so no code from either may be copied, and shipping the data would need the authors' permission first.
- **Rules.** The paper follows Gasser: a mill, even a double one, takes exactly one piece, and repetition is a draw. That matches ruleset 1.0. The draw after 100 quiet turns has no counterpart there, so some long database wins could be draws here. The exact handling of flying and blocked players must be checked against the source before any comparison.

Reasonable next steps are to use the database offline as a referee, counting how often the AI turns a won or drawn position into a worse one, or to compute our own small endgame tables (for example three against three) from the ZeroLuck rules, which avoids the licence question.

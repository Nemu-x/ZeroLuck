# Twelve Men's Morris

Game id `twelve-mens-morris`, ruleset 1.0. Code: `crates/morris`, type `TwelveMorris`.

It is [Nine Men's Morris](nine-mens-morris.md) with four more lines on the board and twelve pieces for each player. Morabaraba, played as a sport in southern Africa, is a close relative.

## Board

The same 24 points and numbers as in Nine Men's Morris. Besides its lines there are four diagonals, each joining one corner of the outer, middle and inner ring:

| Diagonal | Points | Notation |
| --- | --- | --- |
| top left | 0, 8, 16 | a7, b6, c5 |
| top right | 2, 10, 18 | g7, f6, e5 |
| bottom right | 4, 12, 20 | g1, f2, e3 |
| bottom left | 6, 14, 22 | a1, b2, c3 |

That makes 20 possible mills and 40 connections between neighbours. Every corner belongs to three mills, every side point to two.

## Rules

1. Each player has twelve pieces. The first player begins, then the players take turns.
2. **Placing.** While you have pieces in reserve, you must put one on any empty point.
3. **Full board.** If all 24 pieces are on the board, nobody can move and the game is a draw. If the last piece closes a mill, the capture comes first, there is a free point again, and the game goes on.
4. **Moving.** With an empty reserve you move one piece along a line, diagonals included, to a neighbouring empty point.
5. **Flying.** With an empty reserve and exactly three pieces, you may move a piece to any empty point. The engine can also play without this rule.
6. **Mills.** Three pieces of one colour along any line are a mill, and **the diagonals count**. Closing a mill, in any phase, takes one opposing piece off the board for good. Closing two or three at once still takes only one. Opening a mill and closing it again counts again.
7. **Protection.** A piece in a mill can be taken only if all opposing pieces are in mills.
8. **Losing.** With an empty reserve, you lose if it is your turn and you have two pieces or no legal move (unless the board is full).
9. **Other draws.** The third occurrence of a position, or 100 turns in a row without a capture once both reserves are empty. A turn is the action of one player.

## Where the sources disagree

| Question | ZeroLuck | What the sources say |
| --- | --- | --- |
| Do diagonal mills count? | Yes | Yes: [Novel Games](https://www.novelgames.com/twelvemensmorris) rewards any straight line of three, and [Gambiter](https://gambiter.com/tabletop/Morabaraba.html) (Morabaraba) any line drawn on the board. No: [Board and Pieces](https://sites.google.com/site/boardandpieces/list-of-games/twelve-mens-morris) uses the diagonals for movement only. |
| Flying? | Yes, with three pieces | Yes: Novel Games, Gambiter and [Wikipedia on Morabaraba](https://en.wikipedia.org/wiki/Morabaraba). Board and Pieces calls it optional and starts it at four pieces. |
| Full board after placing? | Draw | Draw: Novel Games and [Wikipedia on Nine Men's Morris](https://en.wikipedia.org/wiki/Nine_men%27s_morris), in its section on this variant. The others do not mention it. |
| Several mills at once? | One capture | One: Gambiter and Wikipedia on Morabaraba. |
| May a mill be opened and closed again and again? | Yes | Yes in general. Wikipedia reports that the South African tournament rules forbid closing a mill again on the very next move if it was opened to close another one. |
| Draw without captures? | 100 turns, or a third repetition | Morabaraba: ten moves once a player is down to three pieces (Gambiter, Wikipedia). |

Reasons:

- **Diagonal mills count**, because a line on the board that looks like all others but does not count is easy to get wrong, and most of the sources above count it.
- **A full board is a draw.** By rule 8 alone the first player, who has to move first, would lose for a reason that has nothing to do with the play.
- **Everything else is the same as in our Nine Men's Morris**, so that nobody has to learn two sets of details. That is why the short Morabaraba draw and the tournament rule about opened mills are left out. This is not an implementation of the Morabaraba tournament rules. We could not open that rulebook itself and know it only through Wikipedia.

## The computer player

The search and the five levels are the shared ones from `crates/ai-core`, unchanged. The evaluation uses the same kinds of features as in Nine Men's Morris, counted on this board, but it has its own weights. It values the middle ring and the corners separately, because here a corner belongs to three mills.

The weights were made for this game in two steps: a logistic regression on 9,000 self-play games, averaged with the nine-piece weights, then about 290,000 fast paired games of stochastic search (SPSA). The tuner was a throwaway tool and is not in the repository..

Measured on 30 December 2026 on a shared desktop, three games at a time. Every opening is played twice with sides swapped, a draw counts as half a point, and the error is a 95% interval over opening pairs. There were no illegal moves or unfinished games.

### Levels

| First | Second | Limits | Games | W / D / L | Score of first |
| --- | --- | --- | --- | --- | --- |
| casual | beginner | real node limits | 300 | 299 / 1 / 0 | 99.8% ± 0.3 |
| advanced | casual | real node limits | 300 | 238 / 18 / 44 | 82.3% ± 3.7 |
| expert | advanced | node limits x 0.05 | 120 | 84 / 9 / 27 | 73.8% ± 5.9 |
| master | expert | node limits x 0.05 | 120 | 72 / 9 / 39 | 63.8% ± 5.1 |

The last row is the sum of four parts of 30 games with different openings; each part by itself had master ahead, one of them within noise. A second run with 2% of the real thinking time and 80 games per pair gave the same order: 100%, 83.1%, 71.9% and 58.1% ± 5.7. In its last match some moves ran over their very short time limit, because the machine was busy.

The levels as the website plays them, with the results of each side, are in [ai-benchmarks.md](../ai-benchmarks.md#twelve-mens-morris). They also show that moving first is a large advantage here.

**Not measured:** expert and master at their full limits, and strength against people.

### Evaluation

20,000 nodes per move, openings of six placements:

| First | Second | Games | W / D / L | Score of first |
| --- | --- | --- | --- | --- |
| own weights | nine-piece weights | 700 | 353 / 58 / 289 | 54.6% ± 2.2 |
| own weights | hand-made first draft (`eval=v1`) | 300 | 206 / 10 / 84 | 70.3% ± 3.9 |
| full engine | first version of search and evaluation (`draft`) | 300 | 204 / 16 / 80 | 70.7% ± 3.8 |

The gain over the borrowed weights is real but small.

```bash
cargo run --release -p ai-lab -- levels --game twelve-mens-morris --node-scale 0.05 --pairs 60
cargo run --release -p ai-lab -- match full full,eval=nine --game twelve-mens-morris --nodes 20000 --plies 6 --skip 12150 --pairs 350
```

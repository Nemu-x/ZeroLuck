# Gomoku

Rules version 1.0. The code is in `crates/gomoku`.

## Rules

- The board has 15×15 points and starts empty.
- Players take turns placing one stone of their colour on any empty point. Stones are never moved or removed.
- The first player to complete a winning line, horizontal, vertical or diagonal, wins.
- If the board fills up without one, the game is a draw.

There are two rulesets. A game uses one of them from start to finish. The ruleset is part of the saved state and of the position key, so states of the two never mix.

| Ruleset | Winning line | Six or more in a row |
| --- | --- | --- |
| `Freestyle` | Five or more stones | Wins |
| `Standard` | Exactly five stones | Counts for nothing, the game goes on |

In standard, a stone that makes an overline in one direction and an exact five in another wins by the five. The restriction is the same for both players. This is not Renju, which also forbids some moves to the first player. Renju is not implemented.

Both rulesets are in tournament use: Gomocup, the competition for programs, runs [freestyle and standard on 15×15](https://gomocup.org/detail-information/), and the 2018 team world championship [counted only exact fives](https://sites.google.com/view/tgwc2018/home/regulations).

## The first player's advantage

It is large. Allis, van den Herik and Huntjens [showed that the first player wins by force](https://aaai.org/?p=69164) in two common variants, using threat-space search and proof-number search. According to a [summary of that work](https://www.ics.uci.edu/~eppstein/cgt/gomoku.html), one variant counts overlines and the other does not. Our own matches show it too: see [Measurements](#measurements).

Competitions therefore restrict the opening. [Wikipedia](https://en.wikipedia.org/wiki/Gomoku) lists these rules:

| Rule | How it goes |
| --- | --- |
| Pro | The first stone goes to the centre, the second anywhere. The first player's next stone must be at least three points away from the centre |
| Long pro | As above, but at least four points away |
| Swap | One player places two black stones and one white. The other picks a colour |
| Swap2 | As swap, but the other player has a third choice: add one black and one white stone and let the opponent pick the colour |

World championships used pro in 1989 and 1991, when Black won about 67% of the games, and have used swap2 since 2009.

**None of these is implemented.** A game in version 1.0 has no opening restriction. Swap2 would need actions other than placing a stone, and a turn order that does not alternate, so it belongs in a later rules version.

## Coordinates and encodings

- Columns are `a` to `o` from left to right, `i` included. Rows are `1` to `15` from bottom to top. The centre is `h8`.
- A cell index runs row by row from the top-left corner: `a15` is 0, `o15` is 14, `h8` is 112, `o1` is 224. A move code is the cell index.
- A saved state is 62 bytes: format version (1), ruleset (0 freestyle, 1 standard), then 15 rows for the first player and 15 for the second. A row is a little-endian 16-bit number with bit 0 for column `a`.

The side to move follows from the number of stones. Loading rejects overlapping stones, bits outside the board, impossible stone counts, two winners, and winning lines that no single last move could have made. Move order is not stored, so the last move has to come from the game record.

## How the computer plays

**Shapes.** For every empty point, direction and player, the engine knows what a stone there would make: a five, an open four (two ways to finish), a four (one way), an open three (with or without a gap), a closed three, or a two. The answer depends on five points to each side. It comes from a table built from the definitions, one for each ruleset, so in standard an overline is never taken for a five or for a threat. A move updates only the points around it. The evaluation is a weighted sum of these shapes, with weights chosen by hand.

**Threat search.** The engine first looks for a win by fours alone, then for one that also uses open threes. The attacker tries only threats. The defender gets every reply that does not lose at once, including fours of their own, so a win found this way is a proof.

**Main search.** An iterative alpha-beta search looks at up to 14 promising points per position, 30 at the root. When there is a four to block or an open three to answer, it looks at exactly the replies that hold. Before settling on a move, it checks with the threat search that the opponent has no forced win after it.

A score of `MATE - n` means a proven win in at most `n` plies. A shorter one may exist. A position that looks lost only because every move *tried* loses is scored near `-HOPELESS` instead.

`ai-core` was not used, because its search expands every legal move and has no place for forced replies or threat sequences. `gomoku::search` has the same form: limits, a memory table, a `stop` callback and a report.

### Strength

`max_depth` and `max_nodes` set the level. Depth 1 has no threat search, depths 2 and 3 look for wins by fours, and 4 or more also by open threes. Every level completes a five, blocks one, and answers an open three with a move that holds.

The result depends only on the position, the limits and what the table already holds. For a reproducible search, start with a new table and use a `stop` that always returns false. `Table::new(bits)` takes 24 bytes times 2 to the power of `bits`, and does not grow.

## Measurements

Each opening is three random stones near the centre, played once with each colour, half of the games in each ruleset. Levels are written as (depth, nodes per move).

| Stronger side | Against | Games | Won | Drawn | Lost |
| --- | --- | --- | --- | --- | --- |
| (1, 0) | One-move greedy player | 60 | 34 | 6 | 20 |
| (4, 3000) | One-move greedy player | 40 | 39 | 0 | 1 |
| (2, 500) | (1, 0) | 60 | 47 | 6 | 7 |
| (4, 3000) | (2, 500) | 60 | 50 | 0 | 10 |
| (6, 20000) | (4, 3000) | 60 | 45 | 2 | 13 |
| (10, 100000) | (6, 20000) | 24 | 12 | 0 | 12 |

The last row shows no gain. The first player won 22 of those 24 games, so at that level the colour decides more than the search does. The engine has not been played against other programs or rated players.

On one desktop computer, a position with ten stones took about 0.1 s for 100,000 nodes and 1.1 s for a million in WebAssembly (Node.js), reaching depths 6 and 8. Phones were not measured. Native and WebAssembly builds chose the same moves.

To repeat the matches: `cargo test -p gomoku --test ai -- --ignored --nocapture ladder`.

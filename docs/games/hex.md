# Hex

Rules, engine and computer player in `crates/hex`. Ruleset 1.0.

## Rules

- The board is a rhombus of 7x7, 9x9, 11x11 (default) or 13x13 hexagons.
- The first player connects the **top and bottom** rows, the second player the **left and right** columns. A corner cell belongs to both sides that meet there.
- Players take turns placing one stone on an empty cell. Stones never move and are never captured.
- Whoever joins their two sides with an unbroken chain wins at once. A full board always has exactly one winner, so there are no draws.
- A cell at column `c`, row `r` touches left, right, up, down, up-right (`c+1, r-1`) and down-left (`c-1, r+1`). Draw each row half a cell further right than the row above.

## Pie rule

The first stone is a big advantage, so the second player may answer it with a swap instead of a stone. The option is on by default, exists for that one turn only, and can be turned off.

There are two common conventions. Either the players exchange colours and sides, or the stone changes hands. ZeroLuck uses the second:

- The lone stone becomes the second player's.
- It moves to its mirror cell: column and row change places, so `b7` becomes `g2`. This turns "near my side" into "near your side", so the stone is worth to its new owner exactly what it was worth to the old one.
- The first player is on move again.

Nobody's colour, sides or seat ever change. `Player::First` is the same person from the first stone to the last, in the state, in replays, in saved games and in online matches. The interface has to show that the stone jumped.

## Moves and saved states

| | |
| --- | --- |
| Move code | `row * 16 + column` for a stone, `256` for a swap |
| Notation | column letter and row number from the top-left corner (`f6`), or `swap` |
| Bytes | version, size, pie rule, swapped, then two bits per cell, row by row (0 empty, 1 first, 2 second) |

A state holds no move history, because nothing in the rules depends on it. The player on move follows from the number of stones and the swap flag. `deserialize` refuses wrong lengths, unknown values, stone counts that turns cannot produce, a swap without the pie rule or without a stone, and boards where play went on after a win.

The engine also accepts sizes from 3x3 up. They are meant for lessons and tests.

`Hex::board_view` returns what a board needs: size, whether a swap is legal now, whether one was made, then a byte per cell row by row. The low two bits are the owner, and 4 is added on the winning chain. `Hex::winning_path` gives that chain in order, from side to side, as move codes.

## Computer player

`hex::search` is a Monte Carlo tree search. The shared alpha-beta search needs a good static score, and Hex has no cheap one. With a shortest-path score it lost every measured game (see below).

- **Playouts** fill the board at random, except that a cut bridge is completed. A full board has one winner, so no judgement is needed.
- **RAVE:** a cell the winner holds at the end counts as good for the winner in every node on the way. This guides nodes that have few visits.
- **Fill-in:** a cell is dead if no colouring of its neighbours lets it join two chains. A pair of cells is captured if either stone of the opponent there can be killed from the other cell. Both are filled in, which does not change who wins.
- **Virtual connections** (Anshelevich's AND and OR rules) are computed once in nodes with 128 visits, for both colours. They either prove the node or give the **must-play region**, outside which every move loses.
- **Proofs** travel up the tree. A score of `MATE` or `-MATE` is a proof, not an estimate. In a lost position the search looks for the most stubborn move instead.

Limits are a number of playouts and a seed. Time enters only through the `stop` callback, asked every 16 playouts. Equal positions, limits and seeds give equal reports. The tree stops growing at about one million nodes of 28 bytes.

### Use of the pie rule

- **Answering:** after a swap the position is the same one in a mirror with the players exchanged, so its value is exactly the opposite. The AI searches for its best stone and swaps if that still leaves it below even.
- **Opening:** it picks, by seed, from a short list of stones that won 10 to 13 of 24 (9x9), 9 to 11 of 20 (11x11), 18 to 20 of 40 (7x7) or 9 of 16 (13x13) games of self-play for the opener. With so few games the list means "not clearly good or bad", nothing more. Half of the seeds use the same stone turned by 180 degrees.

### Measurements

Measured on one desktop core per match, three matches at a time. In each pair of games both players open once with the same stone from an outer column; the pie rule is off.

| Match, equal time per move | 7x7 | 9x9 | 11x11 | 13x13 |
| --- | --- | --- | --- | --- |
| against shared alpha-beta with a shortest-path score, 100 ms | 35-1 | 36-0 | 24-0 | 24-0 |
| against itself without fill-in, connections and proofs, 100 ms | 62-22 | 57-27 | 38-22 | 28-14 |
| against itself without bridge replies in playouts, 100 ms | | | 27-9 | |
| 200 ms against 50 ms | 41-19 | 40-20 | 18-6 | 20-4 |

These are small samples: 38-22 could be a much smaller advantage. Settings were tuned on 11x11 at 40 ms per move in matches of 60 to 90 games, where most candidates were within the noise.

Speed in WebAssembly (Node.js, same desktop, one early position, 100,000 playouts): about 143,000 playouts a second on 9x9, 96,000 on 11x11 and 69,000 on 13x13, with about 30 MB of memory. Phones were not measured.

Against exhaustive search every proof was right and every won position stayed won: 674 positions on 3x3, 2,431 on 4x4 and 1,563 on 5x5 with 12 or more stones. All of them were proven within 300, 2,000 and 3,000 playouts.

To repeat a match: `cargo run --release -p hex --example hex-arena -- 11 100 10 mcts study=0`.

## Known gaps

- Strength against people or other Hex programs is unmeasured. All results above are against our own baselines.
- Alpha-beta was tried only with a shortest-path score, not with electrical resistance or virtual connections.
- The connection search keeps few connections per pair and never joins them across a side of the board. It misses larger edge templates and long ladders, which the tree then has to find.
- Openings are not solved, not even on 7x7. A swap decision near even is a guess.
- Each move is searched from scratch. The tree is not kept between moves.

## Sources

Ideas only, no code was taken from them:

- V. Anshelevich, [A hierarchical approach to computer Hex](https://www.cs.auckland.ac.nz/courses/compsci767s2c/resources/VAnshelevich-ARTINT.pdf)
- B. Arneson, R. Hayward, P. Henderson, Monte Carlo Tree Search in Hex, 2010
- S. Huang and others, [MoHex 2.0: a pattern-based MCTS Hex player](https://webdocs.cs.ualberta.ca/%7emmueller/ps/2013/2013-CG-Mohex2.0.pdf), 2013
- HexWiki, [Swap rule](https://www.hexwiki.net/index.php/Swap_rule)

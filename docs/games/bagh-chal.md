# Bagh-Chal

The Nepali game of tigers and goats. Four tigers hunt; twenty goats try to leave them no move.
This page describes ruleset 1.0 of the `bagh-chal` crate.

## Rules

**Board.** 25 points in a 5x5 grid, named `a1` (bottom left) to `e5`. Every point is joined to its
neighbours along rows and columns. Diagonals run only through points whose row and column numbers
add up to an even number: the corners, the centre and every second point between them.

**Start.** Tigers stand on the four corners. All goats are in hand. Goats go first, then turns alternate.

**Goats** put one goat on any empty point each turn. Until the twentieth goat is on the board, none of
them may move. After that a goat steps along a line to an empty neighbouring point. Goats never jump.

**Tigers** move from their first turn on. A tiger either

- steps along a line to an empty neighbouring point, or
- jumps over a neighbouring goat to the empty point right behind it on the same line and removes the goat.

A turn holds one jump at most. Capturing is optional. Tigers cannot be jumped.

**Tigers win** when they capture the fifth goat, or when the goats have to step and have no step left.

**Goats win** when no tiger can step or jump. A tiger that can still jump is not trapped.

**Draw** when the same position (board, goats in hand, side to move) occurs for the third time, or after
100 turns in a row, counting both sides, without a placement or a capture.

## Where sources differ

| Question | Readings | Chosen here |
| --- | --- | --- |
| Captures to win | Five in all four sources. Ludoteka adds that the traditional goal is all goats, but that this is rarely played for | Five |
| Jumps per turn | [Wikipedia][w] and [Baghchal.net][n] say one goat at a time; [Ludoteka][l] and [Lemery Games][g] describe single jumps and no chains | One |
| Repetition | Wikipedia and Ludoteka: once all goats are in, a move may not recreate an earlier position. Lemery Games: no shuttling between two points if there is another move, and a draw if the same moves are made three times in a row | Draw on the third occurrence |
| Goats without a step | Baghchal.net and the paper by Lim and Nievergelt: tigers win. The others are silent | Tigers win |

The ban on repeated positions is the more common written rule. We still use the draw. With a ban, a move
can be illegal because of something that happened thirty turns ago, which players cannot see on the board,
and a side can run out of legal moves in a position that is not lost; the sources do not say what happens
then. With the draw, legal moves depend only on what is on the board. The price is that a side in trouble
may save itself by repeating.

The 100-turn limit is our own addition, taken over from our Nine Men's Morris. It keeps games and saved
states bounded. It is not a traditional rule.

Sources: [Wikipedia][w], [Ludoteka][l], [Lemery Games rulebook (PDF)][g], [Baghchal.net][n].

[w]: https://en.wikipedia.org/wiki/Bagh-chal
[l]: https://ludoteka.com/bagh-chal-en.html
[g]: https://cdn.shopify.com/s/files/1/2789/2234/files/Bagh_Chal_rules_ENG.pdf
[n]: https://baghchal.net/rules

## Notation

`c3` places a goat, `a1-b2` is a step, `a1xc3` is a jump from a1 to c3 that captures on b2.

## Computer player

Alpha-beta search with a separate score for each side. Tigers count captured goats, goats under attack and
free steps. Goats count trapped tigers, holes that tigers cannot walk into, and goats on the rim and in the
corners. The weights were set by hand and have not been tuned.

Strength is set by search depth. In each row, every one of 100 random four-turn openings was played twice, so
that both depths had both sides. Results are wins / draws / losses of the deeper search.

| Depths | Deeper as goats | Deeper as tigers |
| --- | --- | --- |
| 2 against 1 | 64 / 30 / 6 | 95 / 3 / 2 |
| 3 against 2 | 59 / 22 / 19 | 64 / 26 / 10 |
| 4 against 2 | 45 / 51 / 4 | 89 / 11 / 0 |
| 5 against 3 | 69 / 30 / 1 | 71 / 13 / 16 |
| 6 against 4 | 29 / 62 / 9 | 81 / 16 / 3 |

These games compare our own settings with each other. They say nothing about strength against people or other
programs. To repeat them:

```sh
cargo test --release -p bagh-chal --test ai ladder -- --ignored --nocapture
```

Lim Yew Jin and Jurg Nievergelt report in ["Tigers and Goats is a draw"][p] (Games of No Chance 3, 2009) that
the game is a draw with best play. We know the paper only from its abstract and quoted passages and have not
checked its exact rules on repetition against ours. This engine uses none of its data and does not play perfectly.

[p]: https://library2.msri.org/books/Book56/files/22jin.pdf

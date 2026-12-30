# Raumschach (Maack's space chess, 5x5x5)

Engine: `crates/raumschach`, ruleset `raumschach` 1.0. Ferdinand Maack published the
game from 1907 on and kept changing it. This is the form most often described today.
Read on 30 December 2026:

- Ferdinand Maack, [Raumschach: Einführung in die Spielpraxis](https://archive.org/details/space-chess-introduction-to-game-practice-ferdinand-maack) (1919), as a machine-read text, and [Anleitung zum Raumschach](https://archive.org/details/anleitungzumrau00maacgoog) (1908).
- Ralf Binnewirtz, [Ein Streifzug durch die Raumschach-Historie](https://www.thbrand.de/downloads/231028_RB_raumschach_historie.pdf) (2023).
- Wikipedia, [Three-dimensional chess](https://en.wikipedia.org/wiki/Three-dimensional_chess), which takes the starting position from Dickins, *A Guide to Fairy Chess*.
- The [rules page of Jocly](https://unpkg.com/jocly@0.9.13/dist/browser/games/chessbase/raumschach-rules.html).

The page of the Chess Variant Pages could not be read by a program, and the books of
Dickins and Pritchard were not at hand, so nothing here rests on them directly.

## Rules in short

The board is a cube of 125 cells: five levels A to E from bottom to top, each with
files a-e and ranks 1-5. `Bc2` is level B, file c, rank 2. White (`Player::First`)
moves first. Whoever mates the king wins.

| Level | Rank | From file a to e |
| --- | --- | --- |
| A | 1 | rook, knight, **king**, knight, rook (White) |
| A | 2 | five pawns (White) |
| B | 1 | bishop, unicorn, **queen**, bishop, unicorn (White) |
| B | 2 | five pawns (White) |
| D | 5 | unicorn, bishop, **queen**, unicorn, bishop (Black) |
| D | 4 | five pawns (Black) |
| E | 5 | rook, knight, **king**, knight, rook (Black) |
| E | 4 | five pawns (Black) |

- **Rook:** any distance through the faces of the cells, 6 directions.
- **Bishop:** any distance through the edges, 12 directions. It stays on one colour.
- **Unicorn:** any distance through the corners, 8 directions. It always changes level.
  Each of the four at the start can only ever reach 30 of the 125 cells.
- **Queen:** all 26 directions. **King:** the same, one step.
- **Knight:** two steps along one axis and one along another. It jumps.
- **Pawn:** a white one moves one step forward or one step up, a black one one step
  forward (towards rank 1) or one step down. It takes through an edge in the same
  sense: forward and sideways, up and sideways, or forward and up. That makes two
  ways to move and five to take. It never goes back.
- **Promotion:** on the starting rank of the enemy king, Ea5-Ee5 for White and
  Aa1-Ae1 for Black.
- There is no double step, no taking in passing and no castling.

## Readings chosen

Each has a test in `crates/raumschach/tests/rules.rs`.

| Question | Reading |
| --- | --- |
| Which way do pawns go? | Maack describes four ways, A to D. This is C, his "new" one, which the Hamburg club adopted, and the one Wikipedia's diagram shows. In A pawns may also go back a level; in B they may not take up and sideways. |
| Which starting position? | The one above with ten pawns a side, which Maack calls A. He recommends it for beginners and names it together with pawns of kind C as a sensible choice. His later one has more pawns, in front of the pieces on another level. |
| Where do pawns promote? | Only in the five cells where the enemy king's rank and level meet. The last rank of another level is not enough; from there a pawn still goes up or down. |
| Into what? | Queen, rook, knight, bishop or unicorn, also if the first one is still there. The sources only mention promotion, or a queen. |
| Is stalemate a draw? | Yes, as on the flat board. Maack counts it among the usual ways to end a game, next to mate and draw. |
| When is a repetition a draw? | When the same position with the same side to move occurs for the third time. No claim is needed. The sources say nothing. |
| How long may a game go on without progress? | 100 actions (50 by each side) without a capture or a pawn move, then it is a draw. The sources say nothing. |
| Does mate count on the last of these moves? | Yes. Mate and stalemate come first, then material, repetition and the limit. |
| Which material is a draw? | Only where no mate exists, see below. |

**Dead material.** `tests/dead.rs` looks at every position and finds no mate if there
is neither a queen nor a pawn and

- each side has at most one piece besides the king, or
- one side has two, one of them a unicorn, and the other side has none.

Even king and rook cannot mate a bare king here, because he has up to 26 cells to run
to. All other pairs of pieces have mates, though perhaps not forced ones, so there the
game goes on. King and queen, on the other hand, always win against a bare king when
the queen's side is to move, within 17 actions. The same test file works that out
backwards from all mates. Wikipedia quotes the opposite opinion.

Endings are reported as `checkmate` and, for draws, `stalemate`, `material`,
`repetition` and `quiet`.

## Engine

- Cells are numbered `level * 25 + rank * 5 + file` from Aa1 = 0 to Ee5 = 124. Turning
  the cube so that the sides change places turns cell `c` into `124 - c`.
- Kinds are numbered 1 pawn, 2 knight, 3 bishop, 4 unicorn, 5 rook, 6 queen, 7 king.
- 125-bit sets hold each side and each kind. Attacks of rooks, bishops, unicorns and
  queens come from tables of rays; the first piece on a ray cuts it. Checks and pins
  are worked out once per position, so only king moves need a test of their own.
- `encode_move` is `from | to << 7 | promotion << 14`. `promotion` is 0, or the kind
  of the new piece, 2 to 6. Notation is `Bd2-Cd2`, and `Eb4-Eb5=Q` for a promotion,
  with N, B, U, R, Q for the pieces. Captures look the same.
- `position_key` covers the pieces and the side to move, but not history.
- Serialized state: version, side, actions since the last capture or pawn move, the
  125 cells (a black piece is its kind plus 8), then the 8-byte key of every position
  since that action, little endian. Impossible positions are refused: a missing king,
  a side that left its king in check, too many men, pawns where pawns cannot stand.
  Earlier keys cannot be checked against moves, so an untrusted game should be
  replayed from its moves.

### Drawing a position

`view` in `crates/catalog/src/raumschach.rs` gives 127 bytes:

| Byte | Meaning |
| --- | --- |
| 0-124 | The cells in the order above: 0 empty, 1-7 a white piece by its kind, 9-15 a black one (kind plus 8) |
| 125 | Side on move: 0 White, 1 Black |
| 126 | 1 if that side is in check, else 0 |

A move changes only its two cells, and at most one piece is taken.

## Computer player

It uses the shared search of `ai-core`, with three things told by the game:

- **Beyond the horizon** only captures that lose no material and new queens are
  followed. Whether a capture loses material is found by playing out all takings on
  that cell, the cheapest piece first. A side in check is never judged as it stands:
  all its moves are tried.
- **Passing.** With queens and lines through the whole cube, a side that stands well
  even after doing nothing need not be searched in full. This is off in check and when
  a side has only one piece besides its king and pawns, where having to move can hurt.
- **Late quiet moves** are first searched one to three turns less deeply.

**Evaluation.** 359 numbers, each with a weight for the early and one for the late
game: where every piece stands, how many cells it reaches, cells it attacks around the
enemy king, checks it could give, open lines to the king and men beside him, pieces
threatened or left loose, free, chained and blocked pawns, two bishops, and who is on
move. All weights come from a logistic regression on self-play games, in four rounds.
Each round used the program of the round before: 15,000 games at 1,500 nodes a move,
16,000 at 2,500, 24,000 at 3,000 and 24,000 at 4,000. The fitting tool was a throwaway
and is not in the repository.

What the fit says pieces are worth on average, by their cell alone:

| | Pawn | Unicorn | Rook | Bishop | Knight | Queen |
| --- | --- | --- | --- | --- | --- | --- |
| early | 51 | 70 | 170 | 193 | 198 | 465 |
| late | 123 | 65 | 218 | 228 | 253 | 431 |

A knight and a bishop are worth more than a rook here, and a unicorn little. Maack
gave the same order in 1919 from playing experience: queen, knight, bishop, rook,
unicorn, pawn (his list also has a griffin, which is not in this game). Only late pawns
do not fit it.

### Levels

Advanced and Master are the shared levels. Expert stops at 6 turns, which is usually
well before its time is up. Beginner and Casual look one turn ahead and play captures
out; Beginner counts only material and picks a weaker move in half of the positions,
Casual uses the full evaluation and does so in 30%.

`ai-lab raumschach match casual beginner --pairs 150 --plies 6`: openings of six random
moves, each played twice with the sides swapped. `newcomer` mates if it can, avoids being
mated next move, and otherwise weighs what it takes against what the answer takes.

| First | Second | Games | W / D / L | Score of first | As White | As Black |
| --- | --- | --- | --- | --- | --- | --- |
| Beginner | newcomer | 300 | 97 / 109 / 94 | 50.5% ± 4.3 | 57 / 58 / 35 | 40 / 51 / 59 |
| Casual | newcomer | 300 | 286 / 8 / 6 | 96.7% ± 1.8 | 149 / 0 / 1 | 137 / 8 / 5 |
| Casual | Beginner | 300 | 275 / 4 / 21 | 92.3% ± 2.9 | 143 / 2 / 5 | 132 / 2 / 16 |
| Advanced | Casual | 300 | 293 / 4 / 3 | 98.3% ± 1.3 | 150 / 0 / 0 | 143 / 4 / 3 |
| Expert | Advanced | 120 | 88 / 8 / 24 | 76.7% ± 5.9 | 53 / 1 / 6 | 35 / 7 / 18 |
| Master | Expert | 72 | 52 / 6 / 14 | 76.4% ± 7.5 | 32 / 1 / 3 | 20 / 5 / 11 |

The first four rows ran without a clock and can be repeated exactly. Expert against
Advanced ran at half the real thinking time for both, Master against Expert at a fifth,
twelve games at once on a shared desktop, so these two depend on the machine. The step
from Casual to Advanced is the largest.

At full thinking time Master beat Expert 41 / 1 / 6 in 48 games, 86.5% ± 8.8: 22 / 1 / 1 as
White and 19 / 0 / 5 as Black. Strength against people has not been measured.

After random openings the stronger player does better as White in every row. From
sensible openings the program at 5,000 nodes against itself is even: in 100 games
White won 36, lost 36 and drew 28.

### Analysis

The scale is 130, fitted to 300 games of Advanced against itself. On 200 other games
the best fit was 1.16 times that, with an error (log loss) of 0.413 against 0.416 for
the scale used. No correction for either side was needed.

### Other measurements

Native release build.

| What | Result |
| --- | --- |
| Perft 1-5 | 61; 3,615; 237,316; 15,587,032; 1,100,404,403 |
| Making and unmaking a move, with check, pins and result | about 35 ns |
| Listing moves (78 on average) | about 250 ns |
| Evaluating | about 490 ns |
| Search | 0.9-1.2 million nodes a second |
| Depth completed from the start | 4 at 10,000 nodes, 6 at 100,000, 9 at 1,000,000 |
| Four times the nodes (20,000 against 5,000) | 106 won, 11 drawn, 3 lost |

The first three perft numbers are confirmed by a slow second copy of the rules in
`tests/naive.rs`, which also checks every position of random games.

What each search technique is worth at 5,000 nodes, 120 games a row:

| Switched off | Share of the points left |
| --- | --- |
| captures beyond the horizon | 0.8% |
| move hints | 36.2% |
| reductions | 37.1% |
| passes | 41.2% |

Each round of fitting against the one before, 5,000 nodes: 82.8% ± 3.3, then
64.6% ± 4.0, then 63.0% ± 4.8. Before the first there were only guessed piece values;
the first round won 88.8% ± 4.1 against them.

The numbers can be repeated with `cargo run --release -p raumschach --example raumschach-bench --`
followed by `speed`, `match 20000 5000 60` or `without passes 5000 60`.

### Tried without success

- Quiet checks beyond the horizon. In the cube almost any piece can give check, and
  the search drowned in them: without them the program won 192 of 200 games at 2,000
  nodes and lost none.
- Reducing late moves more, less, or passes more deeply; cutting nodes whose score is
  far above the bound; stronger or weaker hints for quiet moves. All within noise at
  5,000 or 40,000 nodes.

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

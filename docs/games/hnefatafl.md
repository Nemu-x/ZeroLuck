# Hnefatafl (Copenhagen, 11x11)

Engine: `crates/tafl`, ruleset `hnefatafl` 1.0. The rules are those of
[Copenhagen Hnefatafl by Aage Nielsen, Adam Bartley and Tim Millar](https://aagenielsen.dk/copenhagen_rules.php),
as read on 30 December 2026 (page version 21 August 2026). The page wins over
this summary, except where a reading below says how a gap was filled.

## Rules in short

The attackers (24 men, `Player::First`) move first and want the king. The king
and his 12 defenders (`Player::Second`) want him in a corner.

- **Moving.** Every piece moves like a rook. Only the king may stop on the throne
  (centre) or a corner; anybody may cross the empty throne.
- **Capture.** A man is taken when an enemy move closes a straight sandwich
  around him. The king can be either half of it. The other half can also be a
  hostile square: a corner for everybody, the throne for attackers always and for
  defenders while it is empty. The board edge is not hostile. Stepping between
  two enemies is safe.
- **Shieldwall.** Two or more men side by side on an edge are taken together when
  each has an enemy in front and both ends of the row are bracketed. A corner
  can be one of the brackets. A king in the row stays; the men with him go.
- **Taking the king.** All four sides must be held by attackers, or the three
  others when he stands beside the throne. He cannot be taken on the edge.
- **The king's side wins** when he reaches a corner, or sits on the edge, able to
  move, inside a fort that attackers can never break.
- **The attackers win** by taking the king, or by closing an unbroken ring around
  him and every remaining defender.
- **Either side loses** if it has no legal move. Perpetual repetition is lost for
  the king's side. A game that cannot be finished is drawn.

## Readings chosen

Each has a test in `crates/tafl/tests/rules.rs`.

| Question | Reading |
| --- | --- |
| Which move closes a shieldwall? | The one that places a bracket. The page takes the row "by bracketing" and draws it so. Filling the last front square takes nothing. |
| Can two corners bracket a full edge? | No. The page lets a corner replace the piece at one end. |
| Does the king count in a threatened row? | Yes. The king and one man are a row of two, and the square in front of him must be taken as well. |
| The king steps into a pocket held on every other side | He is safe until an attacker *arrives* next to him and all sides are held. This can happen when he leaves the throne. |
| What is an exit fort? | The king stands on an edge square and has a legal move, no attacker is in or next to the empty squares he can walk through, and no wall man can be taken even by attackers with unlimited men and time while only the king moves. Forts that hold only because few attackers are left are not recognised. |
| What is a ring? | No defender could reach any edge square by steps around the attackers, even through his own men. Diagonal links hold. A chain that leans on the board edge is not a ring. Several closed pockets count as one ring if nobody is outside. |
| When is a repetition perpetual? | At the third occurrence of the same squares with the same side to move since the last capture. It is lost for the king's side whoever caused it. |
| When is a game impossible to finish? | After 200 actions (100 by each side) without a capture. If the king still has a way around the attackers to some corner, it is a draw. If he is shut in, the attackers win, because the page counts a confined king as lost by repetition; otherwise he could shuffle his men to a draw. |
| Several endings at once | Checked in this order: king taken, corner, fort, ring, no legal move, repetition, 200 actions. |

Endings are reported as `captured`, `corner`, `fort`, `encircled`, `blocked`,
`repetition`, `perpetual` and, for the draw, `quiet`.

## Engine

- Squares are numbered `rank * 11 + file` from a1 = 0 to k11 = 120, files a-k.
  Notation is `d1-d4`.
- Three 121-bit sets hold the position. A move is undone by restoring them.
- `encode_move` is `from * 20 + k`: 0-9 are the other squares of the rank, 10-19
  those of the file. All 2420 codes are distinct.
- `position_key` covers all pieces and the side to move, but not history.
- Serialized state, little endian: version, side, king square (255 once taken),
  attackers and defenders (16 bytes each), actions since the last capture (2),
  then the 8-byte key of every position since that capture. Everything else is
  derived when reading. Earlier keys cannot be checked against moves, so an
  untrusted game should be replayed from its moves.

### Drawing a state

`piece_at(square)` gives attacker, defender, king or nothing for all 121 squares.
The corners and the throne are fixed (`board::RESTRICTED`). Add the side to move
and the outcome. To animate a move, compare the board before and after: one move
can remove several men, a shieldwall up to nine. A taken king leaves the board.

## Computer player

It uses the shared search of `ai-core`. Advanced, Expert and Master are the shared
levels. Beginner and Casual have settings for each side (`crates/catalog/src/tafl.rs`),
because with the shared ones Beginner lost every game as the attackers even against a
player who only looks one move ahead.

**Evaluation.** A weighted sum of 105 features: where the men and the king stand,
the king's reach in one, two and three moves, roads to one or two corners,
threatened captures and shieldwalls, the king's region, links between attackers,
attackers on each side of the king, unfilled ranks and files, unfinished forts, and
for each corner the fewest men still missing to seal it. A chain such as a3, b2, c1
cannot be captured, because a capture would need a square behind it.

**Two sets of weights.** One is used when the computer attacks, the other when it
defends. They were fitted by logistic regression to self-play games in rounds: each
round trains both sides on games between the latest pair. The three final rounds
were about 15,000 games at 5,000 nodes a move.

**Threats.** A king who sees a corner is a check. Beyond the horizon the search
follows up to three such threats and looks only at moves that block the road.

**Repetition** counts as nearly lost for the king's side, not as a draw. Within 80
actions of the 200-action limit the counter is part of the search key, and the
score of an open game fades to a draw.

### Balance between the sides

**The game itself is close to even, with a small edge for the king's side.** The
[results collected by Aage Nielsen](https://aagenielsen.dk/tafl_balances.php) for
this ruleset, read on 30 December 2026, give wins of the king's side per win of the
attackers:

| Players | Games | Ratio | Share of the king's side |
| --- | --- | --- | --- |
| all | 13,994 | 1.36 | 58% |
| strong | 9,328 | 1.31 | 57% |
| very strong | 4,356 | 1.18 | 54% |
| strongest | 1,446 | 1.07 | 52% |

**This program is not that even: it defends better than it attacks**, and the gap
grows with thinking time. The same settings on both sides:

| Both sides | Games | Attackers won | King's side won |
| --- | --- | --- | --- |
| Beginner | 50 | 50 | 0 |
| Casual | 50 | 39 | 11 |
| Advanced | 32 | 18 | 14 |
| 300,000 nodes | 24 | 4 | 20 |
| 5,000 nodes | 100 | 24 | 76 |
| 50,000 nodes | 30 | 3 | 27 |

The two weak levels are the exception. They now attack better than they
defend: with the shared settings it was the other way round, and a person playing the
king against Beginner would have met no resistance. These rows start from six
random moves, the others from sensible ones.

So most of the gap at the top is the program, not the rules. For a person this means
that at Expert and Master the harder task is to attack against the computer.
Strength against people has not been measured.

### Levels

Expert is limited to 400,000 positions a move here, about half a second on a desktop. With
the three seconds it has in other games it drew level with Master, which has eight:
17 wins, 2 draws and 17 losses at full thinking time. That deep, the side decides the
game more often than the level does.

With the limit, from openings of four random moves
(`ai-lab hnefatafl match master expert --pairs 30 --plies 4 --time-scale 1`):

| First | Second | W / D / L | As the attackers | As the king's side |
| --- | --- | --- | --- | --- |
| Expert | Advanced | 110 / 0 / 10 | 54 / 0 / 6 | 56 / 0 / 4 |
| Master | Expert | 51 / 0 / 9 | 22 / 0 / 8 | 29 / 0 / 1 |

Master had its full thinking time, on a shared desktop.

The weak levels on the website, 100 games a row from six random moves
(`ai-lab hnefatafl match casual beginner --pairs 50 --plies 6`). `newcomer` wins if it
can, avoids losing to the next move, and otherwise counts the men taken and lost:

| First | Second | W / D / L | As the attackers | As the king's side |
| --- | --- | --- | --- | --- |
| Beginner | newcomer | 60 / 6 / 34 | 22 / 6 / 22 | 38 / 0 / 12 |
| Casual | newcomer | 80 / 13 / 7 | 30 / 13 / 7 | 50 / 0 / 0 |
| Casual | Beginner | 93 / 0 / 7 | 50 / 0 / 0 | 43 / 0 / 7 |
| Advanced | Casual | 91 / 0 / 9 | 45 / 0 / 5 | 46 / 0 / 4 |

### Other measurements

Native release build, four games at a time on a shared desktop. Every match starts
from six varied but sensible moves, not used for training. Random opening moves
would ruin the attackers' set-up and make them look much weaker.

| What | Result |
| --- | --- |
| Perft 1-4 | 116; 6,788; 806,344; 50,456,804 |
| Making and unmaking a move | about 35 ns |
| Listing moves (104 on average) | about 210 ns |
| Evaluating | about 420 ns |
| Search | 1.2-1.8 million nodes a second |
| Depth completed from the start | 2 at 10,000 nodes, 4 at 100,000, 7 at 1,000,000 |

| Match | As attackers | As the king's side |
| --- | --- | --- |
| 5,000 nodes against 500 | 47 won, 13 lost | 60 won, 0 lost |
| 20,000 nodes against 2,000 | 31 won, 9 lost | 39 won, 1 lost |
| This version against the first one, 5,000 nodes | 96 won, 4 lost | 99 won, 1 lost |

What each search technique is worth at 5,000 nodes, 60 games a cell. The full
program wins 17 as the attackers and 43 as the king's side against itself.

| Switched off | Wins left as attackers | Wins left as the king's side |
| --- | --- | --- |
| captures beyond the horizon | 3 | 19 |
| reductions | 12 | 39 |
| move hints | 17 | 40 |

Only the first difference is clear; the others are within noise.

The numbers can be repeated with `cargo run --release -p tafl --example bench --`
followed by `speed`, `match 5000 500 60`, `levels 0.1 32 expert` or
`without quiescence 5000 60`.

### Tried without success

- Rewarding men on fixed corner squares, or sealed corners by hand-set amounts: the
  attackers lost time while the king broke out elsewhere.
- Changing single weights by hand, and a stochastic search on games of 800 to 1,000
  nodes: the defence improved, the attack hardly.
- A further training round at 20,000 nodes: 9 wins in 168 games as the attackers,
  no better than before.

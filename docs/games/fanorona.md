# Fanorona

The engine lives in `crates/fanorona`. It plays Fanorona-Tsivy, the 9x5 game, under
ruleset version 1.0.

## Board and setup

Files `a` to `i` run along the long side, ranks `1` to `5` along the short side. The first
player (white) starts at the bottom. Each side has 22 pieces and only the centre is empty.

```text
5  b b b b b b b b b
4  b b b b b b b b b
3  b w b w . b w b w
2  w w w w w w w w w
1  w w w w w w w w w
   a b c d e f g h i
```

Lines join each point to its horizontal and vertical neighbours. Strong points also have
diagonals: `a1`, `c1`, `b2`, `e3` and every other point of that colour if the board is
coloured like a chessboard, 23 in all. The other 22 points are weak.

## Turn

1. A step moves a piece along a line to a neighbouring empty point.
2. **Approach:** if the next point in the direction of the step holds an enemy, that enemy is
   captured. **Withdrawal:** if the point directly behind the start holds an enemy, that one is
   captured. Either way every enemy that follows on the same line goes too, up to the first gap,
   own piece or board edge.
3. If a step would do both, the player chooses one.
4. A player who can capture must capture, with any piece and any line. Only a player without
   any capture makes a plain step (*paika*).
5. After a capture the same piece may go on capturing. The player may stop after any step.
   Within the turn the piece may not return to a point it has used, the starting point included,
   and may not make two steps in a row in the same direction. A direction may come back after a
   different one.

## End of the game

- A player with no pieces left loses.
- A player on move with no legal step loses.
- Draw when a position with the same player on move occurs for the third time, counted between turns.
- Draw after 100 turns in a row (50 each) without a capture.

## Sources and choices

- [Schadd, Winands, Uiterwijk, van den Herik, Bergsma: *Best Play in Fanorona Leads to Draw*](https://dke.maastrichtuniversity.nl/m.winands/documents/Fanorona.pdf) (2008), the main source. Its rules follow Bell and the Chauvicourts.
- [Mind Sports Olympiad rules](https://www.superdupergames.org/rules/fanorona.pdf), as hosted by SuperDuperGames.
- [BoardSpace rules](https://boardspace.net/fanorona/english/rules.html).
- [Richard's PBeM server rules](https://jpneto.github.io/world_abstract_games/rognlie/fanorona.html), with a text diagram of the lines and the setup.
- [bead.game](https://bead.game/games/traditional/fanorona) and [Boardgame Rules](https://lehi-innovation.github.io/boardgame-rules/rules/fanorona/), for variants.

| Question | Choice | Why |
| --- | --- | --- |
| First turn limited to one capture? | No limit | bead.game has the limit and Boardgame Rules lists it as a variation; the first four sources do not mention it. It could only affect the second player: none of the five opening steps can be continued. |
| Is continuing a capture compulsory? | Optional | The first four sources agree. Boardgame Rules says both. |
| Limits inside a sequence | No point twice, no direction twice in a row | The first four agree. bead.game instead asks for approach and withdrawal in turn; Boardgame Rules also bans reusing a line. |
| No legal step | The player on move loses | The MSO rules make it a win for the opponent. Schadd et al. found no written rule and define it the same way. Boardgame Rules calls it a draw. |
| Repetition | Third occurrence is a draw | Schadd et al. and BoardSpace say games are drawn by repetition but give no count. Three is our choice, as in the other ZeroLuck games. |
| 100 quiet turns | Draw | Not a traditional rule. It keeps every game finite. Some sources let players agree on a draw instead. |

The *vela*, a handicap game that follows a loss, is not implemented.

## Actions

One move in the engine is one step, so a turn may take several. After a capturing step the same
player stays on move while another capture is possible. The action `end` stops the sequence. If
nothing more can be captured the turn passes by itself.

Notation follows Schadd et al.: `d3-e3A` approaches, `d3-e3W` withdraws, `d3-e3` is a paika.

A move is encoded as `kind << 12 | from << 6 | to`, where kind is 0 paika, 1 approach,
2 withdrawal, 3 end (with both points 0). Points are numbered row by row from `a1` = 0,
`i1` = 8 to `i5` = 44.

State bytes, little-endian:

| Offset | Size | Content |
| --- | --- | --- |
| 0 | 1 | format, 1 |
| 1 | 1 | player on move, 0 or 1 |
| 2 | 1 | moving piece, 0 between turns |
| 3 | 1 | last direction: 0 east, then counter-clockwise to 7 south-east; 0 between turns |
| 4 | 2 | turns since the last capture |
| 6 | 8 + 8 | points of the first and the second player, bit 0 = `a1` |
| 22 | 8 | points used in this turn, 0 between turns |
| 30 | 8 each | keys of the positions since the last capture; none inside a sequence |

## Computer player

The static score counts material, mobility, strong points, the longest line the enemy threatens
and, with six pieces or fewer, the waiting steps that give nothing away. A side that runs out of
those has lost the opposition.

Captures are mandatory, so a position with a capture on the board has no useful static score. The
evaluation plays captures out for up to two turns or 200 positions, in a fixed order, and scores
the results. It uses no clock and stays within 20 000 points, far from the scores for a forced win.

Measured with `cargo run --release -p fanorona --example fanorona-arena`, from random openings with sides
swapped. Nodes per move were set so that both sides used about the same time.

| Default against | Nodes | Won | Drawn | Lost |
| --- | --- | --- | --- | --- |
| material only | 2000 : 7000 | 138 | 30 | 32 |
| no play-out | 2000 : 4000 | 118 | 124 | 58 |
| one turn of play-out | 2000 : 3400 | 110 | 111 | 79 |
| three turns of play-out | 2000 : 1400 | 74 | 72 | 54 |
| no mobility | 2000 : 2000 | 100 | 51 | 49 |
| no enemy threats | 2000 : 2000 | 70 | 67 | 63 |
| no waiting steps | 2000 : 2000 | 71 | 65 | 64 |
| no strong points | 2000 : 2000 | 61 | 72 | 67 |

Play-out and mobility earn their place. Three turns of play-out and the last three rows are within
chance, so threats, waiting steps and strong points are neither proven useful nor harmful. Strength against people or other programs has not been measured.

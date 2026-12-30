# Nine Men's Morris

Game id `morris`, ruleset 1.0. Code: `crates/morris`, type `Morris`.

## Board

Three square rings, one inside the other. Each has four corners and four side points, 24 points in all. Lines join neighbours on a ring, and the side points of neighbouring rings. A mill is three pieces of one colour along one line; there are 16 possible mills.

The engine numbers the points clockwise from the top-left corner: outer ring 0 to 7, middle ring 8 to 15, inner ring 16 to 23. Corners are even, side points are odd.

## Rules

1. Each player has nine pieces. The first player begins, then the players take turns.
2. **Placing.** While you have pieces in reserve, you must put one on any empty point.
3. **Moving.** With an empty reserve you move one piece along a line to a neighbouring empty point.
4. **Flying.** With an empty reserve and exactly three pieces, you may move a piece to any empty point. The `no-flying` variant leaves this rule out.
5. **Mills.** Closing a mill, in any phase, takes one opposing piece off the board for good. Closing two at once still takes only one. Opening a mill and closing it again counts again.
6. **Protection.** A piece in a mill can be taken only if all opposing pieces are in mills.
7. **Losing.** With an empty reserve, you lose if it is your turn and you have two pieces or no legal move.
8. **Draws.** The game is drawn when a position occurs for the third time, or after 100 turns in a row without a capture once both reserves are empty. A turn is the action of one player.

## Choices

Rulebooks agree on most of this. These points vary, and this is what ZeroLuck does:

- Flying is allowed by default. [Wikipedia](https://en.wikipedia.org/wiki/Nine_men%27s_morris) notes that sources disagree about it; [Yucata](https://www.yucata.de/en/Rules/Morris) plays with it.
- A double mill takes one piece, as on Yucata.
- Repetition and a quiet limit end the game. Many descriptions have no such rule, but a game on a computer needs a certain end.

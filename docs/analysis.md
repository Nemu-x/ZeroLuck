# Analysis of finished games

Once a game is over, "Analyse the game" lets the engine judge every position. It runs in a Web Worker on the player's device and can be cancelled. It works for games on one device, against the computer, for watched games, and for online games after they have ended. A game that is still going on never gets one.

## The scale

Every game counts its scores in its own way, so they are turned into one number: the share of the points the first player can expect **between two equal players**, with a draw counting half.

    share = 1 / (1 + exp(-score / scale))

The `scale` of a game is measured, not guessed. `ai-lab <game> calibrate` lets Advanced play itself, judges positions along the way and finds the scale that predicts the results best. Measured in December 2026 with `--pairs 300 --plies 6` (Gomoku 400 pairs; Hex 160 pairs with `--plies 3`, played by Expert because the lower levels err too often to show a pattern):

| Game | Positions | Scale used | Best fit |
| --- | --- | --- | --- |
| Nine Men's Morris | 1,993 | 200 | 164 |
| Twelve Men's Morris | 1,782 | 200 | 220 |
| Bagh-Chal | 4,143 | 270 | 268 |
| Gomoku | 992 | 700 | 712 |
| Hex | 582 | 500 | 506 |
| Fanorona | 2,791 | 500 | 550 |
| Hnefatafl | 4,612 | 200, after adding 490 for the attackers | 244 |
| Raumschach | 6,781 | 130 | 128 |

Hnefatafl is judged differently from how it is played. The engine has one set of weights for each side, and judging by them would make the line jump with every turn, so the analysis uses their mean. That mean sees the king's side far ahead from the first move on, while games between equal levels are much closer; hence the 490 points. They were fitted to 200 games and checked on 200 others (`--pairs 200 --plies 6 --skip 200`), where the error of the prediction (log loss) was 0.41; without them it had been 0.72 on the first 200. At Expert and Master the attackers win less often than this scale says.

The fit describes this engine's games. It has not been compared with games between people.

The interface shows words instead of numbers:

| Share for the better side | Words |
| --- | --- |
| below 60% | about even |
| from 60% | slightly better |
| from 70% | clearly better |
| from 85% | much better |
| exactly 100% | forced win |

**"Forced win" is only used for a proven result**: the search has found a win against every defence. Every estimate stays between 0.1% and 99.9%.

## Limits

- A position gets at most 300,000 nodes of search, but 100,000 in Gomoku and 50,000 in Fanorona. Hex has no such search: there it is 10,000 trial games. There is no time limit, so every device comes to the same result. The interface shows the number.
- The engine can be wrong. It may miss a plan that needs more depth, and then the line moves without anybody having made a mistake.
- The game is judged from the end to the beginning. The search remembers what it found, so earlier positions profit from later ones.

## Turning points

A turn is listed if it cost its player at least 10 percentage points, the engine would have played something else, and the words for the position changed. At most four are shown, the most expensive ones. Pressing one shows the position before it, with the preferred move marked on the board.

## Storage

The result is saved in the record of the game as `analysis`: its own version `v`, the node limit `nodes`, `shares` in thousandths and the preferred moves `best`, one entry for each position including the start.

It can always be worked out again. It therefore does not change the version of the record, and older copies of the app ignore it. Results with another version or node limit are ignored too and can be made anew. Raise `ANALYSIS_VERSION` in `packages/storage/src/record.ts` when a change to the engine or a scale makes old results misleading.

## Moves taken back

In a game against the computer a player can take back their last turn. The record then has `takenBack` and version 3, and does not count in the statistics.

## Suggestions

Against Novice and Casual, the player can ask for a move. The engine looks for it at Expert strength, and the board marks it without playing it. The record then has `helped`, which leaves its version as it is, and does not count in the statistics. A game can also bring warnings (`warning` in its definition): both Morris games say when the opponent can close a mill next or may fly. A switch in the settings turns all of this off.

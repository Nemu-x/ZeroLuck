# Time control

How clocks work in every game, on one device, against the computer and online. The code is in `packages/clock`. Without a clock, which is the default, none of this applies and nobody thinks any differently.

## Rules

- A control is an initial time per player and an increment: `5+3` is five minutes and three seconds. The presets are 3+2, 5+3, 10+5, 15+10 and 30+0. A custom one takes 1 to 180 minutes and 0 to 60 seconds.
- **The first turn of a game is free.** The clock starts when it is over, so nobody pays for looking around or for a slow start.
- **The increment is earned by a finished turn.** A turn of several actions, such as closing a mill and capturing, earns it once. The turn that ends the game earns nothing.
- **Whoever runs out of time loses**, even if the opponent could no longer win on the board. The games here have no common idea of "not enough pieces to win", so one simple rule applies to all of them.
- A move that ends the game in time wins, draws or loses as usual.
- Under 20 seconds the clock changes shape as well as colour and a quiet sound plays at 20 and at 10, if sounds are on. Screen readers hear only 60, 20 and 10 seconds.

Time is measured between two moments of a clock that never jumps (`performance.now()`). The display ticks, the measurement does not, so a throttled timer or a slow frame costs nobody anything.

## One device and the computer

- **The clock stands still while nobody can see the game**: when the tab is hidden, the page is reloaded or closed, or somebody presses Pause. The board is locked during a pause. Opening the game again continues with the time that was left.
- Taking back a move puts both clocks back to that moment. It is not possible during a pause.
- The time is saved every ten seconds and whenever the page is hidden or closed. After a crash up to ten seconds come back.
- This can be abused to think for longer. The game is on your own device, so that only cheats yourself or the person next to you.
- **The computer has a clock too.** It spends at most `left / 40 + increment / 2` on an action, and never more than a twelfth of what it has left. If a level normally thinks for longer than that, its time limits shrink in proportion. The pause before its move, which only makes the game easier to follow, shrinks as well. Lower levels hardly notice. The two highest play weaker on a short clock, as people do.

## Online

There is no server, so there is no neutral clock. The messages are described in [multiplayer-protocol.md](multiplayer-protocol.md#clocks).

- The host chooses the control. The guest sees it before the first move, and it stays the same for rematches.
- **Each device measures the time of its own player**, and every move carries what is left. Delay on the line therefore costs nobody time.
- **Only you can lose on your own time.** Your device declares it, and the opponent's device confirms the result. Two devices can therefore never disagree about who lost.
- Both devices also measure the other player. If a move claims over 5 seconds more than was measured, the game goes on and a note says so. If your opponent's time ended over 5 seconds ago by your clock and their device says nothing, a note says that too. Nothing is decided automatically, because a slow line looks the same.
- **While the players are not connected, both clocks stand still.** Up to 20 seconds of silence before the loss of the connection was noticed are still charged to the player on move.
- A reload continues from the last saved time, at most about 5 seconds back.
- A hidden tab does **not** stop an online clock. If the browser slows the tab down, the end of the time is noticed late, with the next timer or message, but counted correctly.
- Taking back a move restores both clocks to that moment.
- An action that crosses the end of the time on the way counts if it was made in time. The [protocol](multiplayer-protocol.md#clocks) lists each case.

What a dishonest player can do is in [multiplayer-limitations.md](multiplayer-limitations.md).

## Saved games

A record with a clock has `v: 2` and a `clock`: the control, what the player had left after each action, and what both have left now, in milliseconds. The replay shows the clocks of every position. A loss on time is stored as the result `time`, because it cannot be derived from the moves.

Records without a clock are still written as version 1, so older copies of the app can read them. An older copy refuses version 2.

## The computer against itself

These games have no clock. A record of version 2 stores the `opening`: the game number and how many moves it decided.

- The computer always answers a position in the same way, so two levels would play one single game for ever. The game number (1 to 9999) therefore picks the first four actions by fixed arithmetic. No chance is involved.
- The same number and levels give the same opening on every device. Up to Advanced the whole game is normally the same too. At the two highest levels the search can be cut off by its time limit, so the speed of the device can change moves.
- The game stops while the tab is hidden, and the worker is released when the player leaves.
- Watched games are saved and can be replayed. They do not count in the statistics.

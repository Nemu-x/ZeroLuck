# Format of saved games

A saved game is the list of its moves and who played. Positions are not stored. The rules engine rebuilds them, so a file cannot contain a position that the moves do not lead to. The code is in [`record.ts`](../packages/storage/src/record.ts) and [`store.ts`](../packages/storage/src/store.ts).

## The exported file

Settings → export writes one JSON file:

```json
{
  "format": "zeroluck-games",
  "version": 1,
  "games": [
    {
      "v": 1,
      "id": "example-1",
      "game": "morris",
      "rules": "1.0",
      "variant": "standard",
      "seats": [{ "kind": "human" }, { "kind": "computer", "level": 3 }],
      "moves": [],
      "result": { "winner": 1, "reason": "resign" },
      "startedAt": 1798600000000,
      "updatedAt": 1798600300000
    }
  ]
}
```

The keys of online rooms are never part of it.

## A record

| Field | Meaning |
| --- | --- |
| `v` | Version of the record, see below |
| `id` | 1 to 64 letters, digits, `_` or `-` |
| `game`, `variant` | Names from the catalogue, such as `hex` and `11x11` |
| `rules` | Version of the rules it was played by |
| `seats` | The first and the second player: `human`, `remote` (another device) or `computer` with a `level` from 1 to 5 |
| `moves` | One number per action, at most 8,192. A turn can take several actions |
| `result` | `null` while unfinished, otherwise `winner` (0, 1, or `null` for a draw) and `reason` |
| `startedAt`, `updatedAt` | Milliseconds since 1970 |
| `clock` | Optional: `control`, `lefts` (what the player had left after each action) and `left` (what both have now), in milliseconds. `control` is in seconds. See [time-control.md](time-control.md) |
| `opening` | Optional, for games of the computer against itself: `seed` and how many `plies` followed from it |
| `takenBack` | Optional, only ever `true`: a move was taken back in a game against the computer |
| `helped` | Optional, only ever `true`: the engine suggested a move in a game against the computer |
| `analysis` | Optional: what the engine thinks of each position. See [analysis.md](analysis.md) |

What the number of a move means is defined by `encode_move` in the crate of the game. It never changes within one version of the rules.

## Versions

| `v` | Added |
| --- | --- |
| 1 | The basis |
| 2 | `clock`, `opening` |
| 3 | `takenBack` |

A game is written in the lowest version that has room for it, so older copies of the site can read as many games as possible. They refuse a version they do not know. `analysis` can appear in any version, because it can be worked out again and may be lost.

**Rules for changes:**

- Every version that was ever published stays readable. `apps/web/fixtures` holds games of earlier versions, and the tests open them. Add files there, never regenerate one.
- A new field that older copies may ignore needs no new version. A field that changes the meaning of a game does.
- If the same moves could lead to another result, change `RULESET_VERSION` of the game instead. Games of other rules are kept but not opened.

## Checks on import

A file is untrusted. For every game in it:

1. The shape, the types and the limits above are checked. Unknown fields are dropped.
2. The game must exist, with the same version of the rules and a known variant.
3. The engine plays all moves. One illegal move rejects the game.
4. The result must fit. If the rules ended the game, winner and reason must be exactly those. Otherwise only a resignation, a loss on time that the clock confirms, or for online games an agreement is accepted. An online game must be finished.

Rejected games are counted and shown, and the others are imported. If a game with the same `id` is already there, the one updated last stays.

This proves that a game follows the rules. It does not prove who played it, because anyone can write such a file.

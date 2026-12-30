//! Rules of Twelve Men's Morris 1.0, see `docs/games/twelve-mens-morris.md`.

use game_core::{Game, GameError, Outcome, Player, mix};
use morris::{Config, Morris, Move, TwelveMorris};
use std::collections::HashSet;

use Move::*;
use Player::*;

fn moves(g: &TwelveMorris) -> Vec<Move> {
    let mut v = vec![];
    g.legal_moves(&mut v);
    v
}
fn at(first: &[u8], second: &[u8], reserve: [u8; 2], side: Player) -> TwelveMorris {
    TwelveMorris::from_position(Config::default(), [first, second], reserve, side).unwrap()
}
fn play(g: &mut TwelveMorris, list: &[Move]) {
    for m in list {
        g.apply(*m).unwrap_or_else(|e| panic!("{m:?}: {e:?}"));
    }
}
fn set(points: &[u8]) -> u32 {
    points.iter().fold(0, |acc, p| acc | 1 << p)
}

/// The board drawn on a 7 by 7 grid, written independently of the engine: the
/// place of every point, and every line of three with its middle point second.
const GRID: [(i32, i32); 24] = [
    (0, 0),
    (3, 0),
    (6, 0),
    (6, 3),
    (6, 6),
    (3, 6),
    (0, 6),
    (0, 3),
    (1, 1),
    (3, 1),
    (5, 1),
    (5, 3),
    (5, 5),
    (3, 5),
    (1, 5),
    (1, 3),
    (2, 2),
    (3, 2),
    (4, 2),
    (4, 3),
    (4, 4),
    (3, 4),
    (2, 4),
    (2, 3),
];
const LINES: [[u8; 3]; 20] = [
    [0, 1, 2],
    [2, 3, 4],
    [4, 5, 6],
    [6, 7, 0],
    [8, 9, 10],
    [10, 11, 12],
    [12, 13, 14],
    [14, 15, 8],
    [16, 17, 18],
    [18, 19, 20],
    [20, 21, 22],
    [22, 23, 16],
    [1, 9, 17],
    [3, 11, 19],
    [5, 13, 21],
    [7, 15, 23],
    // The lines that Nine Men's Morris does not have.
    [0, 8, 16],
    [2, 10, 18],
    [4, 12, 20],
    [6, 14, 22],
];

#[test]
fn topology() {
    let mills: HashSet<u32> = TwelveMorris::mills().collect();
    assert_eq!(mills, LINES.iter().map(|l| set(l)).collect());
    assert_eq!(TwelveMorris::mills().count(), 20);
    let mut near = [0u32; 24];
    for [a, b, c] in LINES.map(|l| l.map(usize::from)) {
        // The middle point lies halfway between the ends.
        let mid = |f: fn((i32, i32)) -> i32| f(GRID[a]) + f(GRID[c]) == 2 * f(GRID[b]);
        assert!(mid(|p| p.0) && mid(|p| p.1), "{a} {b} {c}");
        near[a] |= 1 << b;
        near[c] |= 1 << b;
        near[b] |= 1 << a | 1 << c;
    }
    assert_eq!(*TwelveMorris::ADJACENT, near);
    assert_eq!(near.iter().map(|a| a.count_ones()).sum::<u32>(), 80);
    // Everything beyond the board of Nine Men's Morris is a diagonal.
    for (p, (all, nine)) in near.iter().zip(Morris::ADJACENT).enumerate() {
        assert_eq!(all & nine, *nine);
        let extra = if p % 2 == 1 {
            0
        } else if p / 8 == 1 {
            2
        } else {
            1
        };
        assert_eq!((all & !nine).count_ones(), extra, "point {p}");
    }
}

#[test]
fn it_is_a_game_of_its_own() {
    assert_eq!(TwelveMorris::ID, "twelve-mens-morris");
    assert_eq!(TwelveMorris::RULESET_VERSION, "1.0");
    let g = TwelveMorris::new(Config::default());
    assert_eq!((g.reserve(First), g.reserve(Second)), (12, 12));
    // Neither game reads the states of the other.
    assert!(Morris::deserialize(&g.serialize()).is_err());
    let nine = Morris::new(Config::default()).serialize();
    assert!(TwelveMorris::deserialize(&nine).is_err());
    // Frozen like the numbers in `golden.rs`.
    let hex: String = g.serialize().iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!(hex, "0c0100000000000000000c0c00000000119c539ae1d457ca");
}

/// The rules written a second time in the plainest way, to compare with.
#[derive(Clone)]
struct Naive {
    /// 0 empty, 1 or 2 for the players.
    board: [u8; 24],
    reserve: [u8; 2],
    side: usize,
    capturing: bool,
}

impl Naive {
    fn owns(&self, line: &[u8; 3], who: u8) -> bool {
        line.iter().all(|p| self.board[usize::from(*p)] == who)
    }
    fn in_mill(&self, p: u8, who: u8) -> bool {
        LINES.iter().any(|l| l.contains(&p) && self.owns(l, who))
    }
    fn count(&self, who: u8) -> usize {
        self.board.iter().filter(|b| **b == who).count()
    }
    fn of(&self, who: u8) -> impl Iterator<Item = u8> {
        (0..24).filter(move |p| self.board[usize::from(*p)] == who)
    }
    fn joined(a: u8, b: u8) -> bool {
        LINES
            .iter()
            .any(|l| l[1] == a && l.contains(&b) || l[1] == b && l.contains(&a))
    }
    fn moves(&self) -> Vec<Move> {
        let (me, foe) = (self.side as u8 + 1, 2 - self.side as u8);
        if self.capturing {
            let free: Vec<u8> = self.of(foe).filter(|p| !self.in_mill(*p, foe)).collect();
            let list = if free.is_empty() {
                self.of(foe).collect()
            } else {
                free
            };
            return list.into_iter().map(Capture).collect();
        }
        if self.reserve[self.side] > 0 {
            return self.of(0).map(Place).collect();
        }
        if self.count(me) < 3 {
            return vec![];
        }
        let flies = self.count(me) == 3;
        self.of(me)
            .flat_map(|a| self.of(0).map(move |b| (a, b)))
            .filter(|(a, b)| flies || Self::joined(*a, *b))
            .map(|(a, b)| Slide(a, b))
            .collect()
    }
    fn after(&self, mv: Move) -> Self {
        let mut n = self.clone();
        let me = self.side as u8 + 1;
        let to = match mv {
            Place(p) => {
                n.reserve[self.side] -= 1;
                p
            }
            Slide(a, b) => {
                n.board[usize::from(a)] = 0;
                b
            }
            Capture(p) => {
                n.board[usize::from(p)] = 0;
                n.capturing = false;
                n.side = 1 - self.side;
                return n;
            }
        };
        n.board[usize::from(to)] = me;
        if n.in_mill(to, me) && n.count(3 - me) > 0 {
            n.capturing = true;
        } else {
            n.side = 1 - self.side;
        }
        n
    }
    fn perft(&self, depth: u32) -> u64 {
        if depth == 0 {
            return 1;
        }
        self.moves()
            .into_iter()
            .map(|m| self.after(m).perft(depth - 1))
            .sum()
    }
    fn of_game(g: &TwelveMorris) -> Self {
        let (a, b) = (g.pieces(First), g.pieces(Second));
        Self {
            board: std::array::from_fn(|p| (a >> p & 1 | (b >> p & 1) << 1) as u8),
            reserve: [g.reserve(First), g.reserve(Second)],
            side: g.current_player().index(),
            capturing: g.capturing(),
        }
    }
}

fn perft(g: &mut TwelveMorris, depth: u32) -> u64 {
    if depth == 0 {
        return 1;
    }
    let mut n = 0;
    for m in moves(g) {
        let undo = g.make(m);
        n += perft(g, depth - 1);
        g.unmake(undo);
    }
    n
}

/// The same position with no quiet turns and no earlier positions.
fn without_past(g: &TwelveMorris) -> TwelveMorris {
    let mut bytes = g.serialize();
    bytes[14..16].fill(0);
    bytes.truncate(16);
    if !g.capturing() {
        bytes.extend(g.position_key().to_le_bytes());
    }
    TwelveMorris::deserialize(&bytes).unwrap()
}

#[test]
fn perft_agrees_with_a_naive_generator() {
    let start = TwelveMorris::new(Config::default());
    for (depth, nodes) in [(1, 24), (2, 552), (3, 12_144), (4, 255_024)] {
        assert_eq!(perft(&mut start.clone(), depth), nodes);
        assert_eq!(Naive::of_game(&start).perft(depth), nodes);
    }
    // From the fifth action on there are mills.
    let five = perft(&mut start.clone(), 5);
    assert_eq!(five, 24 * 23 * 22 * 21 * 20);
    let mut seen = [0; 4];
    for seed in 0..60u64 {
        let mut g = start.clone();
        for step in 0..160u64 {
            let list = moves(&g);
            if list.is_empty() {
                break;
            }
            if step % 5 == 0 && !matches!(g.outcome(), Outcome::Draw(_)) {
                let depth = if list.len() > 24 { 2 } else { 3 };
                // The naive rules know no history, so start from a fresh one.
                let naive = Naive::of_game(&g).perft(depth);
                assert_eq!(perft(&mut without_past(&g), depth), naive, "{seed} {step}");
                let flying = g.flying(g.current_player());
                seen[usize::from(flying) * 2 + usize::from(g.capturing())] += 1;
            }
            let naive = Naive::of_game(&g);
            assert_eq!(naive.moves(), list, "the same moves in the same order");
            g.make(list[mix(seed << 32 | step) as usize % list.len()]);
        }
    }
    assert!(seen.iter().take(3).all(|n| *n > 5), "{seen:?}");
}

#[test]
fn diagonals_are_mills() {
    for diagonal in &LINES[16..] {
        let [a, b, c] = *diagonal;
        for (last, rest) in [(a, [b, c]), (b, [a, c]), (c, [a, b])] {
            let other = if a == 0 { [5, 13] } else { [7, 15] };
            let mut g = at(&rest, &other, [10, 10], First);
            play(&mut g, &[Place(last)]);
            assert!(g.capturing());
            assert_eq!(moves(&g), other.map(Capture));
        }
    }
    // The same pieces close nothing in Nine Men's Morris.
    let mut nine =
        Morris::from_position(Config::default(), [&[0, 8], &[5, 13]], [7, 7], First).unwrap();
    nine.apply(Place(16)).unwrap();
    assert!(!nine.capturing());
}

#[test]
fn three_in_a_row_must_follow_one_line() {
    let near_misses: [&[u8]; 6] = [
        // Around a corner.
        &[1, 2, 3],
        &[8, 0, 1],
        // Two diagonals never meet, and side points have none.
        &[0, 8, 9],
        &[8, 16, 17],
        // The same diagonal of the drawing, but across the empty centre.
        &[8, 16, 20],
        // Only two of the three are mine.
        &[0, 8],
    ];
    for pieces in near_misses {
        for last in pieces {
            let rest: Vec<u8> = pieces.iter().copied().filter(|p| p != last).collect();
            let mut g = at(&rest, &[5, 13], [9, 9], First);
            play(&mut g, &[Place(*last)]);
            assert!(!g.capturing(), "{pieces:?} by {last}");
            assert_eq!(g.current_player(), Second);
        }
    }
    let mut g = at(&[0, 8], &[16, 13], [9, 9], First);
    play(&mut g, &[Place(17)]);
    assert!(!g.capturing());
}

#[test]
fn an_old_mill_does_not_capture_again() {
    let mut g = at(&[0, 8, 16], &[5, 13], [5, 5], First);
    play(&mut g, &[Place(3)]);
    assert!(!g.capturing());
}

#[test]
fn slides_follow_the_diagonals_between_neighbouring_rings_only() {
    let g = at(&[0, 5, 13, 21], &[4, 6, 12, 14], [0, 0], First);
    let list = moves(&g);
    for (to, legal) in [
        (1, true),
        (7, true),
        (8, true),
        (16, false),
        (9, false),
        (2, false),
    ] {
        assert_eq!(list.contains(&Slide(0, to)), legal, "0 to {to}");
    }
    // A side point has no diagonal.
    let g = at(&[9, 5, 13, 21], &[4, 6, 12, 14], [0, 0], First);
    let from: Vec<Move> = moves(&g)
        .into_iter()
        .filter(|m| matches!(m, Slide(9, _)))
        .collect();
    assert_eq!(from, [Slide(9, 1), Slide(9, 8), Slide(9, 10), Slide(9, 17)]);
}

#[test]
fn one_capture_even_for_three_mills_at_once() {
    // Point 0 closes the top, the left side and the diagonal together.
    let mut g = at(&[1, 2, 6, 7, 8, 16], &[4, 12, 13, 3], [4, 4], First);
    play(&mut g, &[Place(0), Capture(4)]);
    assert_eq!((g.capturing(), g.current_player()), (false, Second));
}

#[test]
fn milled_pieces_are_protected_unless_all_are_milled() {
    // The diagonal 4-12-20 protects its pieces, 13 stands alone.
    let mut g = at(&[0, 1], &[4, 12, 20, 13], [5, 5], First);
    play(&mut g, &[Place(2)]);
    assert_eq!(moves(&g), [Capture(13)]);
    assert_eq!(g.apply(Capture(12)), Err(GameError::IllegalMove));
    let mut g = at(&[0, 1], &[4, 12, 20], [5, 5], First);
    play(&mut g, &[Place(2)]);
    assert_eq!(moves(&g), [4, 12, 20].map(Capture));
}

#[test]
fn a_reopened_diagonal_captures_again() {
    let mut g = at(&[0, 8, 16, 21], &[4, 5, 11, 2], [0, 0], First);
    play(&mut g, &[Slide(16, 17), Slide(11, 10), Slide(17, 16)]);
    assert!(g.capturing());
}

#[test]
fn flying_needs_three_pieces_and_an_empty_reserve() {
    let far = Slide(0, 20);
    let foe = [1, 7, 12, 14];
    assert!(moves(&at(&[0, 4, 9], &foe, [0, 0], First)).contains(&far));
    assert!(!moves(&at(&[0, 4, 9, 11], &foe, [0, 0], First)).contains(&far));
    let placing = moves(&at(&[0, 4, 9], &foe, [1, 0], First));
    assert!(placing.iter().all(|m| matches!(m, Place(_))));
    // The opponent of a flying player still walks.
    assert!(!moves(&at(&[0, 4, 9], &foe, [0, 0], Second)).contains(&Slide(1, 20)));
    let grounded = Config { flying: false };
    let g = TwelveMorris::from_position(grounded, [&[0, 4, 9], &foe], [0; 2], First).unwrap();
    assert!(!moves(&g).contains(&far));
}

#[test]
fn losing_with_two_pieces() {
    let mut g = at(&[0, 8, 17], &[4, 12, 14], [0, 0], First);
    play(&mut g, &[Slide(17, 16), Capture(4)]);
    assert_eq!(g.outcome(), Outcome::Win(First, "pieces"));
    assert!(moves(&g).is_empty());
    assert_eq!(g.apply(Slide(12, 13)), Err(GameError::GameOver));
    // Two pieces are enough while there is a reserve.
    let g = at(&[0, 8, 16], &[4, 12], [0, 1], Second);
    assert_eq!(g.outcome(), Outcome::Ongoing);
}

#[test]
fn losing_without_a_move() {
    // The corner 0 needs one more blocker than in Nine Men's Morris.
    let foe = [0, 2, 4, 6];
    let shut = [1, 3, 5, 7, 8, 10, 12, 14];
    let g = at(&shut, &foe, [0, 0], Second);
    assert_eq!(g.outcome(), Outcome::Win(First, "blocked"));
    let open = [1, 3, 5, 7, 9, 10, 12, 14];
    let g = at(&open, &foe, [0, 0], Second);
    assert_eq!(moves(&g), [Slide(0, 8)]);
    // A player with a reserve is never blocked.
    let g = at(&shut, &foe, [0, 1], Second);
    assert_eq!(g.outcome(), Outcome::Ongoing);
}

/// Twelve points for each player, without a line of three.
fn full_without_mills() -> ([u8; 12], [u8; 12]) {
    let split = (0..1u32 << 24)
        .filter(|s| s.count_ones() == 12)
        .find(|s| {
            LINES
                .iter()
                .all(|l| !matches!((s & set(l)).count_ones(), 0 | 3))
        })
        .expect("such a board exists");
    let pick = |own: bool| {
        let mut points = (0..24).filter(|p| (split >> p & 1 == 1) == own);
        std::array::from_fn(|_| points.next().unwrap())
    };
    (pick(true), pick(false))
}

#[test]
fn a_full_board_is_a_draw() {
    // A whole game: 24 placements and no mill.
    let (first, second) = full_without_mills();
    let mut g = TwelveMorris::new(Config::default());
    for i in 0..12 {
        assert_eq!(g.outcome(), Outcome::Ongoing);
        play(&mut g, &[Place(first[i]), Place(second[i])]);
        assert!(!g.capturing());
    }
    assert_eq!(g.outcome(), Outcome::Draw("full"));
    assert_eq!((g.reserve(First), g.reserve(Second)), (0, 0));
    assert!(moves(&g).is_empty());
    assert_eq!(g.apply(Slide(0, 1)), Err(GameError::GameOver));
    let copy = TwelveMorris::deserialize(&g.serialize()).unwrap();
    assert_eq!(copy.outcome(), Outcome::Draw("full"));
}

#[test]
fn a_mill_with_the_last_piece_opens_the_board_again() {
    // Second fills the last point, 16, and closes the diagonal 0-8-16.
    let second = [0, 8, 2, 4, 6, 9, 11, 13, 15, 17, 19];
    let first = [1, 3, 5, 7, 10, 12, 14, 18, 20, 21, 22, 23];
    let mut g = at(&first, &second, [0, 1], Second);
    play(&mut g, &[Place(16)]);
    assert_eq!((g.outcome(), g.capturing()), (Outcome::Ongoing, true));
    let list = moves(&g);
    assert!(!list.is_empty());
    for take in list {
        let Capture(hole) = take else { panic!() };
        let mut next = g.clone();
        play(&mut next, &[take]);
        let near = TwelveMorris::ADJACENT[usize::from(hole)] & next.pieces(First);
        if near == 0 {
            // One hole that the player on move cannot reach is an ordinary block.
            assert_eq!(next.outcome(), Outcome::Win(Second, "blocked"));
        } else {
            assert_eq!(next.outcome(), Outcome::Ongoing);
            assert_eq!(moves(&next).len(), near.count_ones() as usize);
        }
    }
}

#[test]
fn a_piece_taken_earlier_leaves_room() {
    let first = [1, 3, 5, 7, 10, 12, 14, 18, 20, 21, 22, 23];
    let second = [0, 2, 4, 6, 9, 11, 13, 15, 17, 19];
    let mut g = at(&first, &second, [0, 1], Second);
    play(&mut g, &[Place(8)]);
    assert!(!g.capturing());
    assert_eq!(g.outcome(), Outcome::Ongoing);
    assert_eq!(moves(&g), [Slide(23, 16)]);
}

#[test]
fn draws_by_repetition_and_by_the_quiet_limit() {
    let mut g = at(&[0, 4, 9, 20], &[2, 6, 13, 22], [0, 0], First);
    let cycle = [Slide(0, 8), Slide(2, 3), Slide(8, 0), Slide(3, 2)];
    play(&mut g, &cycle);
    assert_eq!(g.outcome(), Outcome::Ongoing);
    assert!(g.is_repeated());
    play(&mut g, &cycle[..3]);
    assert_eq!(g.outcome(), Outcome::Ongoing);
    play(&mut g, &cycle[3..]);
    assert_eq!(g.outcome(), Outcome::Draw("repetition"));

    let start = at(&[0, 4, 9, 20], &[2, 6, 13, 22], [0, 0], First);
    let quiet = |n: u16| {
        let mut bytes = start.serialize();
        bytes[14..16].copy_from_slice(&n.to_le_bytes());
        TwelveMorris::deserialize(&bytes).unwrap()
    };
    let mut g = quiet(98);
    play(&mut g, &[Slide(0, 8)]);
    assert_eq!(g.outcome(), Outcome::Ongoing);
    play(&mut g, &[Slide(2, 3)]);
    assert_eq!(g.outcome(), Outcome::Draw("quiet"));
}

#[test]
fn playouts_keep_every_invariant() {
    let mut endings = std::collections::BTreeMap::new();
    let mut digest = 0;
    for seed in 0..400u64 {
        let config = Config {
            flying: seed % 2 == 0,
        };
        let mut g = TwelveMorris::new(config);
        let mut log = vec![];
        for step in 0u64.. {
            let list = moves(&g);
            if g.outcome() != Outcome::Ongoing {
                assert!(list.is_empty());
                break;
            }
            assert!(!list.is_empty(), "an ongoing game must have a move");
            let m = list[mix(seed << 32 | step) as usize % list.len()];
            let code = TwelveMorris::encode_move(m);
            assert_eq!(TwelveMorris::decode_move(code), Some(m));
            let (before, key) = (g.clone(), g.position_key());
            let undo = g.make(m);
            let after = g.serialize();
            g.unmake(undo);
            assert_eq!(g, before);
            assert_eq!(g.position_key(), key);
            g.apply(m).unwrap();
            assert_eq!(g.serialize(), after);
            let copy = TwelveMorris::deserialize(&after).unwrap();
            assert_eq!(copy.serialize(), after);
            assert_eq!((copy.outcome(), moves(&copy)), (g.outcome(), moves(&g)));
            log.push(code);
        }
        let mut replay = TwelveMorris::new(config);
        for code in log {
            play(&mut replay, &[TwelveMorris::decode_move(code).unwrap()]);
        }
        assert_eq!(replay.state_hash(), g.state_hash());
        assert_eq!(replay.outcome(), g.outcome());
        digest = mix(digest ^ g.state_hash());
        *endings.entry(format!("{:?}", g.outcome())).or_insert(0) += 1;
    }
    println!("{endings:?}");
    // Changes only if the rules, the move order or the bytes do. Then the game
    // needs another `RULESET_VERSION`.
    assert_eq!(digest, 0xc2c9efcccdce198e, "{digest:#x}");
}

#[test]
fn malformed_states_are_rejected() {
    let start = TwelveMorris::new(Config::default());
    let mut midgame = start.clone();
    play(
        &mut midgame,
        &[Place(0), Place(5), Place(8), Place(13), Place(16)],
    );
    for good in [start.serialize(), midgame.serialize()] {
        assert!(TwelveMorris::deserialize(&good).is_ok());
        for len in 0..good.len() {
            if let Ok(g) = TwelveMorris::deserialize(&good[..len]) {
                // Only whole missing history entries can go unnoticed.
                assert_eq!(g.serialize(), good[..len]);
            }
        }
        for i in 0..good.len() {
            for bit in 0..8 {
                let mut bad = good.clone();
                bad[i] ^= 1 << bit;
                if let Ok(g) = TwelveMorris::deserialize(&bad) {
                    assert_eq!(g.serialize(), bad);
                }
            }
        }
        // Too many pieces, and a piece outside the board.
        for (at, value) in [(10, 13), (9, 1), (5, 1), (0, 1), (1, 2), (12, 2), (13, 2)] {
            let mut bad = good.clone();
            bad[at] = value;
            assert!(TwelveMorris::deserialize(&bad).is_err(), "byte {at}");
        }
    }
    // Noise of every length, with and without a plausible first byte.
    for seed in 0..20_000u64 {
        let mut noise: Vec<u8> = (0..seed % 48)
            .map(|i| mix(seed << 8 | i) as u8 & if seed % 3 == 0 { 1 } else { 0xff })
            .collect();
        if let Some(first) = noise.first_mut().filter(|_| seed % 2 == 0) {
            *first = 12;
        }
        if let Ok(g) = TwelveMorris::deserialize(&noise) {
            assert_eq!(g.serialize(), noise);
        }
    }
    let build = |pieces: [&[u8]; 2], reserve| {
        TwelveMorris::from_position(Config::default(), pieces, reserve, First).is_ok()
    };
    assert!(build([&[0], &[1]], [11, 11]));
    assert!(!build([&[0], &[1]], [12, 11]));
    assert!(!build([&[0], &[0]], [1, 1]));
    assert!(!build([&[24], &[1]], [1, 1]));
    assert!(!build([&[0, 0], &[1]], [1, 1]));
}

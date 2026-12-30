mod common;

use common::*;
use fanorona::{Fanorona, Move, QUIET_LIMIT, STRONG, adjacent, point_name};
use game_core::{Game, GameError, Outcome, Player, Player::*, mix};
use std::collections::HashMap;

fn index(name: &str) -> u8 {
    (0..45).find(|p| point_name(*p) == name).unwrap()
}
fn set(names: &str) -> u64 {
    names.split_whitespace().fold(0, |s, n| s | 1 << index(n))
}

/// The example position in Schadd et al., "Best Play in Fanorona Leads to Draw".
const PAPER: [&str; 5] = [
    ".........",
    "..b..wbwb",
    ".........",
    ".w.bb.b..",
    ".........",
];

#[test]
fn line_topology() {
    assert_eq!(STRONG.count_ones(), 23);
    assert_eq!(STRONG & set("a1 b2 e3 i5 a5 i1"), set("a1 b2 e3 i5 a5 i1"));
    assert_eq!(STRONG & set("b1 a2 e2 e4 i4"), 0);
    // 76 straight segments and one diagonal in each of the 32 squares.
    let ends: u32 = (0..45).map(|p| adjacent(p).count_ones()).sum();
    assert_eq!(ends, 2 * (76 + 32));
    for p in 0..45 {
        for q in 0..45 {
            assert_eq!(adjacent(p) >> q & 1, adjacent(q) >> p & 1);
        }
    }
    assert_eq!(adjacent(index("a1")), set("b1 a2 b2"));
    assert_eq!(adjacent(index("b1")), set("a1 c1 b2"));
    assert_eq!(adjacent(index("i4")), set("i5 i3 h4"));
    assert_eq!(adjacent(index("e3")), set("d2 e2 f2 d3 f3 d4 e4 f4"));
    assert_eq!(adjacent(index("e2")), set("e1 e3 d2 f2"));
}

#[test]
fn setup_and_the_five_openings() {
    let g = Fanorona::new(());
    assert_eq!(
        show(&g),
        [
            "bbbbbbbbb",
            "bbbbbbbbb",
            "bwbw.bwbw",
            "wwwwwwwww",
            "wwwwwwwww"
        ]
    );
    assert_eq!(g.current_player(), First);
    assert_eq!(legal(&g), "d2-e3A d3-e3A d3-e3W e2-e3A f2-e3A");
    // No opening can be continued, so the first turn is a single capture anyway.
    for m in moves(&g) {
        let mut next = g.clone();
        next.apply(m).unwrap();
        assert_eq!(next.current_player(), Second);
    }
}

#[test]
fn approach_takes_one_unbroken_line() {
    let mut g = at(PAPER, First);
    assert_eq!(legal(&g), "b2-c2A f4-e3A f4-e4W");
    let mv = Move::Approach(index("b2"), index("c2"));
    assert_eq!(g.captured_by(mv), Some(set("d2 e2")));
    play(&mut g, "b2-c2A");
    // g2 stands behind a gap and stays.
    assert_eq!(show(&g)[3], "..w...b..");
}

#[test]
fn withdrawal_stops_at_an_own_piece() {
    let mut g = at(PAPER, First);
    play(&mut g, "f4-e4W");
    // i4 is shielded by the white piece on h4.
    assert_eq!(show(&g)[1], "..b.w..wb");
}

#[test]
fn nothing_is_taken_across_a_gap_or_around_a_corner() {
    // From b3 the enemy on e3 is one point too far and d5 lies on no line.
    let g = at(
        [
            "...b.....",
            ".........",
            ".w..b....",
            ".........",
            ".........",
        ],
        First,
    );
    assert_eq!(legal(&g), "b3-a3 b3-b2 b3-b4 b3-c3");
    // On a strong point the diagonal counts, on the weak neighbour it does not.
    let strong = [
        "..b......",
        ".........",
        "w........",
        ".........",
        ".........",
    ];
    assert_eq!(legal(&at(strong, First)), "a3-b4A");
    let weak = [
        "...b.....",
        ".........",
        ".w.......",
        ".........",
        ".........",
    ];
    assert!(!legal(&at(weak, First)).contains('A'));
}

#[test]
fn a_step_never_takes_both_ways() {
    let rows = [
        ".........",
        ".........",
        "..bw.bb..",
        ".........",
        "b........",
    ];
    let g = at(rows, First);
    assert_eq!(legal(&g), "d3-e3A d3-e3W");
    let mut a = g.clone();
    play(&mut a, "d3-e3A");
    assert_eq!(show(&a)[2], "..b.w....");
    let mut w = g.clone();
    play(&mut w, "d3-e3W");
    assert_eq!(show(&w)[2], "....wbb..");
    let (from, to) = (index("d3"), index("e3"));
    let codes = [
        Move::Paika(from, to),
        Move::Approach(from, to),
        Move::Withdraw(from, to),
    ]
    .map(Fanorona::encode_move);
    assert!(codes[0] != codes[1] && codes[1] != codes[2] && codes[0] != codes[2]);
}

#[test]
fn capturing_is_mandatory() {
    let mut g = at(PAPER, First);
    let paika = Move::Paika(index("b2"), index("b1"));
    assert_eq!(g.apply(paika), Err(GameError::IllegalMove));
    // With the enemies out of reach the same step is fine.
    let mut g = at(
        [
            "........b",
            ".........",
            ".........",
            ".w.......",
            ".........",
        ],
        First,
    );
    g.apply(paika).unwrap();
    assert_eq!((g.current_player(), g.quiet_turns()), (Second, 1));
}

#[test]
fn a_sequence_is_optional_and_belongs_to_one_piece() {
    // The white piece on i1 could capture i3 as well, but only as a new turn.
    let rows = [
        ".........",
        "..b......",
        "........b",
        ".w.bb....",
        "........w",
    ];
    let mut g = at(rows, First);
    assert_eq!(legal(&g), "b2-c2A i1-i2A");
    play(&mut g, "b2-c2A");
    assert_eq!(g.current_player(), First);
    assert_eq!(g.moving_piece(), Some(index("c2")));
    assert_eq!(g.visited(), set("b2 c2"));
    assert_eq!(g.last_direction(), Some(0));
    assert_eq!(legal(&g), "c2-c3A end");
    let mut stop = g.clone();
    play(&mut stop, "end");
    assert_eq!(stop.current_player(), Second);
    assert_eq!((stop.moving_piece(), stop.visited()), (None, 0));
    assert_eq!(stop.apply(Move::End), Err(GameError::IllegalMove));
    play(&mut g, "c2-c3A");
    // No capture is left, so the turn ends without an extra action.
    assert_eq!((g.current_player(), g.moving_piece()), (Second, None));
}

#[test]
fn no_two_steps_in_a_row_in_the_same_direction() {
    let mut g = at(PAPER, First);
    play(&mut g, "f4-e4W");
    // e4-d4 would approach c4, but it goes west again.
    assert_eq!(legal(&g), "e4-e3A end");
    // The previous turn does not matter.
    let mut fresh = g.clone();
    play(&mut fresh, "end");
    let same = Fanorona::from_position([fresh.pieces(First), fresh.pieces(Second)], First).unwrap();
    assert!(legal(&same).contains("e4-d4A"));
}

#[test]
fn a_direction_may_return_after_another_step() {
    let mut g = at(
        [
            "........b",
            ".........",
            ".b.......",
            "...b.....",
            "w.b......",
        ],
        First,
    );
    play(&mut g, "a1-b1A b1-b2A b2-c2A");
    assert_eq!(g.pieces(Second), set("i5"));
}

#[test]
fn no_point_is_visited_twice() {
    // From e3 the step back to f4 would withdraw from d2.
    let mut g = at(PAPER, First);
    play(&mut g, "f4-e4W e4-e3A");
    assert_eq!(g.current_player(), Second);
    assert_eq!(g.pieces(Second) & set("d2"), set("d2"));
    // The same step is legal for a piece that has not been on f4.
    let same = Fanorona::from_position([g.pieces(First), g.pieces(Second)], First).unwrap();
    assert!(legal(&same).contains("e3-f4W"));
}

#[test]
fn losing_the_last_piece() {
    let mut g = at(
        [
            ".........",
            ".........",
            ".........",
            ".........",
            "w.bb.....",
        ],
        First,
    );
    play(&mut g, "a1-b1A");
    assert_eq!(g.outcome(), Outcome::Win(First, "pieces"));
    assert!(moves(&g).is_empty());
    assert_eq!(g.apply(Move::End), Err(GameError::GameOver));
}

#[test]
fn a_player_without_a_move_loses() {
    let shut = [
        ".........",
        ".........",
        ".........",
        "ww.......",
        "bw.......",
    ];
    assert_eq!(at(shut, Second).outcome(), Outcome::Win(First, "blocked"));
    assert_eq!(at(shut, First).outcome(), Outcome::Ongoing);
    let diagonal_open = [
        ".........",
        ".........",
        ".........",
        "w........",
        "bw.......",
    ];
    assert_eq!(at(diagonal_open, Second).outcome(), Outcome::Ongoing);
    // A weak point has no diagonals, so free diagonal neighbours do not help.
    let weak = [
        ".........",
        ".........",
        ".........",
        ".w.......",
        "wbw......",
    ];
    assert_eq!(at(weak, Second).outcome(), Outcome::Win(First, "blocked"));
}

const FAR_APART: [&str; 5] = [
    "......b..",
    ".........",
    ".........",
    ".........",
    "w........",
];

#[test]
fn third_occurrence_is_a_draw() {
    let mut g = at(FAR_APART, First);
    let cycle = "a1-b1 g5-h5 b1-a1 h5-g5";
    play(&mut g, cycle);
    assert_eq!(g.outcome(), Outcome::Ongoing);
    assert!(g.is_repeated());
    play(&mut g, "a1-b1 g5-h5 b1-a1");
    assert_eq!(g.outcome(), Outcome::Ongoing);
    play(&mut g, "h5-g5");
    assert_eq!(g.outcome(), Outcome::Draw("repetition"));
}

#[test]
fn the_same_board_with_the_other_player_on_move_is_no_repetition() {
    let mut g = at(FAR_APART, First);
    let start = g.clone();
    // White walks a triangle in three turns, Black goes and returns in two.
    play(&mut g, "a1-b1 g5-h5 b1-b2 h5-g5 b2-a1");
    assert_eq!(show(&g), show(&start));
    assert!(!g.is_repeated());
    assert_ne!(g.position_key(), start.position_key());
}

#[test]
fn a_hundred_quiet_turns_are_a_draw() {
    // Loops of five and eight points: no position occurs three times.
    let white = ["a1", "b1", "c1", "b2", "a2"];
    let black = ["g5", "h5", "i5", "i4", "i3", "h3", "g3", "g4"];
    let mut g = at(FAR_APART, First);
    for turn in 0..usize::from(QUIET_LIMIT) {
        assert_eq!(g.outcome(), Outcome::Ongoing, "turn {turn}");
        let (path, i) = if turn % 2 == 0 {
            (&white[..], turn / 2)
        } else {
            (&black[..], turn / 2)
        };
        let step = format!("{}-{}", path[i % path.len()], path[(i + 1) % path.len()]);
        play(&mut g, &step);
        assert_eq!(
            Fanorona::deserialize(&g.serialize()).unwrap().serialize(),
            g.serialize()
        );
    }
    assert_eq!(g.outcome(), Outcome::Draw("quiet"));
}

#[test]
fn a_capture_clears_the_quiet_count_and_the_history() {
    let mut g = at(
        [
            "w........",
            ".........",
            ".........",
            ".........",
            "w..b.....",
        ],
        First,
    );
    let empty_history = g.serialize().len();
    play(&mut g, "a1-b1");
    assert_eq!(g.quiet_turns(), 1);
    assert_eq!(g.serialize().len(), empty_history + 8);
    play(&mut g, "d1-c1A");
    assert_eq!(g.quiet_turns(), 0);
    assert_eq!(g.serialize().len(), empty_history);
}

fn perft(g: &mut Fanorona, depth: u32) -> u64 {
    if depth == 0 {
        return 1;
    }
    moves(g)
        .into_iter()
        .map(|m| {
            let undo = g.make(m);
            let n = perft(g, depth - 1);
            g.unmake(undo);
            n
        })
        .sum()
}

#[test]
fn perft_matches_the_naive_generator() {
    let mut start = Fanorona::new(());
    let naive = Naive::of(&start);
    let counts: Vec<u64> = (1..=6).map(|d| perft(&mut start, d)).collect();
    let expected: Vec<u64> = (1..=6).map(|d| naive.perft(d)).collect();
    println!("perft from the start: {counts:?}");
    assert_eq!(counts, expected);
    assert_eq!(counts, [5, 17, 64, 337, 1_496, 6_884]);
    let mut paper = at(PAPER, First);
    let naive = Naive::of(&paper);
    let counts: Vec<u64> = (1..=5).map(|d| perft(&mut paper, d)).collect();
    println!("perft from the paper's example: {counts:?}");
    assert_eq!(counts, (1..=5).map(|d| naive.perft(d)).collect::<Vec<_>>());
    for seed in 0..60 {
        let mut g = scattered(seed, 5, 5);
        if g.outcome() == Outcome::Ongoing {
            assert_eq!(perft(&mut g, 3), Naive::of(&g).perft(3), "{:?}", show(&g));
        }
    }
}

#[test]
fn playouts_keep_every_invariant() {
    let mut endings = [0; 3];
    let (mut unfinished, mut longest) = (0, 0);
    let mut keys = HashMap::new();
    for seed in 0..400u64 {
        let mut g = Fanorona::new(());
        let mut naive = Naive::of(&g);
        let mut log = vec![];
        let mut steps_in_turn = 0;
        for step in 0u64.. {
            let list = moves(&g);
            if g.outcome() != Outcome::Ongoing {
                assert!(list.is_empty());
                break;
            }
            assert!(!list.is_empty(), "an ongoing game must have a move");
            let mut same: Vec<Step> = list.iter().map(|m| Step::of(*m)).collect();
            same.sort();
            assert_eq!(same, naive.steps(), "{:?}", show(&g));

            let m = random_move(&g, seed << 32 | step).unwrap();
            for m in &list {
                assert_eq!(Fanorona::decode_move(Fanorona::encode_move(*m)), Some(*m));
            }
            let before = g.clone();
            let undo = g.make(m);
            let after = g.serialize();
            g.unmake(undo);
            assert_eq!(g, before);
            g.apply(m).unwrap();
            assert_eq!(g.serialize(), after);
            naive = naive.play(Step::of(m));

            let copy = Fanorona::deserialize(&after).unwrap();
            assert_eq!(copy.serialize(), after);
            assert_eq!((copy.outcome(), moves(&copy)), (g.outcome(), moves(&g)));
            assert_eq!(copy.position_key(), g.position_key());
            assert_eq!(copy.is_repeated(), g.is_repeated());
            if g.moving_piece().is_some() {
                unfinished += 1;
                steps_in_turn += 1;
                longest = longest.max(steps_in_turn);
            } else {
                steps_in_turn = 0;
            }
            // Everything that affects legality has to change the key.
            let state = (
                g.current_player(),
                [g.pieces(First), g.pieces(Second), g.visited()],
                (g.moving_piece(), g.last_direction()),
            );
            assert_eq!(*keys.entry(g.position_key()).or_insert(state), state);
            log.push(m);
        }
        let mut replay = Fanorona::new(());
        for m in log {
            replay.apply(m).unwrap();
        }
        assert_eq!(replay.state_hash(), g.state_hash());
        match g.outcome() {
            Outcome::Win(p, _) => endings[p.index()] += 1,
            _ => endings[2] += 1,
        }
    }
    println!("first/second/draw: {endings:?}; {unfinished} states inside a sequence");
    println!(
        "longest run of unfinished steps: {longest}; {} keys",
        keys.len()
    );
    assert!(unfinished > 1_000);
}

#[test]
fn codes_outside_the_move_list_are_rejected() {
    let mut valid = 0;
    for code in 0..1 << 16 {
        if let Some(m) = Fanorona::decode_move(code) {
            assert_eq!(Fanorona::encode_move(m), code);
            valid += 1;
        }
    }
    // Three kinds of step for each direction of 108 segments, and the end action.
    assert_eq!(valid, 3 * 216 + 1);
    assert_eq!(Fanorona::decode_move(u32::MAX), None);
    assert_eq!(Fanorona::decode_move(1 << 20 | 3 << 12), None);
}

#[test]
fn malformed_states_are_rejected() {
    let mut middle = at(PAPER, First);
    play(&mut middle, "f4-e4W");
    let mut quiet = at(FAR_APART, First);
    play(&mut quiet, "a1-b1 g5-h5");
    for good in [
        Fanorona::new(()).serialize(),
        middle.serialize(),
        quiet.serialize(),
    ] {
        for len in 0..good.len() {
            assert!(Fanorona::deserialize(&good[..len]).is_err(), "length {len}");
        }
        assert!(Fanorona::deserialize(&[&good[..], &[0; 8]].concat()).is_err());
        for i in 0..good.len() {
            for bit in 0..8 {
                let mut bad = good.clone();
                bad[i] ^= 1 << bit;
                if let Ok(g) = Fanorona::deserialize(&bad) {
                    assert_eq!(g.serialize(), bad);
                    assert!(g.outcome() != Outcome::Ongoing || !moves(&g).is_empty());
                }
            }
        }
    }
    for seed in 0..20_000u64 {
        let bytes: Vec<u8> = (0..38).map(|i| mix(seed << 8 | i) as u8).collect();
        assert!(Fanorona::deserialize(&bytes).is_err());
    }
}

#[test]
fn impossible_sequences_are_rejected() {
    let mut g = at(PAPER, First);
    play(&mut g, "f4-e4W");
    let good = g.serialize();
    assert_eq!((good[2], good[3]), (index("e4"), 4));
    let with = |edit: &dyn Fn(&mut Vec<u8>)| {
        let mut bytes = good.clone();
        edit(&mut bytes);
        Fanorona::deserialize(&bytes)
    };
    let visited = |v: u64| move |b: &mut Vec<u8>| b[22..30].copy_from_slice(&v.to_le_bytes());
    assert!(with(&|_| ()).is_ok());
    assert!(with(&|b| b[2] = 99).is_err(), "piece off the board");
    assert!(with(&|b| b[2] = index("h4")).is_err(), "another piece");
    assert!(with(&|b| b[3] = 9).is_err(), "no such direction");
    assert!(with(&|b| b[3] = 2).is_err(), "did not come from there");
    assert!(
        with(&|b| b[4] = 1).is_err(),
        "a capture resets the quiet count"
    );
    assert!(with(&visited(0)).is_err(), "piece without a path");
    assert!(with(&visited(set("f4"))).is_err(), "path without the piece");
    assert!(
        with(&visited(set("f4 e4 c4"))).is_err(),
        "path over a piece"
    );
    assert!(
        with(&visited(set("f4 e4 e3"))).is_err(),
        "nothing left to capture"
    );
    // A longer but possible path is another position with another key.
    let longer = with(&visited(set("f4 e4 f5"))).unwrap();
    assert_ne!(longer.position_key(), g.position_key());
}

#[test]
fn impossible_positions_are_rejected() {
    let bad = |a, b| Fanorona::from_position([a, b], Player::First).is_err();
    assert!(bad(1, 1), "two pieces on one point");
    assert!(bad(1, 1 << 45), "off the board");
    assert!(bad(1, 0), "an opponent without pieces has lost before");
    assert!(bad((1 << 23) - 1, 1 << 30), "23 pieces");
    assert!(!bad((1 << 22) - 1, 1 << 30));
}

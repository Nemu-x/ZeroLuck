mod common;

use bagh_chal::{ADJACENT, BaghChal, GOATS, LANDINGS, Move, QUIET_LIMIT, between};
use common::{Naive, board, moves, names, play, point};
use game_core::{Game, GameError, Outcome, Player::*, mix};

fn new() -> BaghChal {
    BaghChal::new(())
}
fn has(g: &BaghChal, name: &str) -> bool {
    names(g).iter().any(|n| n == name)
}
fn neighbours_of(table: &[u32; 25], name: &str) -> Vec<String> {
    let set = table[usize::from(point(name))];
    (0..25)
        .filter(|p| set >> p & 1 == 1)
        .map(bagh_chal::point_name)
        .collect()
}

/// With no reserve: sixteen goats on the board, four captured.
const LATE: &str = "
    T G G G T
    G G G G G
    G . . . G
    G G . G G
    T . G G T";

#[test]
fn board_lines() {
    // 40 orthogonal lines and 16 diagonal ones, seen from both ends.
    assert_eq!(ADJACENT.iter().map(|a| a.count_ones()).sum::<u32>(), 112);
    // 30 orthogonal jumps and 10 diagonal ones, both ways.
    assert_eq!(LANDINGS.iter().map(|a| a.count_ones()).sum::<u32>(), 80);
    assert_eq!(neighbours_of(&ADJACENT, "a1"), ["b1", "a2", "b2"]);
    assert_eq!(neighbours_of(&ADJACENT, "b1"), ["a1", "c1", "b2"]);
    assert_eq!(neighbours_of(&ADJACENT, "a3").len(), 5);
    assert_eq!(neighbours_of(&ADJACENT, "c3").len(), 8);
    assert_eq!(
        neighbours_of(&ADJACENT, "c2"),
        ["c1", "b2", "d2", "c3"],
        "c2 has no diagonals"
    );
    assert_eq!(neighbours_of(&LANDINGS, "a1"), ["c1", "a3", "c3"]);
    assert_eq!(neighbours_of(&LANDINGS, "b1"), ["d1", "b3"]);
    assert_eq!(neighbours_of(&LANDINGS, "b2"), ["d2", "b4", "d4"]);
    for p in 0..25u8 {
        for q in 0..25u8 {
            let (i, j) = (usize::from(p), usize::from(q));
            assert_eq!(ADJACENT[i] >> q & 1, ADJACENT[j] >> p & 1);
            assert_eq!(LANDINGS[i] >> q & 1, LANDINGS[j] >> p & 1);
            if LANDINGS[i] >> q & 1 == 1 {
                let mid = between(p, q);
                assert_eq!(ADJACENT[i] >> mid & 1, 1, "{p} to {q}");
                assert_eq!(ADJACENT[j] >> mid & 1, 1, "{p} to {q}");
            }
        }
    }
}

#[test]
fn start() {
    let mut g = new();
    let drawn = board(
        "T . . . T
         . . . . .
         . . . . .
         . . . . .
         T . . . T",
        20,
        First,
    );
    assert_eq!(g, drawn);
    assert_eq!(
        (g.current_player(), g.reserve(), g.captured()),
        (First, 20, 0)
    );
    assert_eq!(moves(&g).len(), 21);
    assert!(moves(&g).iter().all(|m| matches!(m, Move::Place(_))));
    play(&mut g, "c3");
    assert_eq!((g.current_player(), g.reserve()), (Second, 19));
    // Tigers move from their very first turn.
    assert_eq!(moves(&g).len(), 12);
    assert!(has(&g, "a1-b2"));
}

#[test]
fn goats_stay_put_until_all_have_entered() {
    let art = "
        T G G G T
        . . . . G
        G G G G G
        G G G G G
        T G G G T";
    let mut g = board(art, 1, First);
    assert_eq!(names(&g), ["a4", "b4", "c4", "d4"]);
    assert_eq!(
        g.apply(Move::Step(point("a3"), point("a4"))),
        Err(GameError::IllegalMove)
    );
    play(&mut g, "d4 a5-b4");
    // The last goat is in: from here on goats step and nothing can be placed.
    assert!(moves(&g).iter().all(|m| matches!(m, Move::Step(..))));
    assert!(has(&g, "a3-a4") && has(&g, "c3-c4") && has(&g, "b5-a5"));
    assert!(
        !has(&g, "b3-a4") && !has(&g, "b3-c4"),
        "b3 has no diagonals"
    );
    assert!(!has(&g, "b4-a4"), "goats cannot move a tiger");
    assert_eq!(
        g.apply(Move::Place(point("c4"))),
        Err(GameError::IllegalMove)
    );
}

#[test]
fn goats_never_jump() {
    let g = board(LATE, 0, First);
    assert_eq!(g.captured(), 4);
    assert!(moves(&g).iter().all(|m| matches!(m, Move::Step(..))));
    assert!(!has(&g, "c1xc3") && !has(&g, "c1-c3"));
}

#[test]
fn tiger_captures_along_lines() {
    let mut g = board(
        "T . . . T
         . . . . .
         . . . . .
         G G . . .
         T G . . T",
        17,
        Second,
    );
    for jump in ["a1xa3", "a1xc1", "a1xc3"] {
        assert!(has(&g, jump), "{jump}");
    }
    assert!(!has(&g, "e1xc1"), "nothing to jump over");
    // Capturing is a choice.
    assert!(has(&g, "e1-d1"));
    play(&mut g, "a1xc3");
    assert_eq!(
        (g.captured(), g.reserve(), g.current_player()),
        (1, 17, First)
    );
    assert_eq!(g.goats(), 1 << point("a2") | 1 << point("b1"));
    assert_eq!(g.tigers() >> point("c3") & 1, 1);
    assert_eq!(g.tigers() >> point("a1") & 1, 0);
}

#[test]
fn jumps_that_look_right_but_are_not() {
    // Landing taken by a goat (c1), by a tiger (a3), and a goat two steps away (c3).
    let g = board(
        "T . . . .
         . . . . .
         T . G . .
         G . . . .
         T G G . T",
        16,
        Second,
    );
    for jump in [
        "a1xc1", "a1xa3", "a1xd1", "a1xc3", "a1xd4", "a3xc3", "a1xe5",
    ] {
        assert!(!has(&g, jump), "{jump}");
    }

    // c2 has no diagonals: b1 and d3 are not on one of its lines.
    let g = board(
        "T . . . T
         . . . . .
         . G . G .
         . . T . .
         . G . G T",
        16,
        Second,
    );
    assert!(names(&g).iter().all(|n| !n.starts_with("c2x")));
    assert!(!has(&g, "c2-b3") && !has(&g, "c2-d1"));

    // Goats on the rim and in the corner cannot be jumped off the board, and the
    // end of one row is not next to the start of the following one.
    let g = board(
        "G T . . T
         . . . . .
         . . . . .
         . . . . T
         . . . T G",
        18,
        Second,
    );
    assert!(
        names(&g).iter().all(|n| !n.contains('x')),
        "{:?}",
        names(&g)
    );

    // Tigers do not jump tigers.
    let mut g = board(
        "T T . . .
         . . . . .
         . . . . .
         . . . . .
         . . . T T",
        20,
        First,
    );
    play(&mut g, "c3");
    assert!(!has(&g, "a5xc5") && !has(&g, "e1xc1"));
}

#[test]
fn one_jump_per_turn() {
    // After a1xa3 the same tiger could take a4 too, but the turn is over.
    let mut g = board(
        ". . . T T
         G . . . .
         . . . . .
         G . . . .
         T . . . T",
        18,
        Second,
    );
    play(&mut g, "a1xa3");
    assert_eq!((g.captured(), g.current_player()), (1, First));
    assert!(moves(&g).iter().all(|m| matches!(m, Move::Place(_))));
    play(&mut g, "e3 a3xa5");
    assert_eq!(g.captured(), 2);
}

#[test]
fn fifth_capture_wins() {
    let mut g = board(LATE, 0, Second);
    assert_eq!(g.outcome(), Outcome::Ongoing);
    assert!(has(&g, "a1xc3"));
    play(&mut g, "a1xc3");
    assert_eq!(g.captured(), 5);
    assert_eq!(g.outcome(), Outcome::Win(Second, "captures"));
    assert!(moves(&g).is_empty());
    assert_eq!(
        g.apply(Move::Step(point("a2"), point("a1"))),
        Err(GameError::GameOver)
    );

    // The fourth one does not.
    let mut g = board(LATE, 1, Second);
    play(&mut g, "a1xc3");
    assert_eq!((g.captured(), g.outcome()), (4, Outcome::Ongoing));
}

#[test]
fn trapping_every_tiger_wins() {
    let art = "
        T G G T G
        G G G T G
        G G G G .
        G G G G G
        G T G G G";
    let start = board(art, 0, First);
    assert_eq!(start.trapped_tigers().count_ones(), 3);
    assert_eq!(start.outcome(), Outcome::Ongoing);

    let mut g = start.clone();
    play(&mut g, "e2-e3");
    assert_eq!(g.trapped_tigers(), g.tigers());
    assert_eq!(g.outcome(), Outcome::Win(First, "trapped"));
    assert!(moves(&g).is_empty());

    // Filling the hole from d2 stops every step but leaves one jump, so the game goes on.
    let mut g = start.clone();
    play(&mut g, "d2-e3");
    assert_eq!(names(&g), ["d4xd2"]);
    assert_eq!(g.outcome(), Outcome::Ongoing);

    // Filling it from d3 leaves one step.
    let mut g = start;
    play(&mut g, "d3-e3");
    assert_eq!(names(&g), ["d4-d3"]);
}

#[test]
fn goats_without_a_step_lose() {
    let art = "
        G G G G G
        G G G G G
        G G G G G
        T T G G G
        . T G T G";
    let g = board(art, 0, First);
    assert_eq!(g.outcome(), Outcome::Win(Second, "blocked"));
    assert!(moves(&g).is_empty());
    // With a goat still in hand the same board is no problem.
    let g = board(&art.replacen('G', ".", 1), 1, First);
    assert_eq!(g.outcome(), Outcome::Ongoing);
    // With tigers to move the goats are not asked for a step.
    let g = board(art, 0, Second);
    assert_eq!(g.outcome(), Outcome::Ongoing);
}

#[test]
fn third_occurrence_is_a_draw() {
    let mut g = board(LATE, 0, First);
    assert!(!g.is_repeated());
    play(&mut g, "c1-c2 a1-b1 c2-c1");
    assert!(!g.is_repeated());
    play(&mut g, "b1-a1");
    assert!(g.is_repeated());
    assert_eq!(g.outcome(), Outcome::Ongoing, "twice is not enough");
    play(&mut g, "c1-c2 a1-b1 c2-c1");
    assert_eq!(g.outcome(), Outcome::Ongoing);
    let copy = BaghChal::deserialize(&g.serialize()).unwrap();
    for mut g in [g, copy] {
        play(&mut g, "b1-a1");
        assert_eq!(g.outcome(), Outcome::Draw("repetition"));
        assert!(moves(&g).is_empty());
    }
}

#[test]
fn quiet_limit_is_a_draw() {
    // Wander without captures and without entering any position a third time.
    let mut found = false;
    for seed in 0..200u64 {
        let mut g = board(LATE, 0, First);
        for step in 0u64.. {
            let list: Vec<Move> = moves(&g)
                .into_iter()
                .filter(|m| matches!(m, Move::Step(..)))
                .filter(|m| {
                    let mut next = g.clone();
                    next.make(*m);
                    !matches!(
                        next.outcome(),
                        Outcome::Win(..) | Outcome::Draw("repetition")
                    )
                })
                .collect();
            if list.is_empty() {
                break;
            }
            assert!(step < u64::from(QUIET_LIMIT));
            g.make(list[mix(seed << 32 | step) as usize % list.len()]);
            if step + 1 == u64::from(QUIET_LIMIT) {
                assert_eq!(g.outcome(), Outcome::Draw("quiet"));
                assert_eq!(BaghChal::deserialize(&g.serialize()).unwrap(), g);
                found = true;
            } else {
                assert_eq!(g.outcome(), Outcome::Ongoing);
            }
        }
    }
    assert!(found);
}

fn perft(g: &mut BaghChal, depth: u32) -> u64 {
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

#[test]
fn perft_matches_the_naive_generator() {
    let late = |side| board(LATE, 0, side);
    for (label, mut g, depth) in [
        ("start", new(), 5),
        ("late, goats to move", late(First), 6),
        ("late, tigers to move", late(Second), 6),
    ] {
        for d in 1..=depth {
            let n = perft(&mut g, d);
            println!("{label}: perft({d}) = {n}");
            assert_eq!(n, Naive::of(&g).perft(d), "{label} at depth {d}");
        }
    }
}

#[test]
fn perft_reference_numbers() {
    let mut g = new();
    let counts: Vec<u64> = (1..=5).map(|d| perft(&mut g, d)).collect();
    assert_eq!(counts, [21, 252, 5052, 68204, 1304788]);
}

#[test]
fn playouts_agree_with_the_naive_rules() {
    let mut endings = std::collections::BTreeMap::new();
    for seed in 0..600u64 {
        let mut g = new();
        let mut naive = Naive::of(&g);
        let mut log = vec![];
        for step in 0u64.. {
            let list = moves(&g);
            assert_eq!(naive.outcome(), g.outcome());
            assert_eq!(naive.moves(), names(&g));
            if g.outcome() != Outcome::Ongoing {
                assert!(list.is_empty());
                break;
            }
            assert!(!list.is_empty(), "an ongoing game must have a move");
            // Most tigers here are polite, otherwise few games reach the last phase.
            let calm: Vec<Move> = list
                .iter()
                .copied()
                .filter(|m| !matches!(m, Move::Jump(..)))
                .collect();
            let pool = if seed % 4 != 0 && !calm.is_empty() {
                &calm
            } else {
                &list
            };
            let m = pool[mix(seed << 32 | step) as usize % pool.len()];
            assert_eq!(BaghChal::decode_move(BaghChal::encode_move(m)), Some(m));
            let before = g.clone();
            let undo = g.make(m);
            let after = g.serialize();
            g.unmake(undo);
            assert_eq!(g, before);
            g.apply(m).unwrap();
            assert_eq!(g.serialize(), after);
            let copy = BaghChal::deserialize(&after).unwrap();
            assert_eq!(copy.serialize(), after);
            assert_eq!((copy.outcome(), moves(&copy)), (g.outcome(), moves(&g)));
            assert_eq!(
                u32::from(g.captured() + g.reserve()) + g.goats().count_ones(),
                u32::from(GOATS)
            );
            naive = naive.after(&BaghChal::notation(m));
            log.push(m);
        }
        let mut replay = new();
        for m in log {
            replay.apply(m).unwrap();
        }
        assert_eq!(replay, g);
        assert_eq!(replay.state_hash(), g.state_hash());
        *endings.entry(format!("{:?}", g.outcome())).or_insert(0) += 1;
    }
    println!("{endings:?}");
}

#[test]
fn move_codes() {
    // Every code either decodes to a move that encodes back, or is refused.
    let mut valid = 0;
    for code in 0..1u32 << 14 {
        if let Some(m) = BaghChal::decode_move(code) {
            assert_eq!(BaghChal::encode_move(m), code);
            valid += 1;
        }
    }
    assert_eq!(valid, 25 + 112 + 80);
    for code in [25, 31, 1 << 5, 3 << 10, u32::MAX] {
        assert_eq!(BaghChal::decode_move(code), None);
    }
    let b1_to_a2 = 1 << 10 | u32::from(point("b1")) << 5 | u32::from(point("a2"));
    assert_eq!(BaghChal::decode_move(b1_to_a2), None);
}

#[test]
fn key_covers_board_reserve_and_side() {
    let g = |art: &str, reserve, side| board(art, reserve, side).position_key();
    let base = g(LATE, 0, First);
    assert_eq!(base, g(LATE, 0, First));
    assert_ne!(base, g(LATE, 0, Second));
    assert_ne!(base, g(LATE, 1, First));
    // The same shape with one tiger and one goat swapped.
    let swapped = LATE.replacen("T G", "G T", 1);
    assert_ne!(base, g(&swapped, 0, First));
}

#[test]
fn impossible_positions_are_rejected() {
    let make = BaghChal::from_position;
    assert!(make(&[0, 4, 20, 24], &[], 20, First).is_ok());
    assert!(make(&[0, 4, 20], &[], 20, First).is_err(), "three tigers");
    assert!(make(&[0, 4, 20, 20], &[], 20, First).is_err(), "repeated");
    assert!(make(&[0, 4, 20, 25], &[], 20, First).is_err(), "off board");
    assert!(make(&[0, 4, 20, 24], &[4], 19, First).is_err(), "overlap");
    assert!(make(&[0, 4, 20, 24], &[1], 20, First).is_err(), "21 goats");
    assert!(make(&[0, 4, 20, 24], &[1], 14, First).is_ok(), "5 captured");
    assert!(
        make(&[0, 4, 20, 24], &[1], 13, First).is_err(),
        "6 captured"
    );
}

#[test]
fn malformed_states_are_rejected() {
    let mut late = board(LATE, 0, First);
    play(&mut late, "a3-b3");
    for good in [new().serialize(), late.serialize()] {
        assert!(BaghChal::deserialize(&good).is_ok());
        for len in 0..good.len() {
            assert!(BaghChal::deserialize(&good[..len]).is_err(), "length {len}");
        }
        for extra in 1..=16 {
            let long = [good.clone(), vec![0; extra]].concat();
            assert!(BaghChal::deserialize(&long).is_err());
        }
        for i in 0..good.len() {
            for value in 0..=255 {
                let mut bad = good.clone();
                bad[i] = value;
                // Whatever is accepted must be canonical and safe to use.
                if let Ok(g) = BaghChal::deserialize(&bad) {
                    assert_eq!(g.serialize(), bad);
                    let _ = (g.outcome(), moves(&g));
                }
            }
        }
    }
    for seed in 0..20_000u64 {
        let len = mix(seed) as usize % 40;
        let noise: Vec<u8> = (0..len as u64)
            .map(|i| mix(seed << 8 | i) as u8 % if seed % 2 == 0 { 3 } else { 255 })
            .collect();
        assert!(BaghChal::deserialize(&noise).is_err());
    }
}

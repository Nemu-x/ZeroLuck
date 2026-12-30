//! What the engine tells the search must agree with the rules.

mod common;

use ai_core::{Evaluate, MAX_DEPTH, PROVEN};
use common::{moves, mv, position, random_positions};
use game_core::Player::{First, Second};
use game_core::{Game, Outcome};
use raumschach::board::CELLS;
use raumschach::{Kind, Move, QUIET_LIMIT, Raumschach};
use std::collections::HashSet;

#[test]
fn noisy_moves_are_found_without_listing_all() {
    let mut seen = 0;
    random_positions(60, |g| {
        let mut fast = vec![];
        g.noisy_moves(&mut fast);
        let all: Vec<Move> = moves(g).into_iter().filter(|m| g.is_noisy(*m)).collect();
        for m in &all {
            let queens = m.promotion == Some(Kind::Queen);
            assert!(g.piece_at(m.to).is_some() || queens);
        }
        seen += all.len();
        assert_eq!(fast, all);
    });
    assert!(seen > 5_000, "{seen}");
}

#[test]
fn only_captures_that_pay_are_noisy() {
    let noisy = |white: &str, black: &str, name: &str| {
        let g = position(&format!("KAa1 {white}"), black, First);
        g.is_noisy(mv(&g, name))
    };
    // A guarded pawn is worth a pawn, not a rook.
    assert!(!noisy("RAc3", "KEe5 PCc3 PDc4", "Ac3-Cc3"));
    assert!(noisy("RAc3", "KEe5 PCc3", "Ac3-Cc3"));
    assert!(noisy("PBc2", "KEe5 PCc3 PDc4", "Bc2-Cc3"));
    // The rook behind the first one takes part as well.
    assert!(!noisy("RBc3", "KEe5 PCc3 RCc5", "Bc3-Cc3"));
    assert!(noisy("RBc3 RAc3", "KEe5 PCc3 RCc5", "Bc3-Cc3"));
    // A king guards a piece only if nobody else attacks it.
    assert!(!noisy("QAc3", "KDd4 RCc3", "Ac3-Cc3"));
    assert!(noisy("QAc3 UBb2", "KDd4 RCc3", "Ac3-Cc3"));
    assert!(noisy("PEd4", "KEe1 NCa1", "Ed4-Ed5=Q"));
    assert!(!noisy("PEd4", "KEe1 NCa1", "Ed4-Ed5=N"));
}

#[test]
fn a_pass_changes_the_turn_and_nothing_else() {
    let mut passes = 0;
    random_positions(20, |g| {
        let before = g.clone();
        if g.outcome() != Outcome::Ongoing {
            return;
        }
        if let Some(undo) = g.pass() {
            assert!(before.checkers() == 0);
            assert_eq!(g.cells(), before.cells());
            assert_ne!(g.current_player(), before.current_player());
            assert_ne!(g.position_key(), before.position_key());
            g.unmake(undo);
            passes += 1;
        }
        assert_eq!(*g, before);
    });
    assert!(passes > 1_000);
    // In check, or with too little left to be sure that a move is worth having.
    assert!(
        position("KAa1 RCc3 NDa1", "KEe5 RAa5", First)
            .pass()
            .is_none()
    );
    assert!(position("KAa1 PCc3 PCc4", "KEe5", First).pass().is_none());
}

#[test]
fn both_sides_are_judged_alike() {
    random_positions(40, |g| {
        assert!(g.evaluate().abs() < PROVEN / 10);
        assert!(g.evaluate_simple().abs() < PROVEN / 10);
        // Turn the cube and swap the colours, or mirror the files.
        let men = |turn: &dyn Fn(u8) -> u8, swap: bool| -> Vec<_> {
            (0..CELLS as u8)
                .filter_map(|c| g.piece_at(c).map(|(p, k)| (turn(c), p, k)))
                .map(|(c, p, k)| (c, if swap { p.other() } else { p }, k))
                .collect()
        };
        let side = g.current_player();
        let turned = Raumschach::from_position(&men(&|c| 124 - c, true), side.other()).unwrap();
        let mirrored =
            Raumschach::from_position(&men(&|c| c / 5 * 5 + 4 - c % 5, false), side).unwrap();
        if g.quiet() < QUIET_LIMIT - MAX_DEPTH {
            assert_eq!(turned.evaluate(), g.evaluate());
            assert_eq!(mirrored.evaluate(), g.evaluate());
        }
        assert_eq!(turned.evaluate_simple(), g.evaluate_simple());
    });
}

#[test]
fn the_counter_enters_the_search_key_only_near_the_limit() {
    let g = position("KAa1 RCc3 PBb2", "KEe5 NCd3", Second);
    let late = |quiet: u8| {
        let mut bytes = g.serialize();
        bytes.truncate(3 + CELLS);
        bytes[2] = quiet;
        bytes.extend((0..u64::from(quiet)).flat_map(|k| k.to_le_bytes()));
        bytes.extend(g.position_key().to_le_bytes());
        Raumschach::deserialize(&bytes).unwrap()
    };
    let switch = QUIET_LIMIT - MAX_DEPTH;
    assert_eq!(late(switch - 1).search_key(), g.position_key());
    let keys: HashSet<u64> = (switch..QUIET_LIMIT)
        .map(|q| late(q).search_key())
        .collect();
    assert_eq!(keys.len(), usize::from(MAX_DEPTH));
    // An open game fades to the draw it is about to become.
    let near = late(QUIET_LIMIT - 1).evaluate().abs();
    assert!(near <= late(switch).evaluate().abs() / 30);
}

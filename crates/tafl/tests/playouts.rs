//! Properties that must hold in every game, checked on random ones.

mod common;

use common::{draw, moves, mv};
use game_core::{Game, GameError, Outcome, mix};
use std::collections::{HashMap, HashSet};
use tafl::board::SQUARES;
use tafl::{Move, Tafl};

#[test]
fn playouts_keep_every_invariant() {
    let mut endings = HashMap::new();
    for seed in 0..300u64 {
        let mut g = Tafl::new(());
        let mut log = vec![];
        for step in 0u64.. {
            let list = moves(&g);
            if g.outcome() != Outcome::Ongoing {
                assert!(list.is_empty());
                break;
            }
            assert!(!list.is_empty(), "an ongoing game must have a move");
            let m = list[mix(seed << 32 | step) as usize % list.len()];
            assert_eq!(Tafl::decode_move(Tafl::encode_move(m)), Some(m));
            let before = g.clone();
            let undo = g.make(m);
            let after = g.serialize();
            g.unmake(undo);
            assert_eq!(g, before);
            g.apply(m).unwrap();
            assert_eq!(g.serialize(), after);
            // Reading back recomputes key, repetitions and outcome from scratch.
            let copy = Tafl::deserialize(&after).unwrap();
            assert_eq!(copy.serialize(), after);
            assert_eq!(copy.outcome(), g.outcome());
            assert_eq!(copy.is_repeated(), g.is_repeated());
            assert_eq!(copy.position_key(), g.position_key());
            assert_eq!(moves(&copy), moves(&g));
            log.push(m);
        }
        let mut replay = Tafl::new(());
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
fn the_key_tells_apart_side_king_and_men() {
    use game_core::Player::{First, Second};
    let key = |a: &[u8], d: &[u8], k, side| {
        let g = Tafl::from_position(a, d, k, side).unwrap();
        g.position_key()
    };
    let keys = [
        key(&[13], &[25], 40, First),
        key(&[13], &[25], 40, Second),
        key(&[25], &[13], 40, First),
        key(&[13], &[40], 25, First),
        key(&[13], &[25], 41, First),
        key(&[13, 14], &[25], 40, First),
    ];
    assert_eq!(keys.iter().collect::<HashSet<_>>().len(), keys.len());
}

#[test]
fn codes_are_compact_unique_and_checked() {
    let mut codes = HashSet::new();
    for from in 0..SQUARES as u8 {
        for to in 0..SQUARES as u8 {
            if from != to && (from / 11 == to / 11 || from % 11 == to % 11) {
                let m = Move { from, to };
                let code = Tafl::encode_move(m);
                assert_eq!(Tafl::decode_move(code), Some(m));
                assert!(codes.insert(code));
            }
        }
    }
    assert_eq!(codes.len(), 2420);
    assert_eq!(codes.iter().max(), Some(&2419));
    assert_eq!(Tafl::decode_move(2420), None);
    assert_eq!(Tafl::decode_move(u32::MAX), None);
    // Zero, which a search may use for "no move", starts on a corner.
    assert_eq!(Tafl::notation(Tafl::decode_move(0).unwrap()), "a1-b1");
    assert_eq!(Tafl::notation(mv("k4-k11")), "k4-k11");
}

#[test]
fn malformed_states_are_rejected() {
    let mut g = Tafl::new(());
    for m in ["d11-c11", "f8-g8", "c11-d11"] {
        g.apply(mv(m)).unwrap();
    }
    let good = g.serialize();
    assert_eq!(good.len(), 37 + 4 * 8);
    for len in 0..good.len() {
        assert_eq!(
            Tafl::deserialize(&good[..len]).err(),
            Some(GameError::InvalidData),
            "length {len}"
        );
    }
    for i in 0..good.len() {
        for flip in 1..=255u8 {
            let mut bad = good.clone();
            bad[i] ^= flip;
            if let Ok(copy) = Tafl::deserialize(&bad) {
                // Only an earlier key can differ without being noticed.
                assert!((37..37 + 3 * 8).contains(&i), "byte {i}\n{}", draw(&copy));
                assert_eq!(copy.serialize(), bad);
            }
        }
    }
    for seed in 0..20_000u64 {
        let len = mix(seed) as usize % 80;
        let mut noise: Vec<u8> = (0..len as u64).map(|i| mix(seed << 8 | i) as u8).collect();
        if let Some(first) = noise.first_mut() {
            *first = 1;
        }
        assert!(Tafl::deserialize(&noise).is_err());
    }
}

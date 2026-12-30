mod common;

use common::*;
use game_core::{Game, GameError, Outcome, Player, mix};
use hex::{Config, Hex, MAX_SIZE, MIN_SIZE, Move, SIZES};

fn flood_winner(g: &Hex) -> Option<Player> {
    let joined = |p| joined(g.size(), |x, y| g.stone(x, y), p);
    match (joined(Player::First), joined(Player::Second)) {
        (true, true) => panic!("two winners"),
        (true, _) => Some(Player::First),
        (_, true) => Some(Player::Second),
        _ => None,
    }
}
fn winner(g: &Hex) -> Option<Player> {
    match g.outcome() {
        Outcome::Win(p, "connected") => Some(p),
        Outcome::Ongoing => None,
        other => panic!("{other:?}"),
    }
}

#[test]
fn random_games_keep_every_invariant() {
    let mut wins = [0; 2];
    for size in SIZES {
        for seed in 0..150u64 {
            let start = game(size, seed % 2 == 0);
            let (mut g, mut log) = (start.clone(), vec![]);
            for step in 0u64.. {
                let list = moves(&g);
                assert_eq!(winner(&g), flood_winner(&g));
                if winner(&g).is_some() {
                    assert!(list.is_empty());
                    break;
                }
                let mut m = list[mix(seed << 32 | step) as usize % list.len()];
                if g.can_swap() && seed % 4 == 0 {
                    m = Move::Swap;
                }
                assert_eq!(Hex::decode_move(Hex::encode_move(m)), Some(m));
                let (before, bytes, key) = (g.clone(), g.serialize(), g.position_key());
                let undo = g.make(m);
                let after = g.serialize();
                assert_ne!(g.position_key(), key);
                assert_eq!(g.current_player(), before.current_player().other());
                g.unmake(undo);
                assert_eq!((&g, g.serialize(), g.position_key()), (&before, bytes, key));
                assert_eq!((g.outcome(), moves(&g)), (before.outcome(), list));
                g.apply(m).unwrap();
                assert_eq!(g.serialize(), after);
                let copy = Hex::deserialize(&after).unwrap();
                assert_eq!((&copy, copy.serialize()), (&g, after));
                assert_eq!(copy.position_key(), g.position_key());
                assert_eq!((copy.outcome(), moves(&copy)), (g.outcome(), moves(&g)));
                assert_eq!(copy.current_player(), g.current_player());
                log.push(m);
            }
            wins[winner(&g).unwrap().index()] += 1;
            let mut replay = start;
            log.iter().for_each(|m| replay.apply(*m).unwrap());
            assert_eq!(replay.state_hash(), g.state_hash());
            assert_eq!(replay.apply(log[0]), Err(GameError::GameOver));
        }
    }
    println!("first/second: {wins:?} of 600");
}

#[test]
fn undoing_a_whole_game_restores_every_step() {
    for size in SIZES {
        let (mut g, mut trail) = (game(size, true), vec![]);
        for step in 0.. {
            if g.outcome() != Outcome::Ongoing {
                break;
            }
            let m = if g.can_swap() {
                Move::Swap
            } else {
                random_move(&g, step)
            };
            trail.push((g.clone(), g.make(m)));
        }
        while let Some((before, undo)) = trail.pop() {
            g.unmake(undo);
            assert_eq!((&g, g.outcome()), (&before, before.outcome()));
            // The connection structure still works after the undo.
            let mut again = g.clone();
            again.apply(random_move(&g, 99)).unwrap();
            assert_eq!(winner(&again), flood_winner(&again));
        }
        assert_eq!(g, game(size, true));
    }
}

/// Fills the whole board in random order, past the end of the game.
#[test]
fn a_full_board_has_exactly_one_winner() {
    for size in SIZES {
        for seed in 0..1000u64 {
            let n = usize::from(size) * usize::from(size);
            let mut order: Vec<usize> = (0..n).collect();
            order.sort_by_key(|i| mix(seed << 16 | *i as u64));
            let mut owner = vec![None; n];
            let mut g = game(size, false);
            for (turn, cell) in order.iter().enumerate() {
                let p = [Player::First, Player::Second][turn % 2];
                owner[*cell] = Some(p);
                if g.outcome() == Outcome::Ongoing {
                    let (col, row) = (*cell as u8 % size, *cell as u8 / size);
                    g.apply(Move::Place { col, row }).unwrap();
                }
            }
            let at = |x: u8, y: u8| owner[usize::from(y) * usize::from(size) + usize::from(x)];
            let first = joined(size, at, Player::First);
            assert_ne!(first, joined(size, at, Player::Second));
            assert_eq!(
                winner(&g),
                Some([Player::Second, Player::First][usize::from(first)])
            );
        }
    }
}

#[test]
fn sides_and_neighbours() {
    let mut g = game(3, false);
    play(&mut g, "b1 a1 b2 a2 b3");
    assert_eq!(g.outcome(), Outcome::Win(Player::First, "connected"));
    assert_eq!(g.winning_path(), [1, 17, 33]);
    assert_eq!(g.board_view(), [3, 0, 0, 2, 5, 0, 2, 5, 0, 0, 5, 0]);
}

#[test]
fn up_right_is_a_neighbour_and_up_left_is_not() {
    let mut g = game(3, false);
    play(&mut g, "c1 a1 b2 b1 a3");
    assert_eq!(g.outcome(), Outcome::Win(Player::First, "connected"));
    let mut g = game(3, false);
    play(&mut g, "a1 b1 b2 c1 c3");
    assert_eq!(g.outcome(), Outcome::Ongoing);
}

#[test]
fn swap_mirrors_the_stone_and_keeps_the_sides() {
    let mut g = game(11, true);
    assert!(!moves(&g).contains(&Move::Swap));
    assert_eq!(g.apply(Move::Swap), Err(GameError::IllegalMove));
    play(&mut g, "b7");
    assert_eq!(moves(&g).last(), Some(&Move::Swap));
    assert_eq!(moves(&g).len(), 121);
    play(&mut g, "swap");
    assert_eq!(g.stone(1, 6), None);
    assert_eq!(g.stone(6, 1), Some(Player::Second));
    assert_eq!((g.stones(Player::First), g.stones(Player::Second)), (0, 1));
    assert_eq!(g.current_player(), Player::First);
    assert!(g.swapped() && !g.can_swap());
    assert_eq!(g.apply(Move::Swap), Err(GameError::IllegalMove));
    play(&mut g, "b7");
    assert_eq!(g.current_player(), Player::Second);
    assert_eq!(g.apply(Move::Swap), Err(GameError::IllegalMove));
}

#[test]
fn after_a_swap_each_player_still_connects_the_same_sides() {
    let mut g = game(3, true);
    play(&mut g, "b1 swap b1 b2 a3 c2");
    assert_eq!(g.outcome(), Outcome::Win(Player::Second, "connected"));
    let mut g = game(3, true);
    play(&mut g, "a3 swap b1 a1 b2 a2 b3");
    assert_eq!(g.outcome(), Outcome::Win(Player::First, "connected"));
}

#[test]
fn swap_needs_the_pie_rule_and_the_second_turn() {
    let mut g = game(7, false);
    play(&mut g, "d4");
    assert_eq!(g.apply(Move::Swap), Err(GameError::IllegalMove));
    let mut g = game(7, true);
    play(&mut g, "d4 d5");
    assert_eq!(g.apply(Move::Swap), Err(GameError::IllegalMove));
    play(&mut g, "a1");
    assert_eq!(g.apply(Move::Swap), Err(GameError::IllegalMove));
}

/// A swapped game and a plain one can show the same stones with different sides to move.
#[test]
fn swap_changes_the_key_and_the_bytes() {
    let mut swapped = game(7, true);
    play(&mut swapped, "a1 swap b2");
    let mut plain = game(7, true);
    play(&mut plain, "b2 a1");
    assert_eq!(swapped.current_player(), Player::Second);
    assert_eq!(plain.current_player(), Player::First);
    assert_ne!(swapped.position_key(), plain.position_key());
    assert_ne!(swapped.state_hash(), plain.state_hash());
}

#[test]
fn codes_and_notation() {
    for code in 0..2000 {
        if let Some(m) = Hex::decode_move(code) {
            assert_eq!(Hex::encode_move(m), code);
        }
    }
    assert_eq!((0..2000).filter_map(Hex::decode_move).count(), 170);
    assert_eq!(Hex::decode_move(u32::MAX), None);
    assert_eq!(Hex::notation(at("k11")), "k11");
    assert_eq!(Hex::notation(Move::Swap), "swap");
    // A cell of a larger board is not legal on a smaller one.
    let mut g = game(7, false);
    assert_eq!(g.apply(at("h1")), Err(GameError::IllegalMove));
    assert_eq!(g.apply(at("a8")), Err(GameError::IllegalMove));
}

#[test]
fn configurations() {
    assert_eq!(
        (Config::default().size(), Config::default().pie()),
        (11, true)
    );
    for size in 0..=255 {
        let ok = (MIN_SIZE..=MAX_SIZE).contains(&size);
        assert_eq!(Config::new(size, true).is_some(), ok);
    }
}

fn accepted(size: u8, text: &str, pie: bool, swapped: bool) -> bool {
    let cells: Vec<_> = text
        .chars()
        .filter(|c| *c != ' ')
        .map(|c| match c {
            'X' => Some(Player::First),
            'O' => Some(Player::Second),
            _ => None,
        })
        .collect();
    let config = Config::new(size, pie).unwrap();
    Hex::from_position(config, &cells, swapped).is_ok()
}

#[test]
fn impossible_positions_are_rejected() {
    let ok = |text, pie, swapped| accepted(3, text, pie, swapped);
    assert!(ok("... ... ...", true, false));
    assert!(!ok("... ... ...", true, true), "a swap leaves a stone");
    assert!(ok("..X ... ...", true, false));
    assert!(
        !ok("..X ... ...", true, true),
        "the swapped stone is the second player's"
    );
    assert!(
        !ok("..O ... ...", true, false),
        "the second player never starts"
    );
    assert!(ok("..O ... ...", true, true));
    assert!(
        !ok("..O ... ...", false, true),
        "no swap without the pie rule"
    );
    assert!(ok("X.O ... ...", true, true));
    assert!(!ok("XXO ... ...", true, true));
    assert!(ok("XXO ... ...", true, false));
    assert!(!ok("XXX ... ...", true, false), "too many stones");
    assert!(!ok("X.. ... ..", true, false), "wrong length");
    // First has won, so Second cannot have moved since.
    assert!(ok("XOO X.. X..", false, false));
    assert!(!ok("XOO X.. X.O", false, false));
    // Two complete chains: the game was over before the last stone.
    let twice = "XXOO. XXOO. XXOO. XXOO. XXO..";
    assert!(!accepted(5, twice, false, false));
    let once = ".XOOX XXOO. XXOO. XXOO. XXO..";
    assert!(accepted(5, once, false, false));
}

#[test]
fn malformed_bytes_are_rejected() {
    for (size, stones) in [(3, 2), (7, 0), (7, 9), (11, 30), (13, 40)] {
        let good = random_position(size, stones, 5).unwrap().serialize();
        assert!(Hex::deserialize(&good).is_ok());
        for len in 0..good.len() {
            assert!(Hex::deserialize(&good[..len]).is_err(), "length {len}");
        }
        let mut long = good.clone();
        long.push(0);
        assert!(Hex::deserialize(&long).is_err());
        for i in 0..good.len() {
            for value in 0..=255 {
                let mut bad = good.clone();
                bad[i] = value;
                if let Ok(g) = Hex::deserialize(&bad) {
                    assert_eq!(g.serialize(), bad);
                }
            }
        }
    }
    for seed in 0..20_000u64 {
        let len = mix(seed) as usize % 60;
        let mut data: Vec<u8> = (0..len).map(|i| mix(seed << 8 | i as u64) as u8).collect();
        if len > 4 && seed % 2 == 0 {
            data[..4].copy_from_slice(&[1, 3 + (seed % 11) as u8, 1, 0]);
        }
        if let Ok(g) = Hex::deserialize(&data) {
            assert_eq!(g.serialize(), data);
        }
    }
}

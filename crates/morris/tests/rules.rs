use ai_core::{Limits, MATE, Table, search};
use game_core::{Game, GameError, Outcome, Player, mix};
use morris::{ADJACENT, Config, MILLS, Morris, Move};

fn moves(g: &Morris) -> Vec<Move> {
    let mut v = vec![];
    g.legal_moves(&mut v);
    v
}
fn at(white: &[u8], black: &[u8], reserve: [u8; 2], side: Player) -> Morris {
    Morris::from_position(Config::default(), [white, black], reserve, side).unwrap()
}
fn play(g: &mut Morris, list: &[Move]) {
    for m in list {
        g.apply(*m).unwrap_or_else(|e| panic!("{m:?}: {e:?}"));
    }
}
use Move::*;
use Player::*;

#[test]
fn topology() {
    assert_eq!(ADJACENT.iter().map(|a| a.count_ones()).sum::<u32>(), 64);
    for (p, near) in ADJACENT.iter().enumerate() {
        assert_eq!(
            MILLS.iter().filter(|m| *m & (1 << p) != 0).count(),
            2,
            "point {p}"
        );
        for (q, back) in ADJACENT.iter().enumerate() {
            assert_eq!(near >> q & 1, back >> p & 1);
        }
    }
}

#[test]
fn perft_before_any_mill() {
    fn perft(g: &mut Morris, d: u32) -> u64 {
        if d == 0 {
            return 1;
        }
        let mut n = 0;
        for m in moves(g) {
            let u = g.make(m);
            n += perft(g, d - 1);
            g.unmake(u);
        }
        n
    }
    assert_eq!(
        perft(&mut Morris::new(Config::default()), 4),
        24 * 23 * 22 * 21
    );
}

#[test]
fn mill_while_placing_forces_a_capture() {
    let mut g = Morris::new(Config::default());
    play(&mut g, &[Place(0), Place(8), Place(1), Place(9), Place(2)]);
    assert!(g.capturing());
    assert_eq!(g.current_player(), First);
    assert_eq!(moves(&g), [Capture(8), Capture(9)]);
    assert_eq!(g.apply(Place(5)), Err(GameError::IllegalMove));
    play(&mut g, &[Capture(8)]);
    assert_eq!((g.current_player(), g.reserve(Second)), (Second, 7));
}

#[test]
fn milled_pieces_are_protected_unless_all_are_milled() {
    let mut g = at(&[0, 1, 11], &[16, 17, 18, 13], [1, 0], First);
    play(&mut g, &[Place(2)]);
    assert_eq!(moves(&g), [Capture(13)]);
    let mut g = at(&[0, 1, 11], &[16, 17, 18], [1, 0], First);
    play(&mut g, &[Place(2)]);
    assert_eq!(moves(&g), [Capture(16), Capture(17), Capture(18)]);
}

#[test]
fn double_mill_gives_one_capture() {
    // Point 1 closes both 0-1-2 and 1-9-17.
    let mut g = at(&[0, 2, 9, 17], &[4, 5, 12, 14], [1, 0], First);
    play(&mut g, &[Place(1), Capture(4)]);
    assert_eq!(g.current_player(), Second);
}

#[test]
fn reopened_mill_captures_again() {
    let mut g = at(&[0, 1, 2, 20], &[4, 12, 14, 22, 16], [0, 0], First);
    play(&mut g, &[Slide(2, 3), Slide(12, 13), Slide(3, 2)]);
    assert!(g.capturing());
}

#[test]
fn flying_needs_three_pieces_and_an_empty_reserve() {
    let g = at(&[0, 4, 9], &[1, 7, 12, 14], [0, 0], First);
    assert!(moves(&g).contains(&Slide(0, 23)));
    let g = at(&[0, 4, 9], &[1, 7, 12, 14], [1, 0], First);
    assert!(moves(&g).iter().all(|m| matches!(m, Place(_))));
    let grounded = Config { flying: false };
    let g = Morris::from_position(grounded, [&[0, 4, 9], &[1, 7, 12, 14]], [0; 2], First).unwrap();
    assert!(!moves(&g).contains(&Slide(0, 23)));
}

#[test]
fn losing_by_pieces_and_by_block() {
    let mut g = at(&[0, 1, 3], &[8, 12, 14], [0, 0], First);
    play(&mut g, &[Slide(3, 2), Capture(8)]);
    assert_eq!(g.outcome(), Outcome::Win(First, "pieces"));
    assert!(moves(&g).is_empty());
    assert_eq!(g.apply(Slide(12, 13)), Err(GameError::GameOver));
    // Second owns three corners and one side point of the outer ring, all shut in.
    let g = at(&[1, 3, 5, 15], &[0, 2, 4, 6, 7], [0, 0], Second);
    assert_eq!(g.outcome(), Outcome::Win(First, "blocked"));
}

#[test]
fn third_repetition_is_a_draw() {
    let mut g = at(&[0, 4, 9, 20], &[2, 6, 13, 22], [0, 0], First);
    let cycle = [Slide(0, 1), Slide(2, 3), Slide(1, 0), Slide(3, 2)];
    play(&mut g, &cycle);
    assert_eq!(g.outcome(), Outcome::Ongoing);
    assert!(g.is_repeated());
    play(&mut g, &cycle);
    assert_eq!(g.outcome(), Outcome::Draw("repetition"));
}

#[test]
fn playouts_keep_every_invariant() {
    let mut endings = [0; 3];
    for seed in 0..400u64 {
        let mut g = Morris::new(Config {
            flying: seed % 2 == 0,
        });
        let mut log = vec![];
        for step in 0u64.. {
            let list = moves(&g);
            if g.outcome() != Outcome::Ongoing {
                assert!(list.is_empty());
                break;
            }
            assert!(!list.is_empty(), "an ongoing game must have a move");
            let m = list[mix(seed << 32 | step) as usize % list.len()];
            assert_eq!(Morris::decode_move(Morris::encode_move(m)), Some(m));
            let before = g.clone();
            let undo = g.make(m);
            let after = g.serialize();
            g.unmake(undo);
            assert_eq!(g, before);
            g.apply(m).unwrap();
            assert_eq!(g.serialize(), after);
            let copy = Morris::deserialize(&after).unwrap();
            assert_eq!(copy.serialize(), after);
            assert_eq!((copy.outcome(), moves(&copy)), (g.outcome(), moves(&g)));
            log.push(m);
        }
        let mut replay = Morris::new(Config {
            flying: seed % 2 == 0,
        });
        play(&mut replay, &log);
        assert_eq!(replay.state_hash(), g.state_hash());
        match g.outcome() {
            Outcome::Win(p, _) => endings[p.index()] += 1,
            _ => endings[2] += 1,
        }
    }
    println!("first/second/draw: {endings:?}");
}

#[test]
fn malformed_states_are_rejected() {
    let good = Morris::new(Config::default()).serialize();
    for len in 0..good.len() {
        assert!(Morris::deserialize(&good[..len]).is_err(), "length {len}");
    }
    for i in 0..good.len() {
        for bit in 0..8 {
            let mut bad = good.clone();
            bad[i] ^= 1 << bit;
            if let Ok(g) = Morris::deserialize(&bad) {
                assert_eq!(g.serialize(), bad);
            }
        }
    }
}

fn best(g: &Morris, depth: u8, table: &mut Table) -> ai_core::Report<Move> {
    search(
        g,
        Limits {
            max_depth: depth,
            max_nodes: 200_000,
        },
        table,
        &mut || false,
    )
}

#[test]
fn ai_finds_a_forced_win_and_blocks_a_mill() {
    let win = at(&[0, 1, 3], &[8, 12, 14], [0, 0], First);
    let r = best(&win, 4, &mut Table::new(16));
    assert_eq!(r.best, Some(Slide(3, 2)));
    assert!(r.score > MATE - 100);
    let threat = at(&[0, 1], &[12], [7, 8], Second);
    assert_eq!(best(&threat, 4, &mut Table::new(16)).best, Some(Place(2)));
}

#[test]
fn ai_is_deterministic_and_deeper_search_is_not_weaker() {
    let mut points = 0;
    for deep_side in [First, Second] {
        for opening in 0..6u8 {
            let mut g = Morris::new(Config::default());
            play(&mut g, &[Place(opening), Place(23 - opening)]);
            let mut tables = [Table::new(16), Table::new(16)];
            while g.outcome() == Outcome::Ongoing {
                let side = g.current_player();
                let depth = if side == deep_side { 5 } else { 1 };
                let r = best(&g, depth, &mut tables[side.index()]);
                g.apply(r.best.unwrap()).unwrap();
            }
            points += match g.outcome() {
                Outcome::Win(p, _) if p == deep_side => 2,
                Outcome::Draw(_) => 1,
                _ => 0,
            };
        }
    }
    println!("depth 5 vs depth 1: {points}/24");
    assert!(points > 12);
    let g = Morris::new(Config::default());
    let (a, b) = (
        best(&g, 4, &mut Table::new(16)),
        best(&g, 4, &mut Table::new(16)),
    );
    assert_eq!((a.best, a.score, a.nodes), (b.best, b.score, b.nodes));
}

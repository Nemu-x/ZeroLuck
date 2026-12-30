//! The rules one by one. The readings listed in `docs/games/raumschach.md` have a
//! test each, named after the question they answer.

mod common;

use common::{from, moves, mv, play, position, random_positions, try_position};
use game_core::Outcome::{self, Draw, Ongoing, Win};
use game_core::Player::{First, Second};
use game_core::{Game, GameError};
use raumschach::board::{CELLS, cell_at, cell_name};
use raumschach::{Kind, QUIET_LIMIT, Raumschach};
use std::collections::HashSet;

fn cells(list: &str) -> Vec<String> {
    let mut out: Vec<String> = list.split_whitespace().map(str::to_owned).collect();
    out.sort();
    out
}

/// Moves of a white piece with everybody else out of its way.
fn reach(piece: &str) -> usize {
    let g = position(&format!("KEb1 {piece}"), "KEd1 PEd4", First);
    from(&g, &piece[1..]).len()
}

#[test]
fn the_starting_position() {
    let g = Raumschach::new(());
    assert_eq!(g.current_player(), First);
    assert_eq!(g.outcome(), Ongoing);
    let white = "RAa1 NAb1 KAc1 NAd1 RAe1 BBa1 UBb1 QBc1 BBd1 UBe1 \
                 PAa2 PAb2 PAc2 PAd2 PAe2 PBa2 PBb2 PBc2 PBd2 PBe2";
    let black = "REa5 NEb5 KEc5 NEd5 REe5 UDa5 BDb5 QDc5 UDd5 BDe5 \
                 PEa4 PEb4 PEc4 PEd4 PEe4 PDa4 PDb4 PDc4 PDd4 PDe4";
    assert_eq!(g, position(white, black, First));
    // Black sits where White would after turning the cube.
    for cell in 0..CELLS as u8 {
        let turned = g.piece_at(CELLS as u8 - 1 - cell);
        assert_eq!(g.piece_at(cell), turned.map(|(p, k)| (p.other(), k)));
    }
}

#[test]
fn cells_have_names() {
    assert_eq!((cell_at("Aa1"), cell_at("Ae1")), (Some(0), Some(4)));
    assert_eq!((cell_at("Aa5"), cell_at("Ba1")), (Some(20), Some(25)));
    assert_eq!(cell_at("Ee5"), Some(124));
    for bad in ["", "a1", "Fa1", "Af1", "Aa6", "Aa0", "Aa11"] {
        assert_eq!(cell_at(bad), None);
    }
    for cell in 0..CELLS as u8 {
        assert_eq!(cell_at(&cell_name(cell)), Some(cell));
    }
}

#[test]
fn pieces_from_the_centre_and_from_a_corner() {
    for (piece, centre, corner) in [
        ('R', 12, 12),
        ('B', 24, 12),
        ('U', 8 * 2, 4),
        ('N', 24, 6),
        ('Q', 52, 28),
    ] {
        assert_eq!(reach(&format!("{piece}Cc3")), centre, "{piece}");
        assert_eq!(reach(&format!("{piece}Aa5")), corner, "{piece}");
    }
    let g = position("KCc3", "KAa1 PEd4", First);
    // The black king guards Bb2, the pawn Dd3 and Dc4.
    assert_eq!(from(&g, "Cc3").len(), 26 - 3);
}

#[test]
fn a_unicorn_goes_through_corners() {
    let g = position("KEa1 UBb2", "KEe1 PDd4", First);
    // Up to a piece it takes, and never within its level.
    assert_eq!(
        from(&g, "Bb2"),
        cells("Aa1 Aa3 Ac1 Ac3 Ca1 Ca3 Cc1 Cc3 Dd4")
    );
}

#[test]
fn a_knight_jumps_in_every_plane() {
    let g = Raumschach::new(());
    assert_eq!(from(&g, "Ab1"), cells("Aa3 Ac3 Bb3 Ca1 Cc1 Cb2"));
    let g = position("KEa1 NAa1", "KEe1 PEd4", First);
    assert_eq!(from(&g, "Aa1"), cells("Ab3 Ac2 Ba3 Bc1 Ca2 Cb1"));
}

#[test]
fn lines_are_blocked() {
    let g = Raumschach::new(());
    assert!(from(&g, "Aa1").is_empty());
    assert_eq!(from(&g, "Bb1"), cells("Ca2 Cc2 Dd3 Ee4"));
    let g = position("KEa1 RAa1 PAa3 NBb1", "KEe1 NAc1 NCa1", First);
    assert_eq!(from(&g, "Aa1"), cells("Aa2 Ab1 Ac1 Ba1 Ca1"));
}

#[test]
fn which_way_do_pawns_go() {
    // One rank or one level towards promotion, never both, never back.
    let g = position("KAa1 PCc3", "KEe5", First);
    assert_eq!(from(&g, "Cc3"), cells("Cc4 Dc3"));
    let g = position("KAa1", "KEe5 PCc3", Second);
    assert_eq!(from(&g, "Cc3"), cells("Cc2 Bc3"));
    // At the last rank only the way up is left, and the other way round.
    let g = position("KAa1 PCc5 PEa2", "KEe5", First);
    assert_eq!(from(&g, "Cc5"), cells("Dc5"));
    assert_eq!(from(&g, "Ea2"), cells("Ea3"));
}

#[test]
fn which_way_do_pawns_take() {
    let around = "NBb4 NBc4 NBd4 NCb4 NCd4 NDb3 NDd3 NDc4 PCb3 PCd3 PCb2 PDb2";
    let g = position("KAa1 PCc3", &format!("KEe1 {around}"), First);
    let takes = "Cb4 Cd4 Db3 Dd3 Dc4";
    assert_eq!(from(&g, "Cc3"), cells(&format!("{takes} Cc4 Dc3")));
    // Black the same way, turned.
    let around = "NCb2 NCd2 NBb3 NBd3 NBc2 PCb3 PDc3 NDc2 NBb2";
    let g = position(&format!("KAe5 {around}"), "KEa1 PCc3", Second);
    assert_eq!(from(&g, "Cc3"), cells("Cb2 Cd2 Bb3 Bd3 Bc2 Cc2 Bc3"));
    // Never straight ahead.
    let g = position("KAa1 PCc3", "KEe1 NCc4 NDc3", First);
    assert!(from(&g, "Cc3").is_empty());
}

#[test]
fn no_double_step_no_castling_no_en_passant() {
    let g = Raumschach::new(());
    assert_eq!(from(&g, "Bc2"), cells("Bc3 Cc2"));
    // Pawns on level A stand under others and can only go along the rank.
    assert_eq!(from(&g, "Ac2"), cells("Ac3"));
    let g = position("KAc1 RAa1 RAe1", "KEc5", First);
    assert!(from(&g, "Ac1").iter().all(|to| to != "Aa1" && to != "Ae1"));
    let mut g = position("KAa1 PCc3", "KEe5 PCb4", Second);
    play(&mut g, "Cb4-Cb3");
    // Neither the pawn beside it nor the cell it came from can be taken.
    assert_eq!(from(&g, "Cc3"), cells("Cc4 Dc3"));
}

#[test]
fn where_and_into_what_do_pawns_promote() {
    let g = position("KAa1 PEb4 PDd5", "KCe1 NEa5", First);
    let all = |cell: &str| {
        "QRBNU"
            .chars()
            .map(|k| format!("{cell}={k}"))
            .collect::<Vec<_>>()
    };
    assert_eq!(
        from(&g, "Eb4"),
        cells(&[all("Ea5"), all("Eb5")].concat().join(" "))
    );
    // From the level below straight up.
    assert_eq!(from(&g, "Dd5"), cells(&all("Ed5").join(" ")));
    // The last rank of another level, or another rank of the last level, is not enough.
    let g = position("KAa1 PCd4 PDb3", "KCe1", First);
    assert_eq!(from(&g, "Cd4"), cells("Cd5 Dd4"));
    assert_eq!(from(&g, "Db3"), cells("Db4 Eb3"));
    let g = position("KEe5", "KCe1 PBd1", Second);
    assert_eq!(from(&g, "Bd1"), cells(&all("Ad1").join(" ")));

    let mut g = position("KAa1 PEb4", "KCe1 NEa5", First);
    play(&mut g, "Eb4-Ea5=U");
    assert_eq!(g.piece_at(120), Some((First, Kind::Unicorn)));
    assert_eq!(g.pieces(First, Kind::Pawn), 0);
}

#[test]
fn a_second_queen_is_allowed() {
    let mut g = position("KAa1 QAb1 PEb4", "KCe3", First);
    play(&mut g, "Eb4-Eb5=Q");
    assert_eq!(g.pieces(First, Kind::Queen).count_ones(), 2);
}

#[test]
fn checks_must_be_answered() {
    // The rook checks along the level axis. Step aside, block or take.
    let g = position("KAa1 NAb3 BBb2 PAa2 RAb1 PAb2", "KEe5 RCa1", First);
    assert_eq!(g.checkers(), 1 << cell_at("Ca1").unwrap());
    // The bishop and the pawn can only block, the king leaves the line.
    assert_eq!(from(&g, "Bb2"), cells("Ba1"));
    assert!(from(&g, "Ab2").is_empty() && from(&g, "Ab1").is_empty());
    assert_eq!(from(&g, "Aa1"), cells("Ba2 Bb1"));
    assert!(from(&g, "Ab3").is_empty());
}

#[test]
fn a_double_check_moves_the_king() {
    let g = position("KAa1 QBb1 RCc1", "KEe5 RCa1 UCc3", First);
    assert_eq!(g.checkers().count_ones(), 2);
    assert!(moves(&g).iter().all(|m| m.from == 0));
}

#[test]
fn pinned_pieces_stay_on_their_line() {
    // Through the corners: the queen may slide towards the unicorn, others may not move.
    let g = position("KAa1 QBb2", "KEe1 UDd4", First);
    assert_eq!(from(&g, "Bb2"), cells("Cc3 Dd4"));
    for piece in ["R", "N", "B"] {
        let g = position(&format!("KAa1 {piece}Bb2"), "KEe1 UDd4", First);
        assert!(from(&g, "Bb2").is_empty());
    }
    // A pawn may still go straight up at a rook above it.
    let g = position("KAa1 PBa2", "KEe5 RBa5 RBe1", First);
    assert_eq!(from(&g, "Ba2").len(), 2);
    let g = position("KBa1 PBa2 PBb2", "KEe5 RBa5 UDd3", First);
    assert_eq!(from(&g, "Ba2"), cells("Ba3"));
    // Two in between: nobody is pinned.
    let g = position("KAa1 NAa2 NAa3", "KEe1 RAa5", First);
    assert!(!from(&g, "Aa2").is_empty() && !from(&g, "Aa3").is_empty());
}

#[test]
fn a_king_cannot_hide_behind_himself() {
    let g = position("KCc3", "KEe5 RAc3 PDa1", First);
    let to = from(&g, "Cc3");
    assert!(!to.contains(&"Dc3".to_owned()) && !to.contains(&"Bc3".to_owned()));
}

#[test]
fn kings_keep_apart() {
    let g = position("KAa1", "KCc3 PEa4", First);
    assert!(!from(&g, "Aa1").contains(&"Bb2".to_owned()));
    assert!(try_position("KAa1", "KBb2 PEa4", First).is_none());
}

#[test]
fn mate_ends_the_game() {
    let mut g = Raumschach::new(());
    play(&mut g, "Bb1-Dd3 Dd5-Bb3 Bc1-Dc3 Dc5-Ac2");
    assert_eq!(g.outcome(), Win(Second, "checkmate"));
    assert!(moves(&g).is_empty());
    let any = Raumschach::decode_move(1 << 7).unwrap();
    assert_eq!(g.apply(any), Err(GameError::GameOver));

    let g = position("KCb2 QBb2", "KAa1", Second);
    assert_eq!(g.outcome(), Win(First, "checkmate"));
}

#[test]
fn is_stalemate_a_draw() {
    let g = position("KAc1 QBa3", "KAa1", Second);
    assert_eq!(g.checkers(), 0);
    assert_eq!(g.outcome(), Draw("stalemate"));
    // With another man to move the game goes on.
    let g = position("KAc1 QBa3", "KAa1 PEe4", Second);
    assert_eq!(g.outcome(), Ongoing);
}

#[test]
fn when_is_a_repetition_a_draw() {
    let mut g = Raumschach::new(());
    let round = "Ab1-Ca1 Eb5-Ca5 Ca1-Ab1 Ca5-Eb5";
    play(&mut g, round);
    assert!(g.is_repeated());
    assert_eq!(g.outcome(), Ongoing);
    play(&mut g, round);
    assert_eq!(g.outcome(), Draw("repetition"));
    // The same pieces with the other side on move are another position.
    let mut g = position("KAa1 RCc3", "KEe5 PDa4", First);
    let key = g.position_key();
    play(
        &mut g,
        "Aa1-Ab1 Ee5-Ed5 Ab1-Ac1 Ed5-Ee5 Ac1-Ab2 Ee5-Ed5 Ab2-Aa1",
    );
    assert!(!g.is_repeated());
    play(&mut g, "Ed5-Ee5");
    assert!(g.is_repeated() && g.position_key() == key);
}

/// Bytes of `g` as if `quiet` actions without a capture or pawn move had gone by.
fn aged(g: &Raumschach, quiet: u8) -> Raumschach {
    let mut bytes = g.serialize();
    bytes.truncate(3 + CELLS);
    bytes[2] = quiet;
    for k in 0..u64::from(quiet) {
        bytes.extend(k.to_le_bytes());
    }
    bytes.extend(g.position_key().to_le_bytes());
    Raumschach::deserialize(&bytes).unwrap()
}

#[test]
fn how_long_may_a_game_go_on_without_progress() {
    let g = position("KAa1 RCc3 PBb2", "KEe5 NCd3", First);
    let mut late = aged(&g, QUIET_LIMIT - 1);
    assert_eq!(late.outcome(), Ongoing);
    let undo = late.make(mv(&late, "Cc3-Cc4"));
    assert_eq!(late.outcome(), Draw("quiet"));
    late.unmake(undo);
    // A capture or a pawn move starts the count again.
    for name in ["Cc3-Cd3", "Bb2-Bb3"] {
        let undo = late.make(mv(&late, name));
        assert_eq!((late.outcome(), late.quiet()), (Ongoing, 0));
        late.unmake(undo);
    }
}

#[test]
fn does_mate_count_on_the_last_quiet_move() {
    let g = position("KCb2 QBe5", "KAa1", First);
    let mut late = aged(&g, QUIET_LIMIT - 1);
    play(&mut late, "Be5-Bb2");
    assert_eq!(late.outcome(), Win(First, "checkmate"));
}

#[test]
fn which_material_is_a_draw() {
    let kings = |white: &str, black: &str| {
        position(&format!("KAa1 {white}"), &format!("KEd1 {black}"), First).outcome()
    };
    for (white, black) in [
        ("", ""),
        ("NCc3", ""),
        ("BCc3", ""),
        ("UCc3", ""),
        ("", "RCc3"),
        ("RCc3", "RCd2"),
        ("NCc3", "BBb4"),
        ("UCc3 RBb4", ""),
        ("", "UCc3 UBb4"),
        ("BCc3 UBb4", ""),
    ] {
        assert_eq!(kings(white, black), Draw("material"), "{white} / {black}");
    }
    for (white, black) in [
        ("QCc3", ""),
        ("PCc3", ""),
        ("RCc3 RBb4", ""),
        ("RCc3 NBb4", ""),
        ("NCc3 NBb4", ""),
        ("BCc3 BBb4", ""),
        ("UCc3", "QBd1"),
        ("UCc3 RBb4", "NEa4"),
        ("RCc3 RBb4 UCa4", ""),
    ] {
        assert_eq!(kings(white, black), Ongoing, "{white} / {black}");
    }
    // It ends with the capture that leaves too little.
    let mut g = position("KAa1 RCc3", "KEe1 QCc5", First);
    play(&mut g, "Cc3-Cc5");
    assert_eq!(g.outcome(), Draw("material"));
}

#[test]
fn moves_have_codes_and_names() {
    let g = position("KAa1 PEb4", "KCe1 NEa5", First);
    let m = mv(&g, "Eb4-Ea5=U");
    let code = Raumschach::encode_move(m);
    assert_eq!(code, 116 | 120 << 7 | 4 << 14);
    assert_eq!(Raumschach::decode_move(code), Some(m));
    let promotion = |kind: u32| Raumschach::decode_move(116 | 120 << 7 | kind << 14);
    assert!(promotion(0).is_some() && promotion(2).is_some() && promotion(6).is_some());
    assert_eq!([1, 7, 8, 1 << 17].map(promotion), [None; 4]);
    for bad in [125, 125 << 7, 5 | 5 << 7, u32::MAX] {
        assert_eq!(Raumschach::decode_move(bad), None);
    }
}

#[test]
fn undo_restores_everything() {
    random_positions(12, |g| {
        let before = g.clone();
        for m in moves(g) {
            let undo = g.make(m);
            // Whatever is kept up to date must agree with a fresh start.
            let copy = Raumschach::deserialize(&g.serialize()).unwrap();
            assert_eq!(copy.position_key(), g.position_key());
            assert_eq!(copy.checkers(), g.checkers());
            assert_eq!(copy.outcome(), g.outcome());
            assert_eq!(copy.serialize(), g.serialize());
            g.unmake(undo);
        }
        assert_eq!(*g, before);
    });
}

#[test]
fn keys_tell_positions_apart() {
    let mut seen = std::collections::HashMap::new();
    random_positions(60, |g| {
        let what = (*g.cells(), g.current_player());
        assert_eq!(*seen.entry(g.position_key()).or_insert(what), what);
    });
    assert!(seen.len() > 10_000);
}

#[test]
fn impossible_positions_are_refused() {
    let good = Raumschach::new(()).serialize();
    assert!(Raumschach::deserialize(&good).is_ok());
    let changed = |at: usize, value: u8| {
        let mut bytes = good.clone();
        bytes[at] = value;
        Raumschach::deserialize(&bytes)
    };
    // Version, side, counter, unknown pieces, no king, a key that does not fit.
    let last = good.len() - 1;
    for (at, value) in [
        (0, 2),
        (1, 2),
        (1, 1),
        (2, 1),
        (2, 101),
        (3 + 60, 8),
        (3 + 60, 16),
    ] {
        assert_eq!(
            changed(at, value),
            Err(GameError::InvalidData),
            "{at} {value}"
        );
    }
    assert!(changed(3 + 2, 0).is_err() && changed(3 + 60, 7).is_err());
    assert!(changed(last, good[last] ^ 1).is_err());
    for cut in 0..good.len() {
        assert!(Raumschach::deserialize(&good[..cut]).is_err());
    }

    let refused = |white: &str, black: &str| try_position(white, black, First).is_none();
    let nine = "PAa3 PAb3 PAc3 PAd3 PAe3 PBa3 PBb3 PBc3 PBd3";
    assert!(!refused(&format!("KAa1 {nine} QCa1 QCb1"), "KEe5"));
    assert!(refused(&format!("KAa1 {nine} QCa1 QCb1 QCc1"), "KEe5"));
    assert!(refused(&format!("KAa1 {nine} PBe3 PCa3"), "KEe5"));
    // Pawns never stand behind their start or on their last rank.
    assert!(refused("KAa1 PCc1", "KEe5"));
    assert!(refused("KAa1 PEa5", "KEe5"));
    assert!(refused("KAa1", "KEe5 PCc5"));
    assert!(refused("KAa1", "KEe5 PAc1"));
    // White is on move and could take the king.
    assert!(refused("KAa1 REa5", "KEe5"));
}

#[test]
fn every_random_game_ends() {
    let mut endings = HashSet::new();
    random_positions(150, |g| {
        if g.outcome() != Ongoing {
            endings.insert(match g.outcome() {
                Win(_, why) | Outcome::Draw(why) => why,
                Ongoing => unreachable!(),
            });
        }
    });
    assert!(endings.contains("checkmate") && endings.contains("quiet"));
    assert!(endings.contains("material"));
}

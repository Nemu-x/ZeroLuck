//! Proofs about bare endings by looking at every position there is.

use game_core::{Game, Outcome, Player};
use raumschach::board::{ALL, CELLS, KING, KNIGHT, bishop, bit, bits, queen, rook, unicorn};
use raumschach::{Kind, Raumschach};

const PIECES: [Kind; 4] = [Kind::Knight, Kind::Bishop, Kind::Unicorn, Kind::Rook];

fn reach(kind: Kind, from: u8, occupied: u128) -> u128 {
    match kind {
        Kind::Knight => KNIGHT[usize::from(from)],
        Kind::Bishop => bishop(from, occupied),
        Kind::Unicorn => unicorn(from, occupied),
        Kind::Rook => rook(from, occupied),
        Kind::Queen => queen(from, occupied),
        Kind::King => KING[usize::from(from)],
        Kind::Pawn => unreachable!("no pawns here"),
    }
}

/// Cells `(file, rank, level)` with `file <= rank <= level <= 2`. Without pawns every
/// position can be turned or mirrored so that a given king stands on one of them.
fn corner_cells() -> Vec<u8> {
    let mut out = vec![];
    for z in 0..3 {
        for y in 0..=z {
            out.extend((0..=y).map(|x| z * 25 + y * 5 + x));
        }
    }
    out
}

/// Mates of a king with `helpers` by a king with `hunters`, one per symmetric group
/// of positions or a few more.
fn mates(hunters: &[Kind], helpers: &[Kind]) -> u64 {
    let men = hunters.len() + helpers.len();
    let mut found = 0;
    for prey in corner_cells() {
        for hunter in bits(ALL & !bit(prey) & !KING[usize::from(prey)]) {
            for code in 0..CELLS.pow(men as u32) {
                let (mut cells, mut rest) = ([0u8; 2], code);
                for c in &mut cells[..men] {
                    *c = (rest % CELLS) as u8;
                    rest /= CELLS;
                }
                let occupied = cells[..men]
                    .iter()
                    .fold(bit(prey) | bit(hunter), |set, c| set | bit(*c));
                if occupied.count_ones() as usize != men + 2 {
                    continue;
                }
                let (mine, theirs) = cells[..men].split_at(hunters.len());
                // What the hunters attack once a man of the prey stands on `on`.
                let attacked = |occupied: u128, on: Option<u8>| {
                    let pairs = hunters.iter().zip(mine);
                    pairs
                        .filter(|(_, c)| Some(**c) != on)
                        .fold(KING[usize::from(hunter)], |set, (k, c)| {
                            set | reach(*k, *c, occupied)
                        })
                };
                if attacked(occupied, None) & bit(prey) == 0 {
                    continue;
                }
                let own = theirs.iter().fold(bit(hunter), |set, c| set | bit(*c));
                let runs = bits(KING[usize::from(prey)] & !own).any(|to| {
                    let after = occupied & !bit(prey) | bit(to);
                    attacked(after, Some(to)) & bit(to) == 0
                });
                let helped = || {
                    helpers.iter().zip(theirs).any(|(kind, from)| {
                        bits(reach(*kind, *from, occupied) & !own & !bit(prey)).any(|to| {
                            let after = occupied & !bit(*from) | bit(to);
                            attacked(after, Some(to)) & bit(prey) == 0
                        })
                    })
                };
                found += u64::from(!runs && !helped());
            }
        }
    }
    found
}

#[test]
fn one_piece_other_than_a_queen_never_mates_a_bare_king() {
    for kind in PIECES {
        assert_eq!(mates(&[kind], &[]), 0, "{kind:?}");
    }
    assert!(mates(&[Kind::Queen], &[]) > 0);
}

#[test]
#[ignore = "takes a few seconds"]
fn a_piece_on_the_other_side_does_not_help() {
    for hunter in PIECES {
        for helper in PIECES {
            assert_eq!(mates(&[hunter], &[helper]), 0, "{hunter:?} {helper:?}");
        }
    }
}

#[test]
#[ignore = "takes a few seconds"]
fn a_unicorn_adds_nothing_to_another_piece() {
    for (i, a) in PIECES.into_iter().enumerate() {
        for b in &PIECES[i..] {
            let unicorn = a == Kind::Unicorn || *b == Kind::Unicorn;
            assert_eq!(mates(&[a, *b], &[]) == 0, unicorn, "{a:?} {b:?}");
        }
    }
}

/// King and queen against king, solved backwards from the mates.
#[test]
#[ignore = "takes a few seconds"]
fn a_queen_always_mates_a_bare_king() {
    let index = |prey: u8, queen: u8, king: u8| {
        (usize::from(prey) * CELLS + usize::from(queen)) * CELLS + usize::from(king)
    };
    // Plies to mate, 0 while unknown: the queen's side on move, the bare king on move.
    let mut won = vec![0u8; CELLS.pow(3)];
    let mut lost = won.clone();
    let mut places = vec![];
    for prey in 0..CELLS as u8 {
        for king in bits(ALL & !bit(prey) & !KING[usize::from(prey)]) {
            places.extend(bits(ALL & !bit(prey) & !bit(king)).map(|q| (prey, q, king)));
        }
    }
    let mut longest = 0;
    for ply in 1..50u8 {
        let mut changed = false;
        for &(p, q, k) in &places {
            let (prey, own) = (usize::from(p), usize::from(k));
            let i = index(p, q, k);
            if ply % 2 == 1 && lost[i] == 0 {
                let mut cells = KING[prey] & !bit(k) & !KING[own];
                let covered = queen(q, bit(k));
                let stands = queen(q, bit(k) | bit(p)) & bit(p) != 0;
                cells &= !covered;
                let takes = cells & bit(q) != 0;
                let all = !takes && bits(cells).all(|to| won[index(to, q, k)] != 0);
                if all && (cells != 0 || stands) {
                    (lost[i], changed) = (ply, true);
                }
            }
            let checked = (queen(q, bit(k) | bit(p)) | KING[own]) & bit(p) != 0;
            if ply % 2 == 0 && won[i] == 0 && !checked {
                let steps = queen(q, bit(k) | bit(p)) & !bit(k);
                let by_queen = bits(steps).any(|to| lost[index(p, to, k)] != 0);
                let away = KING[own] & !KING[prey] & !bit(q);
                if by_queen || bits(away).any(|to| lost[index(p, q, to)] != 0) {
                    (won[i], changed) = (ply, true);
                }
            }
        }
        if changed {
            longest = ply;
        } else if ply > 2 {
            break;
        }
    }
    for &(p, q, k) in &places {
        let men = [
            (p, Player::Second, Kind::King),
            (q, Player::First, Kind::Queen),
            (k, Player::First, Kind::King),
        ];
        if won[index(p, q, k)] == 0 {
            // Only positions that cannot occur are left.
            assert!(Raumschach::from_position(&men, Player::First).is_err());
        }
        if lost[index(p, q, k)] == 1 {
            let g = Raumschach::from_position(&men, Player::Second).unwrap();
            assert_eq!(g.outcome(), Outcome::Win(Player::First, "checkmate"));
        }
    }
    assert_eq!(longest, 17);
}

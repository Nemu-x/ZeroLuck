//! What the engine tells the search must agree with the rules.

mod common;

use ai_core::{Evaluate, MAX_DEPTH};
use common::{board, draw, moves, mv, play};
use game_core::Outcome::{self, Ongoing, Win};
use game_core::Player::{self, First};
use game_core::{Game, mix};
use std::collections::HashSet;
use tafl::{Move, QUIET_LIMIT, Tafl};

fn random_positions(games: u64, mut check: impl FnMut(&mut Tafl)) {
    for seed in 0..games {
        let mut g = Tafl::new(());
        for ply in 0u64.. {
            let list = moves(&g);
            if list.is_empty() {
                break;
            }
            check(&mut g);
            g.make(list[mix(seed << 32 | ply) as usize % list.len()]);
        }
    }
}

fn men(g: &Tafl) -> u32 {
    (g.attackers() | g.defenders()).count_ones()
}

#[test]
fn noisy_moves_are_captures_and_the_ends_of_the_king() {
    let mut seen = 0;
    random_positions(60, |g| {
        let (before, mut fast) = (men(g), vec![]);
        g.noisy_moves(&mut fast);
        let fast: HashSet<Move> = fast.into_iter().collect();
        for m in moves(g) {
            assert_eq!(fast.contains(&m), g.is_noisy(m), "{m:?}\n{}", draw(g));
            let undo = g.make(m);
            let (now, outcome) = (men(g), g.outcome());
            g.unmake(undo);
            let ends = matches!(outcome, Win(_, "corner" | "captured"));
            if g.is_noisy(m) {
                assert!(now < before || ends, "{m:?} does nothing\n{}", draw(g));
                seen += 1;
            } else {
                // Shieldwalls take two or more and are left out on purpose.
                assert!(now == before || now + 2 <= before, "{m:?}\n{}", draw(g));
                assert!(!ends, "{m:?}\n{}", draw(g));
            }
        }
    });
    assert!(seen > 1000);
}

#[test]
fn checks_and_answers_are_exactly_the_moves_that_matter() {
    let runs = |g: &Tafl| {
        moves(g)
            .into_iter()
            .any(|m| Some(m.from) == g.king() && tafl::board::CORNERS >> m.to & 1 == 1)
    };
    let (mut checks_seen, mut answers_seen) = (0, 0);
    random_positions(150, |g| {
        let (mut checks, mut answers) = (vec![], vec![]);
        g.checks(&mut checks);
        if g.in_check() {
            g.answers(&mut answers);
        }
        for m in moves(g) {
            let (king, noisy) = (Some(m.from) == g.king(), g.is_noisy(m));
            let checked = g.in_check();
            let undo = g.make(m);
            if g.outcome() == Ongoing {
                if g.current_player() == First {
                    // A king's step that opens the way to a corner.
                    if king && !noisy {
                        assert_eq!(checks.contains(&m), g.in_check(), "{m:?}\n{}", draw(g));
                    }
                } else if checked {
                    // Whatever is not an answer lets him through.
                    assert_eq!(answers.contains(&m), !runs(g), "{m:?}\n{}", draw(g));
                }
            }
            g.unmake(undo);
        }
        checks_seen += checks.len();
        answers_seen += answers.len();
    });
    assert!(
        checks_seen > 500 && answers_seen > 500,
        "{checks_seen} {answers_seen}"
    );
}

/// Whether `p` can win within `plies` whatever the other side does.
fn wins(g: &mut Tafl, p: Player, plies: u32) -> bool {
    match g.outcome() {
        Win(q, _) => return q == p,
        Outcome::Draw(_) => return false,
        Ongoing if plies == 0 => return false,
        Ongoing => {}
    }
    let mine = g.current_player() == p;
    for m in moves(g) {
        let undo = g.make(m);
        let won = wins(g, p, plies - 1);
        g.unmake(undo);
        if won == mine {
            return mine;
        }
    }
    !mine
}

#[test]
fn scores_that_claim_a_forced_win_are_right() {
    let mut claims = [0; 2];
    random_positions(150, |g| {
        let score = g.evaluate();
        if score.abs() >= 5000 && claims.iter().sum::<u32>() < 400 {
            let side = g.current_player();
            let winner = if score > 0 { side } else { side.other() };
            assert!(wins(g, winner, 3), "{side:?} {score}\n{}", draw(g));
            claims[winner.index()] += 1;
        }
    });
    println!("claims: {claims:?}");
    assert!(claims[1] > 50);
}

#[test]
fn the_counter_enters_the_search_key_only_near_the_limit() {
    // Two rooms to walk in, so the same squares come back at other counts.
    let mut g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . A . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . K . . . . . .
        . . . D . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
    );
    assert_eq!(g.search_key(), g.position_key());
    let bytes = |g: &Tafl, quiet: u16| {
        let mut b = g.serialize();
        b.truncate(35);
        b.extend(quiet.to_le_bytes());
        b.extend((0..u64::from(quiet)).flat_map(|k| mix(k).to_le_bytes()));
        b.extend(g.position_key().to_le_bytes());
        b
    };
    let late = |quiet| Tafl::deserialize(&bytes(&g, quiet)).unwrap();
    let switch = QUIET_LIMIT - 2 * u16::from(MAX_DEPTH);
    assert_eq!(late(switch - 1).search_key(), g.position_key());
    let keys: HashSet<u64> = (switch..QUIET_LIMIT)
        .map(|q| late(q).search_key())
        .collect();
    assert_eq!(keys.len(), 2 * usize::from(MAX_DEPTH));
    // An open game fades to the draw it is about to become.
    let near = late(QUIET_LIMIT - 1).evaluate().abs();
    assert!(near <= late(switch).evaluate().abs() / 30);
    play(&mut g, "i9-i8");
    assert_eq!(g.search_key(), g.position_key());
}

#[test]
fn a_repetition_is_bad_for_the_king_only() {
    let mut g = Tafl::new(());
    let attack = g.repetition_score().unwrap();
    g.apply(mv("d11-c11")).unwrap();
    let defence = g.repetition_score().unwrap();
    assert!(attack > 0 && defence == -attack);
}

#[test]
fn the_static_score_stays_an_estimate_and_is_mirrored() {
    random_positions(40, |g| {
        assert!(g.evaluate().abs() < ai_core::PROVEN / 10);
        assert!(g.evaluate_simple().abs() < ai_core::PROVEN / 10);
        // Turning the board does not change what it is worth.
        let turn = |s: u8| (s % 11) * 11 + (10 - s / 11);
        let set = |set| tafl::board::bits(set).map(turn).collect::<Vec<u8>>();
        let turned = Tafl::from_position(
            &set(g.attackers()),
            &set(g.defenders()),
            turn(g.king().unwrap()),
            g.current_player(),
        );
        if g.quiet() < 100 {
            assert_eq!(turned.unwrap().evaluate(), g.evaluate(), "\n{}", draw(g));
        }
    });
}

mod common;

use ai_core::{Evaluate, MATE};
use common::*;
use game_core::{Game, Outcome, Player};
use hex::{Hex, Limits, Move, Report, SIZES, search};

fn think(g: &Hex, playouts: u64) -> Report {
    let limits = Limits {
        max_nodes: playouts,
        seed: 1,
    };
    search(g, limits, &mut || false)
}

/// Every proof must hold, and every winning position must be played correctly.
fn agree(size: u8, stones: std::ops::RangeInclusive<u32>, seeds: u64, playouts: u64) {
    let mut solver = Solver::default();
    let (mut total, mut proven, mut correct, mut winning) = (0, 0, 0, 0);
    for stones in stones {
        for seed in 0..seeds {
            let Some(g) = random_position(size, stones, seed) else {
                continue;
            };
            let won = solver.solve(&g);
            let r = think(&g, playouts);
            total += 1;
            if r.score.abs() == MATE {
                proven += 1;
                assert_eq!(r.score == MATE, won, "a false proof: {g:?}");
            }
            if won {
                winning += 1;
                let mut after = g.clone();
                after.apply(r.best.unwrap()).unwrap();
                correct += u32::from(!solver.solve(&after));
            }
        }
    }
    println!(
        "{size}x{size}, {playouts} playouts: {proven} of {total} proven, \
         {correct} of {winning} won positions kept"
    );
    assert_eq!(correct, winning);
}

#[test]
fn agrees_with_exhaustive_search() {
    agree(3, 0..=6, 100, 300);
    agree(4, 0..=12, 200, 2000);
    agree(5, 12..=20, 200, 3000);
}

#[test]
fn first_glance_proofs_are_sound() {
    let mut solver = Solver::default();
    let (mut proven, mut total) = (0, 0);
    for seed in 0..3000 {
        let stones = 12 + seed as u32 % 7;
        let Some(g) = random_position(5, stones, seed) else {
            continue;
        };
        total += 1;
        let r = think(&g, 0);
        if r.score == MATE {
            proven += 1;
            let mut after = g.clone();
            after.apply(r.best.unwrap()).unwrap();
            assert!(!solver.solve(&after), "{g:?}");
        } else if r.score == -MATE {
            proven += 1;
            assert!(!solver.solve(&g), "{g:?}");
        }
    }
    println!("{proven} of {total} proven without a playout");
}

/// Cells that would end the game at once for the player on move.
fn wins_in_one(g: &Hex) -> Vec<Move> {
    let me = g.current_player();
    let mut found = moves(g);
    found.retain(|m| {
        let Move::Place { col, row } = *m else {
            return false;
        };
        let owner = |x, y| {
            if (x, y) == (col, row) {
                Some(me)
            } else {
                g.stone(x, y)
            }
        };
        joined(g.size(), owner, me)
    });
    found
}

#[test]
fn takes_a_win_in_one_and_blocks_one() {
    let (mut taken, mut blocked) = (0, 0);
    for size in SIZES {
        for seed in 0..15u64 {
            // Walk through a random game and look at every late position.
            let mut g = game(size, false);
            for step in 0.. {
                if g.outcome() != Outcome::Ongoing {
                    break;
                }
                let mine = wins_in_one(&g);
                if !mine.is_empty() {
                    let r = think(&g, 100);
                    assert_eq!(r.score, MATE);
                    assert!(mine.contains(&r.best.unwrap()), "{g:?}");
                    taken += 1;
                    break;
                }
                let mv = random_move(&g, seed << 16 | step);
                g.make(mv);
                // The only way to stop a single threat is to take that cell.
                if g.outcome() == Outcome::Ongoing && wins_in_one(&g).is_empty() {
                    let mut theirs = moves(&g);
                    theirs.retain(|m| {
                        let mut after = g.clone();
                        after.make(*m);
                        // Any other stone leaves the threat open.
                        !wins_in_one(&after).is_empty()
                    });
                    let safe = moves(&g).len() - theirs.len();
                    if safe == 1 {
                        let r = think(&g, 500);
                        let best = r.best.unwrap();
                        assert!(!theirs.contains(&best), "{g:?}");
                        blocked += 1;
                    }
                }
            }
        }
    }
    println!("{taken} wins taken, {blocked} single threats blocked");
    assert!(taken == 60 && blocked > 20);
}

#[test]
fn completes_a_bridge_after_an_intrusion() {
    // A chain of bridges from the top to the bottom side of the default board.
    let pairs = [
        ("f1", "g1"),
        ("f3", "e3"),
        ("e5", "d5"),
        ("d7", "c7"),
        ("c9", "b9"),
        ("b11", "a11"),
    ];
    for (a, b) in pairs {
        for (cut, reply) in [(a, b), (b, a)] {
            let mut g = game(11, false);
            play(&mut g, "f2 k1 e4 k3 d6 k5 c8 k7 b10");
            assert_eq!(think(&g, 0).score, -MATE);
            play(&mut g, cut);
            let r = think(&g, 0);
            assert_eq!((r.best, r.score), (Some(at(reply)), MATE), "cut at {cut}");
        }
    }
}

#[test]
fn a_proven_win_is_carried_out_on_every_size() {
    let mut games = 0;
    for size in SIZES {
        for seed in 0..4 {
            let mut g = game(size, false);
            g.apply(random_move(&g, seed)).unwrap();
            let mut claim = None;
            while g.outcome() == Outcome::Ongoing {
                let me = g.current_player();
                let r = think(&g, 1500);
                let winner = match r.score {
                    MATE => Some(me),
                    s if s == -MATE => Some(me.other()),
                    _ => None,
                };
                if claim.is_some() && winner.is_some() {
                    assert_eq!(claim, winner);
                }
                claim = claim.or(winner);
                // The loser resists with random stones half of the time.
                let mv = if claim == Some(me.other()) && seed % 2 == 0 {
                    random_move(&g, seed << 8 | u64::from(g.stones(me)))
                } else {
                    r.best.unwrap()
                };
                g.apply(mv).unwrap();
            }
            assert_eq!(g.outcome(), Outcome::Win(claim.unwrap(), "connected"));
            games += 1;
        }
    }
    println!("{games} claimed wins carried out");
}

/// Positions with a theme. The solver checks the expected answer before the AI is asked.
#[test]
fn tactics_checked_by_exhaustive_search() {
    let mut solver = Solver::default();
    for (theme, text, winning) in TACTICS {
        let g = board(5, text);
        let names: Vec<_> = solver
            .winning_moves(&g)
            .into_iter()
            .map(Hex::notation)
            .collect();
        println!("{theme}: {}", names.join(" "));
        assert_eq!(names.join(" "), winning, "{theme}");
        let r = think(&g, 2000);
        assert_eq!(r.score, if winning.is_empty() { -MATE } else { MATE });
        if !winning.is_empty() {
            assert!(names.contains(&Hex::notation(r.best.unwrap())), "{theme}");
        }
    }
}

const TACTICS: [(&str, &str, &str); 4] = [
    (
        "third row edge template: the side to move cannot stop it",
        "XXXOO XXXOO ..X.O ....O .....",
        "",
    ),
    (
        "the same stone with the template one cell short",
        "XXXOO XXXOO ..X.O ..... ..O..",
        "b4",
    ),
    (
        "ladder without an escape",
        "XXOOO XXOOX XXOO. XX... OO...",
        "",
    ),
    (
        "ladder with an escape",
        "XXOOO XXOOX XXOOO XX... OO..X",
        "c4",
    ),
];

#[test]
fn swaps_strong_openings_only() {
    for size in SIZES {
        let answer = |col, row| {
            let mut g = game(size, true);
            g.apply(Move::Place { col, row }).unwrap();
            let r = think(&g, 4000);
            assert!(moves(&g).contains(&r.best.unwrap()));
            assert!(r.score >= 0, "a swap turns a bad position into a good one");
            r.best == Some(Move::Swap)
        };
        assert!(answer(size / 2, size / 2), "the centre on {size}");
        assert!(!answer(0, 0), "the acute corner on {size}");
        assert!(!answer(1, 0), "next to the acute corner on {size}");
    }
}

#[test]
fn opens_with_a_balanced_stone_under_the_pie_rule() {
    for size in SIZES {
        let mut seen = vec![];
        for seed in 0..32 {
            let limits = Limits {
                max_nodes: 100,
                seed,
            };
            let best = search(&game(size, true), limits, &mut || false)
                .best
                .unwrap();
            if !seen.contains(&best) {
                seen.push(best);
            }
        }
        assert!(seen.len() > 1);
        for mv in seen {
            let mut g = game(size, false);
            g.apply(mv).unwrap();
            let r = think(&g, 4000);
            assert!(
                r.score.abs() < 150,
                "{} on {size}: {}",
                Hex::notation(mv),
                r.score
            );
        }
    }
    // Without the pie rule nothing is held back.
    let g = game(11, false);
    let Some(Move::Place { col, row }) = think(&g, 4000).best else {
        panic!("a stone");
    };
    assert!((2..9).contains(&col) && (2..9).contains(&row));
}

#[test]
fn searches_are_reproducible_and_respect_their_limits() {
    for size in SIZES {
        let g = random_position(size, 6, 3).unwrap();
        let r = think(&g, 1000);
        assert_eq!(r, think(&g, 1000));
        assert_eq!((r.nodes, r.pv[0]), (1000, r.best.unwrap()));
        let mut line = g.clone();
        r.pv.iter().for_each(|m| line.apply(*m).unwrap());
        // A stopped search still names a legal move.
        for polls in 0..5 {
            let mut left = polls;
            let endless = Limits {
                max_nodes: u64::MAX,
                seed: 1,
            };
            let r = search(&g, endless, &mut || {
                left -= 1;
                left < 0
            });
            assert!(moves(&g).contains(&r.best.unwrap()));
            assert!(r.nodes < 100);
        }
    }
    let mut over = game(3, false);
    play(&mut over, "b1 a1 b2 a2 b3");
    assert_eq!(think(&over, 100).best, None);
}

/// Games won by `a`; every opening is played twice with sides swapped.
fn matched(size: u8, pairs: u64, a: impl Fn(&Hex) -> Move, b: impl Fn(&Hex) -> Move) -> u64 {
    let mut won = 0;
    for pair in 0..pairs {
        for a_side in [Player::First, Player::Second] {
            let mut g = game(size, false);
            // The left column holds fair openings.
            let row = (pair % u64::from(size)) as u8;
            g.apply(Move::Place { col: 0, row }).unwrap();
            while g.outcome() == Outcome::Ongoing {
                let mv = if g.current_player() == a_side {
                    a(&g)
                } else {
                    b(&g)
                };
                g.apply(mv).unwrap();
            }
            won += u64::from(g.outcome() == Outcome::Win(a_side, "connected"));
        }
    }
    won
}

#[test]
fn more_playouts_beat_fewer() {
    for size in [7, 11] {
        let with = |n| move |g: &Hex| think(g, n).best.unwrap();
        let won = matched(size, 11, with(3000), with(200));
        println!("{size}x{size}, 3000 against 200 playouts: {won} of 22");
        assert!(won > 13);
    }
}

#[test]
fn beats_a_greedy_shortest_path_player() {
    let greedy = |g: &Hex| {
        let score = |m: &Move| {
            let mut after = g.clone();
            after.make(*m);
            match after.outcome() {
                Outcome::Ongoing => after.evaluate(),
                _ => i32::MIN,
            }
        };
        moves(g).into_iter().min_by_key(score).unwrap()
    };
    for size in SIZES {
        let won = matched(size, 7, |g| think(g, 1000).best.unwrap(), greedy);
        println!("{size}x{size}, 1000 playouts against greedy: {won} of 14");
        assert!(won > 11);
    }
}

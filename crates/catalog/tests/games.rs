//! What every game in the catalogue has to do, and the choices of the new ones.

use catalog::{Clock, Entry, GAMES, Level, Limits, Session, find};
use game_core::{Outcome, Player, mix};

const NO_CLOCK: Clock = Clock {
    elapsed: &|| 0.0,
    scale: 1.0,
};

fn random_game(game: &dyn Entry, variant: &str, seed: u64, mut watch: impl FnMut(&dyn Session)) {
    let mut s = game.start(variant).unwrap();
    for ply in 0..2_000 {
        watch(&*s);
        let legal = s.legal();
        assert_eq!(legal.is_empty(), s.outcome() != Outcome::Ongoing);
        if legal.is_empty() {
            return;
        }
        assert!(s.apply(legal[(mix(seed << 16 | ply) % legal.len() as u64) as usize]));
    }
    panic!("the game did not end");
}

#[test]
fn ids_are_unique_and_unknown_names_are_refused() {
    for game in GAMES {
        assert_eq!(GAMES.iter().filter(|g| g.id() == game.id()).count(), 1);
        assert_eq!(find(game.id()).unwrap().id(), game.id());
        assert!(!game.variants().is_empty());
        assert!(game.start("house rules").is_none());
        assert!(game.load(&[1, 2, 3]).is_none());
    }
    assert!(find("chess").is_none());
}

#[test]
fn states_survive_saving_in_every_variant() {
    for game in GAMES {
        for variant in game.variants() {
            random_game(*game, variant, 7, |s| {
                let copy = game.load(&s.bytes()).unwrap();
                assert_eq!(
                    (copy.hash(), copy.view(), copy.legal()),
                    (s.hash(), s.view(), s.legal())
                );
            });
        }
    }
}

#[test]
fn quick_levels_move_legally_and_repeat_themselves() {
    for game in GAMES {
        let variant = game.variants()[0];
        for seed in 0..3 {
            random_game(*game, variant, seed, |s| {
                if s.outcome() != Outcome::Ongoing {
                    return;
                }
                for level in [Level::Beginner, Level::Casual] {
                    let ask = || game.load(&s.bytes()).unwrap().play(level, &NO_CLOCK);
                    let answer = ask();
                    assert!(s.legal().contains(&answer.best.unwrap()));
                    assert_eq!(answer, ask());
                }
            });
        }
    }
}

#[test]
fn strong_levels_stop_at_the_clock() {
    for game in GAMES {
        let mut s = game.start(game.variants()[0]).unwrap();
        for _ in 0..4 {
            let start = std::time::Instant::now();
            let clock = Clock {
                elapsed: &|| start.elapsed().as_secs_f64() * 1000.0,
                scale: 0.01,
            };
            let best = s.play(Level::Master, &clock).best.unwrap();
            assert!(start.elapsed().as_millis() < 2_000);
            assert!(s.apply(best));
        }
    }
}

#[test]
fn an_open_search_respects_its_limits() {
    for game in GAMES {
        let mut s = game.start(game.variants()[0]).unwrap();
        let limits = Limits {
            max_depth: 4,
            max_nodes: 2_000,
        };
        let answer = s.think(limits, &mut || false);
        assert!(answer.best.is_some());
        assert!(answer.nodes <= 2_100);
    }
}

#[test]
fn an_analysis_covers_every_position_and_changes_nothing() {
    for game in GAMES {
        let start = || game.start(game.variants()[0]).unwrap();
        let mut played = start();
        let mut moves = Vec::new();
        for turn in 0..3 {
            let legal = played.legal();
            moves.push(legal[turn * 5 % legal.len()]);
            assert!(played.apply(moves[turn]));
        }
        let mut judge = start();
        let mut ask = |n: usize| judge.judge(&moves[..n]).unwrap();
        let (last, first) = (ask(3), ask(0));
        assert!(played.legal().contains(&last.best.unwrap()));
        for j in [last, first] {
            assert!((0.0..=1.0).contains(&j.share));
        }
        assert_eq!(judge.hash(), start().hash());
        assert_eq!(start().judge(&moves), Some(last));
        assert_eq!(start().judge(&[u32::MAX]), None);
    }
}

#[test]
fn only_a_proven_or_played_out_result_is_certain() {
    let judge = |moves: &str| gomoku(moves).judge(&[]).unwrap();
    // Black to move finishes a row of four, White to move cannot stop an open one.
    assert_eq!(judge("h8 a1 h9 a3 h10 a5 h11 a7").share, 1.0);
    assert_eq!(judge("h8 a1 h9 a3 h10 a5 h11").share, 1.0);
    assert_eq!(judge("a1 h8 a3 h9 a5 h10 a7 h11 c1").share, 0.0);
    let over = judge("h8 a1 h9 a3 h10 a5 h11 a7 h12");
    assert_eq!((over.best, over.share), (None, 1.0));
    let quiet = judge("h8").share;
    assert!(quiet > 0.0 && quiet < 1.0);
}

/// Replays `h8` style moves.
fn gomoku(moves: &str) -> Box<dyn Session> {
    let mut s = find("gomoku").unwrap().start("freestyle").unwrap();
    for name in moves.split_whitespace() {
        let code = s
            .legal()
            .into_iter()
            .find(|c| s.notation(*c).unwrap() == name);
        assert!(s.apply(code.unwrap()));
    }
    s
}

#[test]
fn every_gomoku_level_finishes_and_blocks_a_row_of_four() {
    let four = "a1 h8 a3 h9 a5 h10 a7 h11 c1";
    for level in Level::ALL {
        let mut s = gomoku(four);
        let best = s.play(level, &NO_CLOCK).best.unwrap();
        assert!(s.apply(best));
        assert_eq!(s.outcome(), Outcome::Win(Player::Second, "five"));

        // Black has a closed four, and White has just played elsewhere.
        let mut s = gomoku("h8 h12 h9 a1 h10 c1 h11");
        assert_eq!(s.player(), Player::Second);
        let best = s.play(level, &NO_CLOCK).best.unwrap();
        assert_eq!(s.notation(best).unwrap(), "h7", "{level:?}");
    }
}

#[test]
fn only_the_weak_gomoku_levels_overlook_an_open_three() {
    let missed = [Level::Beginner, Level::Casual, Level::Advanced].map(|level| {
        let far = ["a1", "a3", "a5", "c1", "e1", "g1", "k1", "m1", "o1", "o3"];
        let other = ["o15", "m15", "k15", "a15", "c15"];
        let positions = far.iter().flat_map(|f| other.map(|o| (f, o)));
        let missed = positions.filter(|(f, o)| {
            let mut s = gomoku(&format!("h8 {f} h9 {o} h10"));
            let best = s.play(level, &NO_CLOCK).best.unwrap();
            !["h6", "h7", "h11", "h12"].contains(&s.notation(best).unwrap().as_str())
        });
        missed.count()
    });
    let [beginner, casual, advanced] = missed;
    assert!((25..=45).contains(&beginner), "{missed:?}");
    assert!((1..=20).contains(&casual), "{missed:?}");
    assert_eq!(advanced, 0);
}

#[test]
fn views_describe_the_board() {
    let mut s = find("bagh-chal").unwrap().start("standard").unwrap();
    // A goat on b1 can be jumped from a1.
    assert!(s.apply(1));
    let v = s.view();
    assert_eq!(
        (v.len(), v[0], v[1], v[4], v[25], v[26]),
        (27, 2, 1, 2, 19, 0)
    );
    assert!(s.apply(2 << 10 | 2));
    let v = s.view();
    assert_eq!((v[0], v[1], v[2], v[26]), (0, 0, 2, 1));

    // Three on the diagonal a7, b6, c5 close a mill, and a capture is due.
    let mut s = find("twelve-mens-morris")
        .unwrap()
        .start("standard")
        .unwrap();
    for point in [0, 1, 8, 3, 16] {
        assert!(s.apply(point));
    }
    let v = s.view();
    assert_eq!((v.len(), v[0], v[1]), (27, 1, 2));
    assert_eq!(v[24..], [9, 10, 1]);

    let s = gomoku("h8 a1 h9 a3 h10 a5 h11 a7 h12");
    let v = s.view();
    assert_eq!((v[112], v[210], v.len()), (1, 2, 225 + 5));
    assert_eq!(v[225..], [52, 67, 82, 97, 112]);
}

#[test]
fn a_raumschach_view_holds_the_cube_the_turn_and_check() {
    let mut s = find("raumschach").unwrap().start("maack").unwrap();
    let v = s.view();
    assert_eq!(v.len(), 125 + 2);
    // From Aa1 by file, then rank, then level.
    assert_eq!(v[..10], [5, 2, 7, 2, 5, 1, 1, 1, 1, 1]);
    assert_eq!(v[25..35], [3, 4, 6, 3, 4, 1, 1, 1, 1, 1]);
    assert_eq!(v[50..75], [0; 25]);
    assert_eq!(v[90..100], [9, 9, 9, 9, 9, 12, 11, 14, 12, 11]);
    assert_eq!(v[115..125], [9, 9, 9, 9, 9, 13, 10, 15, 10, 13]);
    assert_eq!(v[125..], [0, 0]);

    // A move is from | to << 7 | promotion << 14.
    let code = |from: u32, to: u32| from | to << 7;
    assert_eq!(s.notation(code(26, 82)).unwrap(), "Bb1-Dc2");
    assert_eq!(s.notation(code(116, 121) | 6 << 14).unwrap(), "Eb4-Eb5=Q");
    assert!(s.apply(code(26, 88)), "Bb1-Dd3");
    assert_eq!((s.view()[26], s.view()[88]), (0, 4));
    assert_eq!(s.view()[125..], [1, 0]);
    // The shortest mate we know: White is on move and in check.
    for name in ["Dd5-Bb3", "Bc1-Dc3", "Dc5-Ac2"] {
        let legal = s.legal().into_iter();
        let mut named = legal.filter(|c| s.notation(*c).unwrap() == name);
        let code = named.next().unwrap();
        drop(named);
        assert!(s.apply(code));
    }
    assert_eq!(s.view()[125..], [0, 1]);
    assert_eq!(s.outcome(), Outcome::Win(Player::Second, "checkmate"));
}

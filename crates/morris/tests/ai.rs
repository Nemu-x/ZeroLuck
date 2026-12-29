//! Tactical and behavioural tests of the AI.
//!
//! Expected answers never come from the engine under test: [`value`] and
//! [`wins`] are plain exhaustive searches over the real rules, with no table, no
//! pruning beyond stopping at a decided result, and no evaluation.

use ai_core::{Checkpoint, Level, Limits, MATE, PROVEN, Report, Settings, Table};
use ai_core::{search, search_with};
use game_core::{Game, Outcome, Player, mix};
use morris::{Config, Morris, Move};

use Player::*;

fn moves(g: &Morris) -> Vec<Move> {
    let mut v = vec![];
    g.legal_moves(&mut v);
    v
}

fn after(g: &Morris, mv: Move) -> Morris {
    let mut next = g.clone();
    next.apply(mv).unwrap();
    next
}

/// Can `p` force a win within `turns` turns of both players together?
fn wins(g: &mut Morris, p: Player, turns: u32) -> bool {
    match g.outcome() {
        Outcome::Win(q, _) => return q == p,
        Outcome::Draw(_) => return false,
        Outcome::Ongoing => {}
    }
    if turns == 0 {
        return false;
    }
    let me = g.current_player();
    for mv in moves(g) {
        let undo = g.make(mv);
        let left = turns - u32::from(g.current_player() != me);
        let won = wins(g, p, left);
        g.unmake(undo);
        if won == (me == p) {
            return won;
        }
    }
    me != p
}

/// The game value for the player on move (1, 0, -1) if it is settled within
/// `turns` turns whatever happens, otherwise `None`.
fn value(g: &mut Morris, turns: u32) -> Option<i32> {
    let me = g.current_player();
    match g.outcome() {
        Outcome::Win(p, _) => return Some(if p == me { 1 } else { -1 }),
        Outcome::Draw(_) => return Some(0),
        Outcome::Ongoing if turns == 0 => return None,
        Outcome::Ongoing => {}
    }
    let mut best = Some(-1);
    for mv in moves(g) {
        let undo = g.make(mv);
        let same = g.current_player() == me;
        let v = value(g, turns - u32::from(!same)).map(|v| if same { v } else { -v });
        g.unmake(undo);
        if v == Some(1) {
            return v;
        }
        best = best.zip(v).map(|(a, b)| a.max(b));
    }
    best
}

/// Pieces as bit sets, reserves, player on move, turns the tactic takes.
type Case = (u32, u32, [u8; 2], Player, u32);

fn set_up(&(first, second, reserve, side, _): &Case) -> Morris {
    let points = |set: u32| (0..24).filter(|p| set >> p & 1 == 1).collect::<Vec<u8>>();
    Morris::from_position(
        Config::default(),
        [&points(first), &points(second)],
        reserve,
        side,
    )
    .unwrap()
}

/// The same board with another quiet counter and list of earlier positions.
fn with_past(g: &Morris, quiet: u16, past: &[u64]) -> Morris {
    let mut bytes = g.serialize();
    bytes[14..16].copy_from_slice(&quiet.to_le_bytes());
    bytes.truncate(16);
    for key in past.iter().chain([&g.position_key()]) {
        bytes.extend(key.to_le_bytes());
    }
    Morris::deserialize(&bytes).unwrap()
}

fn think(g: &Morris, nodes: u64) -> Report<Move> {
    let limits = Limits {
        max_depth: 12,
        max_nodes: nodes,
    };
    search(g, limits, &mut Table::new(16), &mut || false)
}

const WINS: &[Case] = &[
    // The last place on the board.
    (0x0072f8, 0x218806, [0, 1], Second, 1),
    (0xfe4400, 0x018a21, [0, 1], Second, 1),
    (0x0023af, 0x2a8850, [0, 1], Second, 3),
    (0x00d22f, 0x0229d0, [0, 1], Second, 3),
    (0xde4400, 0x019a20, [1, 2], Second, 3),
    // Leaving the opponent without a move.
    (0x82c992, 0x01200d, [0, 0], First, 1),
    (0x270002, 0x8882a5, [0, 0], Second, 1),
    (0x2a4a94, 0x148403, [0, 0], First, 1),
    (0x82c952, 0x01202d, [0, 0], First, 3),
    (0x08ca70, 0x20058f, [0, 0], First, 3),
    (0x601029, 0x942a92, [0, 0], Second, 3),
    (0x8249b2, 0x01944d, [0, 0], First, 3),
    (0x82c952, 0x01348d, [0, 0], First, 5),
    (0x88a215, 0x025c28, [0, 0], First, 5),
    (0x08e270, 0x20058f, [0, 0], First, 5),
    (0x00944f, 0x2c0ab0, [0, 0], Second, 5),
    // Taking the opponent down to two pieces.
    (0x000184, 0x1c0622, [0, 0], Second, 1),
    (0x1b2212, 0x001c04, [0, 0], First, 1),
    (0x0045c1, 0x00a800, [0, 0], First, 3),
    (0x22241c, 0x001820, [0, 0], First, 3),
    (0xc22a02, 0x218000, [0, 0], First, 3),
    (0x040024, 0x80829a, [0, 0], Second, 3),
    (0x82ab90, 0x011006, [0, 0], First, 3),
    (0x419a05, 0x182080, [0, 0], First, 3),
    (0x128ad2, 0x800504, [0, 0], First, 5),
    (0xa00280, 0x5a8806, [0, 0], Second, 5),
    (0x12882e, 0x002380, [0, 0], First, 5),
    (0x280204, 0x042c1a, [0, 0], Second, 5),
    (0x008421, 0x0d7a00, [0, 0], Second, 5),
];

/// Most moves lose within the given number of turns.
const DEFENCES: &[Case] = &[
    (0x020009, 0x49e300, [0, 0], First, 2),
    (0x800180, 0x120204, [0, 0], First, 2),
    (0x8084b2, 0x240008, [0, 0], Second, 2),
    (0x681000, 0x02000a, [0, 0], Second, 2),
    (0x8050bc, 0x002042, [0, 0], Second, 2),
    (0x180004, 0x045000, [0, 0], First, 2),
    (0x408200, 0x82210b, [0, 0], First, 2),
    (0xdd4012, 0x22a848, [0, 0], First, 4),
    (0x100086, 0x0b6808, [0, 0], First, 4),
    (0x2994a2, 0x460349, [0, 0], Second, 4),
    (0xa0a258, 0x404907, [0, 0], Second, 4),
    (0x8ca211, 0x00150c, [0, 0], Second, 4),
    (0x2a880b, 0x852700, [0, 0], Second, 4),
    (0x812a42, 0x045181, [0, 0], Second, 4),
    (0x420050, 0x946900, [0, 0], First, 4),
    (0xa89270, 0x520001, [0, 0], Second, 4),
];

#[test]
fn finds_forced_wins() {
    for case in WINS {
        let g = set_up(case);
        let (me, turns) = (case.3, case.4);
        assert!(wins(&mut g.clone(), me, turns), "bad case {case:x?}");
        assert!(!wins(&mut g.clone(), me, turns - 1), "bad case {case:x?}");
        let r = think(&g, 300_000);
        assert!(r.score > PROVEN, "{case:x?}: missed, score {}", r.score);
        // Any proven win is fine as long as the exhaustive search confirms it.
        let mut next = after(&g, r.best.unwrap());
        let left = turns - u32::from(next.current_player() != me);
        assert!(wins(&mut next, me, left), "{case:x?}: {:?}", r.best);
    }
}

#[test]
fn finds_forced_defences() {
    for case in DEFENCES {
        let g = set_up(case);
        let foe = case.3.other();
        let holds = |mv| {
            let mut next = after(&g, mv);
            let left = case.4 - u32::from(next.current_player() == foe);
            !wins(&mut next, foe, left)
        };
        let all = moves(&g);
        let good = all.iter().filter(|m| holds(**m)).count();
        assert!(good > 0 && good * 4 <= all.len(), "bad case {case:x?}");
        let r = think(&g, 300_000);
        assert!(holds(r.best.unwrap()), "{case:x?}: {:?}", r.best);
    }
}

/// Positions where the player on move is lost, reached from the winning tactics.
fn lost_positions() -> Vec<Morris> {
    let mut list = vec![];
    for case in WINS.iter().filter(|c| c.4 == 3 && c.2 == [0, 0]) {
        let g = set_up(case);
        // Whole turns, captures included.
        let turns = moves(&g).into_iter().flat_map(|mv| {
            let next = after(&g, mv);
            if next.capturing() {
                moves(&next).iter().map(|c| after(&next, *c)).collect()
            } else {
                vec![next]
            }
        });
        list.extend(
            turns.filter(|n| n.outcome() == Outcome::Ongoing && wins(&mut n.clone(), case.3, 2)),
        );
    }
    assert!(list.len() >= 8);
    list
}

#[test]
fn a_lost_side_saves_itself_by_repetition() {
    for g in lost_positions() {
        for mv in moves(&g) {
            let key = after(&g, mv).position_key();
            let g = with_past(&g, 4, &[key, 1, key, 2]);
            let saved = after(&g, mv);
            if saved.capturing() {
                continue;
            }
            assert_eq!(saved.outcome(), Outcome::Draw("repetition"));
            for other in moves(&g).into_iter().filter(|m| *m != mv) {
                let mut next = after(&g, other);
                assert!(wins(&mut next, g.current_player().other(), 1));
            }
            let r = think(&g, 100_000);
            assert_eq!((r.best, r.score), (Some(mv), 0));
        }
    }
}

#[test]
fn a_winning_side_avoids_repetition() {
    // Six pieces against four, no immediate tactics.
    let mut g = set_up(&(0x0a4a28, 0x410081, [0, 0], First, 0));
    for _ in 0..3 {
        let r = think(&g, 50_000);
        assert!(r.score > 0);
        let best = r.best.unwrap();
        let next = after(&g, best);
        if next.capturing() {
            return;
        }
        let key = next.position_key();
        g = with_past(&g, 4, &[key, 1, key, 2]);
        let r = think(&g, 50_000);
        assert_ne!(r.best, Some(best));
        assert!(r.score > 0);
        g = after(&g, r.best.unwrap());
        g = after(&g, moves(&g)[0]);
    }
}

#[test]
fn respects_the_quiet_limit_even_with_a_shared_table() {
    // The table keeps scores of the same boards at other counts; they must not leak.
    let mut table = Table::new(16);
    let limits = Limits {
        max_depth: 6,
        max_nodes: 300_000,
    };
    let (mut draws, mut losses) = (0, 0);
    for g in lost_positions() {
        for quiet in [0, 97, 98, 99, 98, 97, 0] {
            let g = with_past(&g, quiet, &[]);
            let Some(v) = value(&mut g.clone(), 2) else {
                continue;
            };
            let r = search(&g, limits, &mut table, &mut || false);
            let found = i32::from(r.score > PROVEN) - i32::from(r.score < -PROVEN);
            assert_eq!(found, v, "quiet {quiet}");
            if v == 0 {
                assert_eq!(r.score, 0);
                draws += 1;
            } else {
                losses += 1;
            }
        }
    }
    assert!(draws >= 8 && losses >= 8, "{draws} draws, {losses} losses");
}

#[test]
fn short_proven_scores_are_true() {
    let mut checked = 0;
    for seed in 0..40u64 {
        let mut g = Morris::new(Config::default());
        let mut table = Table::new(14);
        for ply in 0..200u64 {
            if g.outcome() != Outcome::Ongoing {
                break;
            }
            let limits = Limits {
                max_depth: 12,
                max_nodes: 3_000,
            };
            let r = search(&g, limits, &mut table, &mut || false);
            // A mate score counts actions, so it bounds the number of turns.
            let actions = MATE - r.score.abs();
            if actions <= 4 {
                let me = g.current_player();
                let winner = if r.score > 0 { me } else { me.other() };
                assert!(wins(&mut g.clone(), winner, actions as u32));
                checked += 1;
            }
            let all = moves(&g);
            let roll = mix(seed << 16 | ply);
            let mv = if roll.is_multiple_of(6) {
                all[(roll >> 8) as usize % all.len()]
            } else {
                r.best.unwrap()
            };
            g.apply(mv).unwrap();
        }
    }
    assert!(checked >= 30, "only {checked} proven scores");
}

#[test]
fn searches_are_reproducible() {
    let g = set_up(&DEFENCES[9]);
    let run = || {
        let r = think(&g, 40_000);
        (r.best, r.score, r.depth, r.nodes, r.pv)
    };
    assert_eq!(run(), run());
    assert!(run().3 <= 40_000);
}

#[test]
fn every_level_plays_legal_reproducible_games() {
    for level in Level::ALL {
        assert_eq!(Level::from_name(level.name()), Some(level));
        let mut profile = level.profile();
        profile.limits.max_nodes = profile.limits.max_nodes.min(2_000);
        let game = || {
            let mut g = Morris::new(Config::default());
            let mut table = Table::new(12);
            let mut line = vec![];
            while g.outcome() == Outcome::Ongoing {
                let r = search_with(&g, &profile.settings(), &mut table, &mut |_| false);
                g.apply(r.best.unwrap()).unwrap();
                line.push(r.best);
            }
            line
        };
        assert_eq!(game(), game());
    }
}

#[test]
fn weak_levels_take_a_win_on_the_spot() {
    for case in WINS.iter().filter(|c| c.4 == 1) {
        for level in Level::ALL {
            let settings: Settings<Morris> = level.profile().settings();
            let mut g = set_up(case);
            for _ in 0..2 {
                if g.outcome() == Outcome::Ongoing {
                    let r = search_with(&g, &settings, &mut Table::new(12), &mut |_| false);
                    g.apply(r.best.unwrap()).unwrap();
                }
            }
            let won = matches!(g.outcome(), Outcome::Win(p, _) if p == case.3);
            assert!(won, "{} {case:x?}", level.name());
        }
    }
}

#[test]
fn the_clock_only_enters_through_the_callback() {
    let g = Morris::new(Config::default());
    let settings: Settings<Morris> = Level::Master.profile().settings();
    // An expired clock still leaves one searched turn.
    let r = search_with(&g, &settings, &mut Table::new(12), &mut |_| true);
    assert!(r.stopped && r.depth == 1 && r.best.is_some());
    // The soft limit stops between iterations, never inside one.
    let mut asked = 0;
    let r = search_with(&g, &settings, &mut Table::new(12), &mut |at| {
        asked += u32::from(at == Checkpoint::Iteration);
        at == Checkpoint::Iteration && asked == 3
    });
    assert!(r.stopped && r.depth == 3);
}

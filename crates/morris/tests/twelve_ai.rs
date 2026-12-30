//! Tactical tests of the AI for Twelve Men's Morris. Expected answers come from
//! the plain searches in `common`, never from the engine under test.

mod common;

use ai_core::{Level, Limits, PROVEN, Report, Table, search, search_with};
use common::{Case, after, moves, set_up, value, wins};
use game_core::{Game, Outcome, Player, mix};
use morris::{Config, Move, TwelveMorris};

use Player::*;

fn think(g: &TwelveMorris) -> Report<Move> {
    let limits = Limits {
        max_depth: 12,
        max_nodes: 300_000,
    };
    search(g, limits, &mut Table::new(16), &mut || false)
}

/// Wins that take exactly the given number of turns, by leaving the opponent
/// without a move or with two pieces, some of them during the last placements.
const WINS: &[Case] = &[
    (0x005200, 0x022d01, [0, 0], Second, 1),
    (0x062420, 0x31da55, [0, 0], Second, 1),
    (0x0957a2, 0x80085c, [0, 0], First, 1),
    (0x1c6426, 0x021001, [0, 0], First, 1),
    (0x65929e, 0x1a2d61, [0, 0], First, 1),
    (0x7e5582, 0x81aa45, [0, 1], Second, 1),
    (0xaa45a8, 0x55ba45, [0, 0], Second, 1),
    (0x011200, 0x0a2501, [0, 0], Second, 3),
    (0x0b55a2, 0x00a85c, [0, 0], First, 3),
    (0x1c6226, 0x020109, [0, 0], First, 3),
    (0x24b872, 0x004409, [0, 0], First, 3),
    (0x2b5174, 0x54ac0b, [1, 1], First, 3),
    (0x9028d7, 0x6fc400, [1, 1], First, 3),
    (0xccb421, 0x324b8e, [1, 1], First, 3),
    (0x9b0108, 0x64aac5, [0, 0], Second, 3),
    (0xb4cb4c, 0x093093, [0, 0], First, 3),
    (0x008806, 0x800709, [0, 0], Second, 5),
    (0x020142, 0x503000, [0, 0], Second, 5),
    (0x09d6a2, 0x42285c, [0, 0], First, 5),
    (0x1c6426, 0x210109, [0, 0], First, 5),
    (0x3073f0, 0xc18809, [0, 1], Second, 5),
    (0x5c3c18, 0x220227, [0, 1], Second, 5),
    (0x6a5146, 0x91a4b1, [1, 1], First, 5),
    (0x8b0558, 0x54aaa5, [0, 0], Second, 5),
    (0xe44954, 0x139683, [1, 1], First, 5),
];

/// At most a quarter of the moves do not lose within the given number of turns.
const DEFENCES: &[Case] = &[
    (0x000086, 0x800519, [0, 0], First, 2),
    (0x005200, 0x0a2501, [0, 0], First, 2),
    (0x200088, 0x1c1c12, [0, 0], First, 2),
    (0xa3a074, 0x080900, [0, 0], Second, 2),
    (0x001084, 0x018c11, [0, 0], First, 4),
    (0x010006, 0x800d11, [0, 0], First, 4),
    (0x050208, 0x607454, [0, 0], First, 4),
    (0x407e02, 0x01003c, [0, 0], Second, 4),
    (0x55aa94, 0x021441, [0, 0], Second, 4),
    (0x604080, 0x808517, [0, 0], First, 4),
    (0xd2aa54, 0x245021, [0, 0], Second, 4),
];

#[test]
fn finds_forced_wins() {
    for case in WINS {
        let g: TwelveMorris = set_up(case);
        let (me, turns) = (case.3, case.4);
        assert!(wins(&mut g.clone(), me, turns), "bad case {case:x?}");
        assert!(!wins(&mut g.clone(), me, turns - 1), "bad case {case:x?}");
        let r = think(&g);
        assert!(r.score > PROVEN, "{case:x?}: missed, score {}", r.score);
        let mut next = after(&g, r.best.unwrap());
        let left = turns - u32::from(next.current_player() != me);
        assert!(wins(&mut next, me, left), "{case:x?}: {:?}", r.best);
    }
}

#[test]
fn finds_forced_defences() {
    for case in DEFENCES {
        let g: TwelveMorris = set_up(case);
        let foe = case.3.other();
        let holds = |mv| {
            let mut next = after(&g, mv);
            let left = case.4 - u32::from(next.current_player() == foe);
            !wins(&mut next, foe, left)
        };
        let all = moves(&g);
        let good = all.iter().filter(|m| holds(**m)).count();
        assert!(good > 0 && good * 4 <= all.len(), "bad case {case:x?}");
        let r = think(&g);
        assert!(holds(r.best.unwrap()), "{case:x?}: {:?}", r.best);
    }
}

#[test]
fn understands_the_end_of_the_placing_phase() {
    // Random boards where the last one or two pieces are about to be placed. Often the
    // board fills up, so wins, losses and draws all occur.
    let mut seen = [0; 3];
    for seed in 0..3_000u64 {
        let mut order: Vec<u8> = (0..24).collect();
        for i in (1..24).rev() {
            order.swap(i, mix(seed << 8 | i as u64) as usize % (i + 1));
        }
        // One piece left for the second player, or one for each.
        let left = 1 + seed as usize % 2;
        let pieces = [&order[..13 - left], &order[13 - left..24 - left]];
        let (reserve, side) = ([left as u8 - 1, 1], [Second, First][left - 1]);
        let mut g = TwelveMorris::from_position(Config::default(), pieces, reserve, side).unwrap();
        let Some(v) = value(&mut g, 3) else {
            continue;
        };
        let r = think(&g);
        let found = i32::from(r.score > PROVEN) - i32::from(r.score < -PROVEN);
        assert_eq!(found, v, "seed {seed}");
        if v == 0 {
            assert_eq!(r.score, 0);
        }
        seen[(v + 1) as usize] += 1;
    }
    assert!(seen.iter().all(|n| *n >= 5), "{seen:?}");
}

#[test]
fn every_level_plays_legal_reproducible_games() {
    for level in Level::ALL {
        let mut profile = level.profile();
        profile.limits.max_nodes = profile.limits.max_nodes.min(2_000);
        let game = || {
            let mut g = TwelveMorris::new(Config::default());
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

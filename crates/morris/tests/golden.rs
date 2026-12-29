//! Frozen behaviour of Nine Men's Morris 1.0.
//!
//! Saved games, replays and online matches depend on every byte recorded here.
//! If a rules test in this file fails, fix the code, never the numbers: a change
//! that needs other numbers needs another `RULESET_VERSION`.

use ai_core::{Level, Limits, Table, search, search_with};
use game_core::{Game, Outcome, fnv1a, mix};
use morris::{Config, Morris, Move};

fn moves(g: &Morris) -> Vec<Move> {
    let mut v = vec![];
    g.legal_moves(&mut v);
    v
}

/// Plays a whole game of pseudo-random moves and calls `see` on every state.
fn walk(seed: u64, see: &mut dyn FnMut(&Morris, &[Move])) -> Morris {
    let mut g = Morris::new(Config {
        flying: seed.is_multiple_of(2),
    });
    for step in 0u64.. {
        let list = moves(&g);
        see(&g, &list);
        if list.is_empty() {
            break;
        }
        g.make(list[mix(seed << 32 | step) as usize % list.len()]);
    }
    g
}

/// Seed, number of actions, digest of the whole game, hash of the last state, result.
type Row = (u64, usize, u64, u64, &'static str);

fn record(seed: u64) -> (usize, u64, u64, String) {
    let mut log = vec![];
    let mut states = 0;
    let end = walk(seed, &mut |g, list| {
        states += 1;
        log.extend(g.serialize());
        log.extend(g.state_hash().to_le_bytes());
        log.extend(g.position_key().to_le_bytes());
        log.extend([
            g.current_player() as u8,
            u8::from(g.capturing()),
            u8::from(g.is_repeated()),
        ]);
        for mv in list {
            log.extend(Morris::encode_move(*mv).to_le_bytes());
            log.extend(Morris::notation(*mv).bytes());
        }
        log.extend(format!("{:?}", g.outcome()).bytes());
    });
    let result = match end.outcome() {
        Outcome::Ongoing => "ongoing".to_owned(),
        Outcome::Win(p, why) => format!("{p:?} {why}"),
        Outcome::Draw(why) => format!("draw {why}"),
    };
    (states - 1, fnv1a(&log), end.state_hash(), result)
}

const GAMES: &[Row] = &[
    (2, 163, 0xa4768fe2a1a82b9f, 0xd17b8fa8e61ef7b8, "draw quiet"),
    (
        3,
        122,
        0x517052d0f3e10880,
        0xc5f5b1d8e2f0e827,
        "Second pieces",
    ),
    (
        5,
        160,
        0xe73ac7f0d82e76f0,
        0xceca07bce3ec5085,
        "Second pieces",
    ),
    (
        6,
        210,
        0x206df83ace93b47d,
        0x028ff45c4ef8facc,
        "First pieces",
    ),
    (
        8,
        160,
        0xeed861b9d6086e13,
        0x31b8855658065cd9,
        "First pieces",
    ),
    (9, 210, 0x174e037370fb5594, 0x247a84d519b79883, "draw quiet"),
    (
        11,
        120,
        0xf19b66fa9712b124,
        0x823b9ab8c34319a9,
        "First pieces",
    ),
    (
        14,
        294,
        0x506e3be603fe6009,
        0xdece40536f58a131,
        "draw quiet",
    ),
    (
        49,
        53,
        0xac8481ce0c0128d4,
        0x5ae4e64c35295fba,
        "Second pieces",
    ),
    (
        198,
        28,
        0xc5f11287f27083eb,
        0xeba5786df3aacc8f,
        "draw repetition",
    ),
    (
        212,
        91,
        0x57251ff5716dfe57,
        0x0dfb471e9f9966ca,
        "draw repetition",
    ),
    (
        300,
        33,
        0x69871f9a14bb12b4,
        0x7ddbc2ea899a8e96,
        "draw repetition",
    ),
];

#[test]
fn whole_games_are_unchanged() {
    assert_eq!((Morris::ID, Morris::RULESET_VERSION), ("morris", "1.0"));
    for &(seed, actions, digest, last, result) in GAMES {
        assert_eq!(
            record(seed),
            (actions, digest, last, result.to_owned()),
            "seed {seed}"
        );
    }
}

/// One game written out, so that the format itself can be read here.
const CODES: &[u32] = &[
    15, 20, 23, 5, 2, 13, 4, 9, 21, 1, 11, 16, 3, 2064, 18, 10, 14, 16, 12, 2071, 1395, 1329, 1718,
    1419, 1512, 1190, 1353, 1221, 1322, 1577, 1749, 1329, 1718,
];
const FINAL_BYTES: &str = "01011c05490022681600000001000d006361fd7df1f61f7f7a28635607a36aef1109d069d415779125055b4d2ba97b04a5834fbf48554eb768d9d39fbeede496b10db96a1cbe70659e456e41bd6cecef9d0910a1ff03356a68d9d39fbeede4967a92250a51f42bdd41a0567e4973cef35c3a2f6f202981d968d9d39fbeede496";

#[test]
fn a_recorded_game_replays_to_the_same_bytes() {
    let mut g = Morris::new(Config::default());
    for code in CODES {
        g.apply(Morris::decode_move(*code).unwrap()).unwrap();
    }
    let hex: String = g.serialize().iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!(hex, FINAL_BYTES);
}

/// Unlike the rules, the AI may change on purpose. Then record new numbers.
const SEARCHES: u64 = 0x311c_837e_dfe6_dcb8;

#[test]
fn searches_are_unchanged() {
    let mut log = vec![];
    for seed in 0..16 {
        let mut at = 0;
        walk(seed, &mut |g, list| {
            at += 1;
            if at % 9 != 0 || list.is_empty() {
                return;
            }
            let limits = Limits {
                max_depth: 12,
                max_nodes: 4_000,
            };
            let mut reports = vec![search(g, limits, &mut Table::new(14), &mut || false)];
            for level in Level::ALL {
                let mut profile = level.profile();
                profile.limits.max_nodes = profile.limits.max_nodes.min(3_000);
                reports.push(search_with(
                    g,
                    &profile.settings(),
                    &mut Table::new(14),
                    &mut |_| false,
                ));
            }
            for r in reports {
                log.extend(Morris::encode_move(r.best.unwrap()).to_le_bytes());
                log.extend(r.score.to_le_bytes());
                log.extend(r.nodes.to_le_bytes());
                log.push(r.depth);
            }
            log.extend(g.evaluate_v1().to_le_bytes());
        });
    }
    assert_eq!(
        fnv1a(&log),
        SEARCHES,
        "{:#x} from {} bytes",
        fnv1a(&log),
        log.len()
    );
}

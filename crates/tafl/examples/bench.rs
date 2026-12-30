//! Speed and strength measurements quoted in `docs/games/hnefatafl.md`.
//!
//! ```text
//! cargo run --release -p tafl --example bench -- speed
//! cargo run --release -p tafl --example bench -- match NODES NODES OPENINGS
//! cargo run --release -p tafl --example bench -- levels NODE_SCALE OPENINGS [LEVEL]
//! cargo run --release -p tafl --example bench -- without TECHNIQUE NODES OPENINGS
//! ```
//!
//! Everything but the speed is limited by nodes and can be repeated exactly.
//! `THREADS` sets the number of games played at once, four if unset.

use ai_core::{Evaluate, Features, Level, Limits, Settings, Table, search_with};
use game_core::{Game, Outcome, Player, mix};
use std::hint::black_box;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;
use tafl::{Move, Tafl};

fn moves(g: &Tafl) -> Vec<Move> {
    let mut v = Vec::with_capacity(128);
    g.legal_moves(&mut v);
    v
}

fn random_position(seed: u64, plies: u64) -> Tafl {
    (0..)
        .map(|attempt| {
            let mut g = Tafl::new(());
            for ply in 0..plies {
                let list = moves(&g);
                if list.is_empty() {
                    break;
                }
                g.make(list[mix(seed << 32 | attempt << 16 | ply) as usize % list.len()]);
            }
            g
        })
        .find(|g| g.outcome() == Outcome::Ongoing)
        .expect("some random line goes on")
}

/// Six varied but sensible moves: each is drawn from those a shallow search finds
/// nearly as good as the best. Random moves would ruin the attackers' set-up.
fn opening(seed: u64) -> Tafl {
    let mut g = Tafl::new(());
    let mut table = Table::new(12);
    let settings = Settings::new(Limits {
        max_depth: 2,
        max_nodes: 300,
    });
    for ply in 0..6 {
        let list = moves(&g);
        let scores: Vec<i32> = list
            .iter()
            .map(|m| {
                let undo = g.make(*m);
                let r = search_with(&g, &settings, &mut table, &mut |_| false);
                g.unmake(undo);
                -r.score
            })
            .collect();
        let best = scores.iter().max().copied().unwrap_or(0);
        let near: Vec<Move> = list
            .into_iter()
            .zip(scores)
            .filter(|(_, s)| best - s <= 60)
            .map(|(m, _)| m)
            .collect();
        g.make(near[(mix(mix(seed) ^ ply) >> 16) as usize % near.len()]);
        if g.outcome() != Outcome::Ongoing {
            return opening(seed + (1 << 40));
        }
    }
    g
}

fn perft(g: &mut Tafl, depth: u32) -> u64 {
    let list = moves(g);
    if depth == 1 {
        return list.len() as u64;
    }
    let mut n = 0;
    for m in list {
        let undo = g.make(m);
        n += perft(g, depth - 1);
        g.unmake(undo);
    }
    n
}

fn speed() {
    let mut g = Tafl::new(());
    for depth in 1..=4 {
        let t = Instant::now();
        let n = perft(&mut g, depth);
        println!("perft {depth}: {n} in {:?}", t.elapsed());
    }
    let samples: Vec<Tafl> = (0..64).map(|i| random_position(i, 10 + i % 40)).collect();
    let per_call = |name: &str, f: &mut dyn FnMut(&mut Tafl) -> usize| {
        let mut games = samples.clone();
        let t = Instant::now();
        let mut n = 0;
        for _ in 0..500 {
            n += games.iter_mut().map(&mut *f).sum::<usize>();
        }
        println!("{name}: {:.0} ns", t.elapsed().as_nanos() as f64 / n as f64);
    };
    let mut buffer = Vec::new();
    per_call("legal_moves", &mut |g| {
        buffer.clear();
        g.legal_moves(&mut buffer);
        black_box(&buffer);
        1
    });
    per_call("evaluate", &mut |g| {
        black_box(g.evaluate());
        1
    });
    per_call("make + unmake", &mut |g| {
        let list = moves(g);
        for m in &list {
            let undo = g.make(*m);
            black_box(g.outcome());
            g.unmake(undo);
        }
        list.len()
    });
    for max_nodes in [10_000, 100_000, 1_000_000] {
        for (name, g) in [("start", Tafl::new(())), ("after 6", opening(3))] {
            let settings = Settings::new(Limits {
                max_depth: 40,
                max_nodes,
            });
            let t = Instant::now();
            let r = search_with(&g, &settings, &mut Table::new(20), &mut |_| false);
            let knps = r.nodes as f64 / t.elapsed().as_secs_f64() / 1000.0;
            println!(
                "{name}: {} nodes, depth {}, {knps:.0} knodes/s",
                r.nodes, r.depth
            );
        }
    }
}

type Engine = dyn Fn() -> (Settings<Tafl>, u32) + Sync;

fn game(mut g: Tafl, engines: [&Engine; 2]) -> Outcome {
    let [a, b] = engines.map(|e| e());
    let mut tables = [Table::new(a.1), Table::new(b.1)];
    let settings = [a.0, b.0];
    while g.outcome() == Outcome::Ongoing {
        let side = g.current_player().index();
        let r = search_with(&g, &settings[side], &mut tables[side], &mut |_| false);
        g.make(r.best.expect("an ongoing game has a move"));
    }
    g.outcome()
}

/// Plays every opening with the given attacker and defender and prints one line.
fn contest(name: &str, attack: &Engine, defence: &Engine, openings: u64) {
    let threads = std::env::var("THREADS").map_or(4, |t| t.parse().expect("a number"));
    let next = AtomicU64::new(0);
    let mut ends: Vec<Outcome> = std::thread::scope(|scope| {
        let work = || {
            let mut ends = vec![];
            loop {
                let seed = next.fetch_add(1, Ordering::Relaxed);
                if seed >= openings {
                    return ends;
                }
                ends.push(game(opening(seed), [attack, defence]));
            }
        };
        let running: Vec<_> = (0..threads).map(|_| scope.spawn(work)).collect();
        running
            .into_iter()
            .flat_map(|t| t.join().expect("no game panics"))
            .collect()
    });
    ends.sort_by_key(|o| format!("{o:?}"));
    let won = |p| {
        let of = |o: &&Outcome| matches!(o, Outcome::Win(q, _) if *q == p);
        ends.iter().filter(of).count()
    };
    let (a, d) = (won(Player::First), won(Player::Second));
    let reasons: Vec<String> = ends
        .chunk_by(|x, y| x == y)
        .map(|same| match same[0] {
            Outcome::Win(_, why) | Outcome::Draw(why) => format!("{why} {}", same.len()),
            Outcome::Ongoing => unreachable!("games are played out"),
        })
        .collect();
    println!(
        "{name}: attackers {a}, draws {}, king's side {d} ({})",
        ends.len() - a - d,
        reasons.join(", ")
    );
}

fn fixed(max_nodes: u64, features: Features) -> impl Fn() -> (Settings<Tafl>, u32) + Sync {
    move || {
        let mut s = Settings::new(Limits {
            max_depth: 40,
            max_nodes,
        });
        s.features = features;
        (s, 17)
    }
}

/// A level as published, except that the clock is replaced by the nodes it allows
/// at a million a second, halfway between the soft and the hard limit. `scale`
/// shortens only the two levels that the clock ends, so the lower ones play at
/// full strength.
fn level(level: Level, scale: f64) -> impl Fn() -> (Settings<Tafl>, u32) + Sync {
    move || {
        let profile = level.profile();
        let mut s = profile.settings::<Tafl>();
        if matches!(level, Level::Expert | Level::Master) {
            let clock = (profile.budget.soft + profile.budget.hard) / 2.0 * 1000.0;
            let nodes = clock.min(s.limits.max_nodes as f64);
            s.limits.max_nodes = (nodes * scale) as u64;
        }
        (s, profile.table_bits.min(20))
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let text = |i: usize| args.get(i).map(String::as_str);
    let number = |i: usize, default: f64| text(i).map_or(default, |a| a.parse().expect("a number"));
    match text(0) {
        Some("match") => {
            let [a, b] = [1, 2].map(|i| number(i, 5000.0) as u64);
            let (x, y) = (fixed(a, Features::ALL), fixed(b, Features::ALL));
            let openings = number(3, 20.0) as u64;
            contest(&format!("{a} attack {b}"), &x, &y, openings);
            if a != b {
                contest(&format!("{b} attack {a}"), &y, &x, openings);
            }
        }
        Some("levels") => {
            let (scale, openings) = (number(1, 0.1), number(2, 20.0) as u64);
            for pair in Level::ALL.windows(2) {
                let [low, high] = [pair[0], pair[1]];
                if text(3).is_some_and(|name| name != high.name()) {
                    continue;
                }
                let (x, y) = (level(low, scale), level(high, scale));
                let title = |a: Level, b: Level| format!("{} attack {}", a.name(), b.name());
                contest(&title(high, low), &y, &x, openings);
                contest(&title(low, low), &x, &x, openings);
                contest(&title(low, high), &x, &y, openings);
            }
        }
        Some("without") => {
            let mut less = Features::ALL;
            match text(1) {
                Some("hints") => less.hints = false,
                Some("quiescence") => less.quiescence = false,
                Some("reductions") => less.reductions = false,
                _ => panic!("hints, quiescence or reductions"),
            }
            let nodes = number(2, 5000.0) as u64;
            let (x, y) = (fixed(nodes, Features::ALL), fixed(nodes, less));
            let openings = number(3, 20.0) as u64;
            contest("full attack full", &x, &x, openings);
            contest("less attack full", &y, &x, openings);
            contest("full attack less", &x, &y, openings);
        }
        _ => speed(),
    }
}

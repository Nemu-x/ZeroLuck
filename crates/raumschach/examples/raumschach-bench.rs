//! Speed and strength measurements quoted in `docs/games/raumschach.md`.
//!
//! ```text
//! cargo run --release -p raumschach --example raumschach-bench -- speed
//! cargo run --release -p raumschach --example raumschach-bench -- match NODES NODES PAIRS
//! cargo run --release -p raumschach --example raumschach-bench -- without TECHNIQUE NODES PAIRS
//! ```
//!
//! Everything but the speed is limited by nodes and can be repeated exactly.
//! `THREADS` sets the number of games played at once, four if unset.

use ai_core::{Evaluate, Features, Limits, Settings, Table, search_with};
use game_core::{Game, Outcome, Player, mix};
use raumschach::{Move, Raumschach};
use std::collections::BTreeMap;
use std::hint::black_box;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;

fn moves(g: &Raumschach) -> Vec<Move> {
    let mut v = Vec::with_capacity(128);
    g.legal_moves(&mut v);
    v
}

/// Varied but sensible moves: each is drawn from those that lose no material at once.
fn opening(seed: u64, plies: u64) -> Raumschach {
    let mut g = Raumschach::new(());
    let mut table = Table::new(10);
    let mut settings = Settings::new(Limits {
        max_depth: 1,
        max_nodes: 3_000,
    });
    settings.evaluate = |g: &Raumschach, _| g.evaluate_simple();
    for ply in 0..plies {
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
            .filter(|(_, s)| best - s <= 20)
            .map(|(m, _)| m)
            .collect();
        g.make(near[(mix(mix(seed) ^ ply) >> 16) as usize % near.len()]);
        if g.outcome() != Outcome::Ongoing {
            return opening(seed + (1 << 40), plies);
        }
    }
    g
}

fn perft(g: &mut Raumschach, depth: u32) -> u64 {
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
    let mut g = Raumschach::new(());
    for depth in 1..=5 {
        let t = Instant::now();
        let n = perft(&mut g, depth);
        println!("perft {depth}: {n} in {:?}", t.elapsed());
    }
    let samples: Vec<Raumschach> = (0..64).map(|i| opening(i, 10 + i % 40)).collect();
    let per_call = |name: &str, f: &mut dyn FnMut(&mut Raumschach) -> usize| {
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
    let count: usize = samples.iter().map(|g| moves(g).len()).sum();
    println!("legal moves on average: {}", count / samples.len());
    for max_nodes in [10_000, 100_000, 1_000_000] {
        for (name, g) in [("start", Raumschach::new(())), ("after 20", opening(3, 20))] {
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

type Engine = (u64, Features);

fn game(mut g: Raumschach, engines: [Engine; 2]) -> Outcome {
    let mut tables = [(); 2].map(|()| Table::new(17));
    let settings = engines.map(|(max_nodes, features)| {
        let mut s = Settings::new(Limits {
            max_depth: 40,
            max_nodes,
        });
        s.features = features;
        s
    });
    while g.outcome() == Outcome::Ongoing {
        let side = g.current_player().index();
        let r = search_with(&g, &settings[side], &mut tables[side], &mut |_| false);
        g.make(r.best.expect("an ongoing game has a move"));
    }
    g.outcome()
}

/// Plays every opening twice and prints the result of `a`, as White and as Black.
fn contest(name: &str, a: Engine, b: Engine, pairs: u64) {
    let threads = std::env::var("THREADS").map_or(4, |t| t.parse().expect("a number"));
    let next = AtomicU64::new(0);
    let ends: Vec<[Outcome; 2]> = std::thread::scope(|scope| {
        let work = || {
            let mut ends = vec![];
            loop {
                let seed = next.fetch_add(1, Ordering::Relaxed);
                if seed >= pairs {
                    return ends;
                }
                let start = opening(1_000_000 + seed, 6);
                ends.push([game(start.clone(), [a, b]), game(start, [b, a])]);
            }
        };
        let running: Vec<_> = (0..threads).map(|_| scope.spawn(work)).collect();
        running
            .into_iter()
            .flat_map(|t| t.join().expect("no game panics"))
            .collect()
    });
    let mut reasons = BTreeMap::new();
    let mut tally = [[0; 3]; 2];
    for pair in &ends {
        for (seat, end) in pair.iter().enumerate() {
            let me = [Player::First, Player::Second][seat];
            let (column, why) = match *end {
                Outcome::Win(p, why) => (if p == me { 0 } else { 2 }, why),
                Outcome::Draw(why) => (1, why),
                Outcome::Ongoing => unreachable!("games are played out"),
            };
            tally[seat][column] += 1;
            *reasons.entry(why).or_insert(0) += 1;
        }
    }
    let [w, b] = tally.map(|t| format!("{} / {} / {}", t[0], t[1], t[2]));
    let points: i32 = tally.iter().map(|t| 2 * t[0] + t[1]).sum();
    let share = 100.0 * f64::from(points) / (4.0 * pairs as f64);
    println!("{name}: {share:.1}%, as White {w}, as Black {b} {reasons:?}");
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let text = |i: usize| args.get(i).map(String::as_str);
    let number = |i: usize, default: u64| text(i).map_or(default, |a| a.parse().expect("a number"));
    match text(0) {
        Some("match") => {
            let (a, b) = (number(1, 5_000), number(2, 5_000));
            let name = format!("{a} nodes against {b}");
            contest(&name, (a, Features::ALL), (b, Features::ALL), number(3, 20));
        }
        Some("without") => {
            let mut less = Features::ALL;
            let name = text(1).unwrap_or_default();
            match name {
                "hints" => less.hints = false,
                "quiescence" => less.quiescence = false,
                "reductions" => less.reductions = false,
                "passes" => less.passes = false,
                _ => panic!("hints, quiescence, reductions or passes"),
            }
            let nodes = number(2, 5_000);
            let name = format!("without {name} against everything");
            contest(&name, (nodes, less), (nodes, Features::ALL), number(3, 20));
        }
        _ => speed(),
    }
}

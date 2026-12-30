//! Matches between search settings: `arena <size> <ms or -playouts> <pairs> <a> <b> [skip]`.
//!
//! Every pair starts from the same random stone and is played twice with sides
//! swapped. A player is `mcts`, `ab` (the shared alpha-beta search with the
//! shortest-path score), `greedy` (the same, one move deep) or a list of settings
//! such as `study=0,rave=500`; `x=4` multiplies the time or playouts.

use ai_core::{Evaluate, Table};
use game_core::{Game, Outcome, Player, mix};
use hex::{Config, Hex, Limits, Move, Tuning, search_tuned};
use std::time::{Duration, Instant};

enum Engine {
    Tree(Tuning, f64),
    AlphaBeta(u8),
}

fn parse(text: &str) -> Engine {
    match text {
        "ab" => return Engine::AlphaBeta(64),
        "greedy" => return Engine::AlphaBeta(1),
        _ => {}
    }
    let (mut t, mut times) = (Tuning::default(), 1.0);
    for part in text.split(',').filter(|p| *p != "mcts") {
        let (name, value) = part.split_once('=').expect("name=value");
        let v: f32 = value.parse().expect("a number");
        match name {
            "expand" => t.expand = v as u32,
            "study" => t.study = if v == 0.0 { u32::MAX } else { v as u32 },
            "rave" => t.rave = v,
            "explore" => t.explore = v,
            "budget" => t.budget = v as u32,
            "bridges" => t.bridges = v != 0.0,
            "x" => times = f64::from(v),
            _ => panic!("unknown setting {name}"),
        }
    }
    Engine::Tree(t, times)
}

fn choose(engine: &Engine, g: &Hex, limit: f64, seed: u64) -> (Move, u64, i32) {
    let start = Instant::now();
    let times = if let Engine::Tree(_, x) = engine {
        *x
    } else {
        1.0
    };
    let time = Duration::from_secs_f64((limit * times).max(0.0) / 1000.0);
    let mut stop = || limit > 0.0 && start.elapsed() >= time;
    match engine {
        Engine::Tree(t, _) => {
            let max_nodes = if limit > 0.0 {
                u64::MAX
            } else {
                (-limit * times) as u64
            };
            let r = search_tuned(g, Limits { max_nodes, seed }, *t, &mut stop);
            (r.best.expect("a move"), r.nodes, r.score)
        }
        Engine::AlphaBeta(1) => {
            let mut moves = vec![];
            g.legal_moves(&mut moves);
            let score = |m: &Move| {
                let mut after = g.clone();
                after.make(*m);
                match after.outcome() {
                    Outcome::Ongoing => after.evaluate(),
                    _ => i32::MIN,
                }
            };
            let best = moves.into_iter().min_by_key(score);
            (best.expect("a move"), 0, 0)
        }
        Engine::AlphaBeta(max_depth) => {
            let limits = ai_core::Limits {
                max_depth: *max_depth,
                max_nodes: u64::MAX,
            };
            let r = ai_core::search(g, limits, &mut Table::new(18), &mut stop);
            (r.best.expect("a move"), r.nodes, r.score)
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let size: u8 = args[0].parse().expect("size");
    let limit: f64 = args[1].parse().expect("limit");
    let pairs: u64 = args[2].parse().expect("pairs");
    let engines = [parse(&args[3]), parse(&args[4])];
    let skip: u64 = args.get(5).map_or(0, |s| s.parse().expect("skip"));
    let (mut wins, mut nodes, mut moves, mut time) = ([0; 2], [0; 2], [0; 2], [0.0; 2]);
    for pair in skip..skip + pairs {
        for first in 0..2 {
            let mut g = Hex::new(Config::new(size, false).expect("size"));
            // Fair-looking openings only: the outer columns.
            let row = (mix(pair) % u64::from(size)) as u8;
            let col = if mix(pair) >> 32 & 1 == 0 {
                0
            } else {
                size - 1
            };
            g.apply(Move::Place { col, row }).expect("an opening");
            while g.outcome() == Outcome::Ongoing {
                // The engine `first` owns the opening stone.
                let e = if g.current_player() == Player::First {
                    first
                } else {
                    1 - first
                };
                let start = Instant::now();
                let (mv, n, _) = choose(&engines[e], &g, limit, pair);
                time[e] += start.elapsed().as_secs_f64();
                nodes[e] += n;
                moves[e] += 1;
                g.apply(mv).expect("a legal move");
            }
            let Outcome::Win(p, _) = g.outcome() else {
                unreachable!()
            };
            wins[if p == Player::First { first } else { 1 - first }] += 1;
        }
    }
    println!(
        "{size}x{size} limit {limit}: {} {} - {} {}   playouts/s {:.0} {:.0}   ms/move {:.0} {:.0}",
        args[3],
        wins[0],
        wins[1],
        args[4],
        nodes[0] as f64 / time[0],
        nodes[1] as f64 / time[1],
        time[0] * 1000.0 / f64::from(moves[0]),
        time[1] * 1000.0 / f64::from(moves[1]),
    );
}
